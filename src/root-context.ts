import type { Context } from '@deepseek-ai/cordis'

/** Root-context access that works across Cordis releases.
 *
 * Cordis 4.0.4 typed the root context as a plain `ctx.root` property. Later
 * releases keep it under the global symbol `cordis.root`, so a read of
 * `.root` resolves as a service name and throws
 * `cannot get property "root" without inject`. The global symbol is stable
 * across realms and package copies, so resolve it first and fall back to the
 * property the older release exposes.
 *
 * @param ctx - any context in the tree.
 * @returns the application's root context.
 */
export const rootOf = (ctx: Context): Context => {
  const keyed = (ctx as unknown as Record<symbol, Context>)[Symbol.for('cordis.root')]
  if (keyed !== undefined) return keyed
  return (ctx as unknown as { root: Context }).root
}
