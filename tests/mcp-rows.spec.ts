/**
 * Regression: the global plane keeps answering after Include 1.2 removed
 * `EntryTree.write()`.
 *
 * Two things used to make every composed global MCP row disappear from the
 * on-demand inventory on harness 0.2.2-alpha.2 and later: the file-backed
 * include was only recognized while its tree exposed `write()`, and the
 * loader-scan fallback read the instance `disabled` getter that the preload
 * gate shadows on the rows it holds. Both answers said "disabled", so
 * `renderMcpInventory` produced an empty section and `mcp_load` refused every
 * server.
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { createMcpPreloadGate, isGlobalPlaneTree } from '../src/mcp-gate.ts'
import { listMcpRows } from '../src/lazy-mcp.ts'

const MCP = '@deepseek-ai/dsh-mcp-client'

/** One composed row as the Loader hands it out. */
function row(id: string, options: { disabled?: boolean } = {}) {
  return {
    id,
    options: { id, name: MCP, ...options },
    disabled: options.disabled === true,
    fiber: { state: 2, uid: 7 },
  }
}

/** A file-backed include in the shape Include 1.2 mounts: no `write()`. */
function currentInclude(entries: readonly unknown[]) {
  const tree = { filename: '/cfg/mcp.cordis.yml', commit: () => {}, flush: async () => {}, entries: () => entries }
  return { id: 'global-include', options: { name: 'cordis:include' }, disabled: false, subtree: tree }
}

/** A host context whose Loader mounts exactly these root entries. */
function contextWith(entries: readonly unknown[]): Context {
  // `EntryTree.entries()` yields this tree and every nested subtree, which is
  // how a row inside the global Include reaches the loader scan at all.
  const walk = (tree: { entries(): Iterable<{ subtree?: unknown }> }): unknown[] => [...tree.entries()].flatMap(entry =>
    entry.subtree === undefined ? [entry] : [entry, ...walk(entry.subtree as { entries(): Iterable<never> })])
  const root = { entries: () => entries }
  return {
    get: (name: string) => (name === 'loader' ? { entries: () => walk(root) } : undefined),
  } as unknown as Context
}

/** The subset of the gate {@link listMcpRows} reads. */
function gateWith(overrides: { suppressed?: readonly string[]; global?: readonly unknown[] }) {
  return {
    reconcile: async () => {},
    suppressedEntryIds: () => overrides.suppressed ?? [],
    suppressedKeys: () => [],
    globalRows: () => overrides.global ?? [],
    dispose: () => {},
  } as never
}

describe('global plane without EntryTree.write()', () => {
  it('recognizes the include by its composition file, not by a removed method', () => {
    const include = currentInclude([])
    expect(isGlobalPlaneTree(include.subtree)).toBe(true)
    expect(isGlobalPlaneTree({ filename: '/cfg/cordis.yml', write: () => {} })).toBe(true)
    // An in-memory composed tree has no filename and is never the global plane.
    expect(isGlobalPlaneTree({ entries: () => [] })).toBe(false)
    expect(isGlobalPlaneTree(undefined)).toBe(false)
  })

  it('answers the gate with global rows it can hold', () => {
    const include = currentInclude([row('global-server')])
    const gate = createMcpPreloadGate(
      contextWith([include]),
      () => 'dynamic',
      Object.assign(() => [], { ownsTree: () => false }),
    )
    expect(gate.globalRows?.()).toMatchObject([{ entryId: 'global-server', enabled: true }])
    gate.dispose()
  })

  it('offers a held row the gate scan finds, instead of its shadowed getter', () => {
    const entry = row('global-server')
    // What the gate does to a row it holds: the declaration stays as the user
    // wrote it, while the instance reads disabled so the Loader skips `init`.
    Object.defineProperty(entry, 'disabled', { configurable: true, enumerable: false, value: true })
    const rows = listMcpRows(
      contextWith([currentInclude([entry])]),
      gateWith({ suppressed: ['global-server'] }),
    )
    expect(rows.map(candidate => `${candidate.serverName}:${candidate.enabled}`)).toEqual(['global-server:true'])
  })

  it('still reports a row the user disabled', () => {
    const rows = listMcpRows(
      contextWith([currentInclude([row('off', { disabled: true })])]),
      gateWith({}),
    )
    expect(rows.map(candidate => `${candidate.serverName}:${candidate.enabled}`)).toEqual(['off:false'])
  })
})
