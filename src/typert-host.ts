/**
 * Host-face Typert contribution for the `mcpUiManager` Remote namespace.
 *
 * The Gateway answers `/api/<namespace>/<method>` for endpoints it can name: a
 * `./typert` artifact it imports, or the live markers of a registered Service.
 * This package ships no generated artifact, so the same descriptor set the
 * browser half mounts is declared here as a host contribution instead.
 *
 * The shape is structural on purpose: the published
 * `@deepseek-ai/dsh-typert-protocol` this package builds against still types the
 * registry contract without `register()`, so the generated artifact's types are
 * mirrored locally rather than imported.
 *
 * @module @guowenzhang/dsh-mcp-manager/typert-host
 */

import type { InvocationDescriptor } from '@deepseek-ai/dsh-typert-protocol'
import { TYPERT_REMOTE } from './remote.ts'

/** Generated contribution shape the Host registry accepts for one package face. */
export interface HostTypertContribution {
  /** Package that owns the contribution. */
  readonly package: string
  /** Which side of the wire the contribution describes. */
  readonly face: 'host'
  /** Generated Zod schema factories; this package declares none. */
  readonly schemas: readonly { readonly name: string, readonly create: () => unknown }[]
  /** Generated reflection model; this package declares none. */
  readonly model: {
    readonly services: readonly unknown[]
    readonly events: readonly unknown[]
    readonly objects: readonly unknown[]
  }
  /** Endpoint definitions the Gateway dispatches. */
  readonly invocations: readonly InvocationDescriptor[]
}

/** Host contribution registering the MCP authoring endpoints with the Gateway. */
export const TYPERT_HOST_CONTRIBUTION: HostTypertContribution = Object.freeze({
  package: TYPERT_REMOTE.package,
  face: 'host' as const,
  schemas: [],
  model: Object.freeze({ services: [], events: [], objects: [] }),
  invocations: TYPERT_REMOTE.descriptors,
})
