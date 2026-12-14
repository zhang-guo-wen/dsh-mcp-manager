// @vitest-environment jsdom

/**
 * A03 regression: a settings write the Host refuses must not read as a save.
 *
 * The configuration form answers `false` — it does not reject — when the Host
 * refuses a mutation, and only rejects when the wire call itself failed. Every
 * writer in this plugin therefore has to look at that answer: the panels report
 * a save from a resolved promise, so a discarded `false` closes the dialog and
 * prints "saved" over a document that never changed.
 *
 * These cases pin the three surfaces that write settings:
 * - the controller turns a refusal into a rejection and keeps the refused value
 *   out of the read-modify-write cache,
 * - the optimization rows show the refusal, mark the row failed and put the
 *   field back on the committed value,
 * - the row editor saves its plugin-owned fields before handing the row over,
 *   so a refusal lands in that dialog instead of behind a closed one.
 */
import { act, type ButtonHTMLAttributes, type ComponentProps, type InputHTMLAttributes, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfigForm, ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import { McpEditor } from '../src/client/McpEditor.tsx'
import { McpOptimizeSection, type McpOptimizeSectionProps } from '../src/client/McpOptimizeSection.tsx'
import { McpSaveError, McpSettingsController, type McpSettingsFlags } from '../src/client/settings-controller.ts'
import { zh, type McpSectionKey } from '../src/client/locales.ts'
import type { McpSpec } from '../src/types.ts'

// The controller only needs a snapshot store's `getSnapshot`/`set`; the real
// package pulls zustand into the module graph, which this Node test does not need.
vi.mock('@deepseek-ai/dsh-client-store', () => ({
  createSnapshotStore: (initial: unknown) => {
    let current = initial
    return {
      getSnapshot: () => current,
      set: (next: unknown) => { current = next },
      subscribe: () => () => {},
    }
  },
}))

// Keep the Host overlay/focus machinery out of these interaction cases.
vi.mock('@deepseek-ai/dsh-client-ui-primitives', () => ({
  Button: ({ variant: _variant, size: _size, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: string }) => <button {...props} />,
  Input: (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
  Switch: ({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) => <input type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={event => onChange(event.currentTarget.checked)} />,
  Toast: ({ text }: { text: string; children?: ReactNode }) => <div role="status" data-toast>{text}</div>,
  Modal: ({ open, children, footer, onClose, closeLabel }: { open: boolean; children: ReactNode; footer: ReactNode; onClose: () => void; closeLabel: string }) => open ? (
    <div role="dialog"><button onClick={onClose}>{closeLabel}</button>{children}{footer}</div>
  ) : null,
  SegmentedTabs: ({ value, items, onChange, label }: { value: string; items: readonly { value: string; label: string }[]; onChange: (value: string) => void; label: string }) => (
    <div role="tablist" aria-label={label}>{items.map(item => <button key={item.value} role="tab" aria-selected={item.value === value} onClick={() => { onChange(item.value) }}>{item.label}</button>)}</div>
  ),
}))

const t = (key: McpSectionKey): string => zh[key]
const dictionary = zh as Record<string, string>
const savingsFlags: McpSettingsFlags = { loading: 'dynamic', descriptions: {}, tools: {}, optimize: {} }

let container: HTMLDivElement | undefined
let root: Root | undefined

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true) })
afterEach(async () => {
  await act(async () => { root?.unmount() })
  root = undefined
  container?.remove()
  container = undefined
  vi.unstubAllGlobals()
})

async function mount(node: ReactNode): Promise<HTMLDivElement> {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => { root!.render(node) })
  return container
}

/** Set a controlled input through React's own value setter. */
async function type(host: HTMLElement, field: Element, value: string): Promise<void> {
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (setter === undefined) throw new Error('native value setter is missing')
  await act(async () => {
    setter.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  void host
}

/** Blur one field the way the section's commit-on-blur handler expects. */
async function blur(field: Element): Promise<void> {
  await act(async () => { field.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
}

function rowState(host: HTMLElement, field: string): string | null {
  return host.querySelector(`[data-optimize-field="${field}"] [data-state]`)?.getAttribute('data-state') ?? null
}

function field(host: HTMLElement, name: string, selector: string): HTMLInputElement {
  const found = host.querySelector<HTMLInputElement>(`[data-optimize-field="${name}"] ${selector}`)
  if (found === null) throw new Error(`missing field ${name}`)
  return found
}

function optimizeProps(overrides: Partial<McpOptimizeSectionProps> = {}): McpOptimizeSectionProps {
  return {
    t,
    useMcpSettings: selector => selector({ available: true, writable: true, loading: 'dynamic', descriptions: {}, tools: {}, optimize: { pageSize: 10 } }),
    setOptimize: vi.fn(async () => {}),
    catalogState: vi.fn(async () => ({ entries: [], total: 0 })),
    refreshCatalog: vi.fn(async () => ({ refreshed: 0, failed: [] })),
    clearCatalog: vi.fn(async () => ({ cleared: 0 })),
    ...overrides,
  } as McpOptimizeSectionProps
}

describe('A03 save feedback: optimization rows', () => {
  it('reports a refused write, marks the row failed and reverts the field to the committed value', async () => {
    const setOptimize = vi.fn(async () => { throw new McpSaveError('rejected', 'host refused') })
    const host = await mount(<McpOptimizeSection {...optimizeProps({ setOptimize })} />)

    const input = field(host, 'pageSize', 'input[type="number"]')
    expect(input.value).toBe('10')
    await type(host, input, '2')
    await blur(input)
    expect(setOptimize).toHaveBeenCalledWith('pageSize', 2)

    expect(host.querySelector('[role="alert"]')?.textContent).toBe(dictionary['opt.save.rejected'])
    expect(rowState(host, 'pageSize')).toBe('failed')
    expect(host.querySelector('[data-optimize-field="pageSize"] [data-state]')?.textContent).toBe(dictionary['opt.state.failed'])
    // The refused number is not the stored one, so the field goes back to it.
    expect(input.value).toBe('10')
    // Nothing on this panel may claim the write landed.
    expect(host.querySelector('[data-state="saved"]')).toBeNull()
    expect(host.querySelector('[data-toast]')).toBeNull()
  })

  it('marks the row saved and shows no failure when the Host accepts', async () => {
    const setOptimize = vi.fn(async () => {})
    const host = await mount(<McpOptimizeSection {...optimizeProps({ setOptimize })} />)

    const toggle = field(host, 'hideDestructive', 'input[type="checkbox"]')
    await act(async () => { toggle.click() })
    expect(setOptimize).toHaveBeenCalledWith('hideDestructive', true)

    expect(rowState(host, 'hideDestructive')).toBe('saved')
    expect(host.querySelector('[data-optimize-field="hideDestructive"] [data-state]')?.textContent).toBe(dictionary['opt.state.saved'])
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })
})

/** One namespace form whose `set` answers the given acceptances in order. */
function stubForm(acceptances: readonly boolean[], initial: McpSettingsFlags): {
  scope: ConfigForm<McpSettingsFlags>
  writes: { field: string; value: unknown }[]
} {
  const queue = [...acceptances]
  const writes: { field: string; value: unknown }[] = []
  let value = initial
  const listeners = new Set<() => void>()
  const snapshot = (): ConfigFormSnapshot<McpSettingsFlags> => ({
    status: 'ready',
    value,
    base: undefined,
    user: undefined,
    revision: 1,
    writable: true,
    mode: 'host',
  })
  return {
    scope: {
      getSnapshot: snapshot,
      subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      mutate: async () => true,
      unset: async () => true,
      set: async (field, next) => {
        writes.push({ field, value: next })
        const accepted = queue.shift() ?? true
        if (accepted) {
          value = { ...value, [field]: next } as McpSettingsFlags
          for (const listener of listeners) listener()
        }
        return accepted
      },
    },
    writes,
  }
}

function controllerFor(scope: ConfigForm<McpSettingsFlags>): McpSettingsController {
  return new McpSettingsController(
    scope,
    async () => ({ servers: [], presets: [], globalWritable: true }),
    {} as never,
    async () => [],
    async () => [],
    preset => preset.id,
  )
}

describe('A03 save feedback: settings controller', () => {
  it('rejects a refused write and keeps the refused value out of the next write', async () => {
    const { scope, writes } = stubForm([false, true], savingsFlags)
    const controller = controllerFor(scope)
    const face = controller.inject()

    await expect(face.setOptimize('pageSize', 2)).rejects.toMatchObject({ code: 'rejected' })

    // The second save must not re-send the value the Host already refused.
    await expect(face.setOptimize('hideDestructive', true)).resolves.toBeUndefined()
    expect(writes).toHaveLength(2)
    expect(writes[0]).toEqual({ field: 'optimize', value: { pageSize: 2 } })
    expect(writes[1]).toEqual({ field: 'optimize', value: { hideDestructive: true } })

    controller.dispose()
  })

  it('folds accepted fields into the next write so two rows cannot drop each other', async () => {
    const { scope, writes } = stubForm([true, true], savingsFlags)
    const controller = controllerFor(scope)
    const face = controller.inject()

    await expect(face.setOptimize('pageSize', 2)).resolves.toBeUndefined()
    await expect(face.setOptimize('hideDestructive', true)).resolves.toBeUndefined()

    expect(writes[1]).toEqual({ field: 'optimize', value: { pageSize: 2, hideDestructive: true } })
    controller.dispose()
  })

  it('rejects a refused description write instead of resolving as a save', async () => {
    const { scope } = stubForm([false], savingsFlags)
    const controller = controllerFor(scope)

    await expect(controller.inject().updateMcpDescription('global:engram', 'index server')).rejects.toMatchObject({ code: 'rejected' })
    controller.dispose()
  })
})

type EditorProps = ComponentProps<typeof McpEditor>
const localSpec: McpSpec = { type: 'stdio', command: 'node', args: ['fixture.mjs'] }

function editorProps(overrides: Partial<EditorProps> = {}): EditorProps {
  return {
    open: true, mode: 'add', server: undefined, disabled: false, busy: false, error: null,
    describeMcp: vi.fn(async () => ({ target: { scope: 'global' as const }, entryId: 'fixture', spec: localSpec, serverName: 'fixture', disabled: false })),
    listMcpTools: vi.fn(async () => ({ tools: [] })),
    presetName: preset => preset.name ?? preset.id,
    presets: vi.fn(async () => []), plane: 'global', tab: 'config',
    globalWritable: true, globalCreatable: false, onEnableGlobal: vi.fn(async () => 'ready' as const),
    descriptionInitial: '', onUpdateDescription: vi.fn(async () => {}),
    toolRulesInitial: [], onUpdateTools: vi.fn(async () => {}), t,
    onClose: vi.fn(), onSubmit: vi.fn(),
    ...overrides,
  }
}

async function fillEditor(host: HTMLElement, description: string): Promise<void> {
  const json = host.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${dictionary['mcp.form.json']}"]`)
  if (json !== null) await type(host, json, JSON.stringify(localSpec))
  const name = host.querySelector<HTMLInputElement>(`input[aria-label="${dictionary['mcp.form.serverName']}"]`)
  if (name !== null) await type(host, name, 'fixture')
  const describe = host.querySelector<HTMLInputElement>(`input[aria-label="${dictionary['mcp.form.description']}"]`)
  if (describe === null) throw new Error('description field is missing')
  await type(host, describe, description)
}

function saveButton(host: HTMLElement): HTMLButtonElement {
  const found = [...host.querySelectorAll('button')].find(node => node.textContent === dictionary['mcp.form.save'])
  if (found === undefined) throw new Error('save button is missing')
  return found
}

describe('A03 save feedback: row editor dialog', () => {
  it('keeps the dialog open with the refusal and does not hand the row over', async () => {
    const onSubmit = vi.fn()
    const onUpdateDescription = vi.fn(async () => { throw new McpSaveError('rejected', 'host refused the description') })
    const host = await mount(<McpEditor {...editorProps({ onSubmit, onUpdateDescription })} />)

    await fillEditor(host, '索引服务器')
    await act(async () => { saveButton(host).click() })

    expect(onUpdateDescription).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(host.querySelector('[role="dialog"]')).not.toBeNull()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('host refused the description')
  })

  it('hands the row over only after its settings fields were accepted', async () => {
    const order: string[] = []
    const onSubmit = vi.fn(() => { order.push('row') })
    const onUpdateDescription = vi.fn(async () => { order.push('description') })
    const host = await mount(<McpEditor {...editorProps({ onSubmit, onUpdateDescription })} />)

    await fillEditor(host, '索引服务器')
    await act(async () => { saveButton(host).click() })

    expect(onUpdateDescription).toHaveBeenCalledWith('global:fixture', '索引服务器')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(order).toEqual(['description', 'row'])
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })
})
