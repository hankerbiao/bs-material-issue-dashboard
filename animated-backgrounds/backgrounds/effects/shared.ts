/*
 * Shared prop contract for the kit's background effects. Each effect lives
 * in its own file in this folder — open the one you need; the barrel
 * (index.ts) re-exports them all under `./backgrounds/effects`.
 */

export type FxProps = {
  /** Primary effect color — hex or `var(--token)`. */
  color?: string
  /** Canvas fill behind the effect — hex or `var(--token)`. */
  background?: string
  /** Animation speed multiplier. */
  speed?: number
}

// Default colors. Plain hex so the effects work in any project with zero setup.
// You can also pass `color` / `background` props (a hex, or a `var(--token)`
// reference if you wire these to your own CSS variables).
export const ACCENT = '#f97316'
export const CANVAS = '#0f1013'
