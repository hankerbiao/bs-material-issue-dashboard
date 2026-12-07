import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Crest Columns — full-height vertical bars, each carrying one glowing
   crest line inside a vertical gradient: a long fade above the crest, a
   quick drop below it. The crests sit on a V-shaped envelope (deep at the
   center, high at the edges) and ride a traveling wave, so the bright
   line rolls across the columns. Each bar also keeps a steady per-bar
   brightness from its index, which is what draws the light/dark striping
   between neighbors. One linear gradient fill per bar, nothing else. */
function hash1(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}

function hexRgb(hex: string): [number, number, number] {
  let c = hex.replace('#', '').trim()
  if (c.length === 3) c = c.split('').map((ch) => ch + ch).join('')
  const n = parseInt(c, 16)
  if (Number.isNaN(n)) return [255, 255, 255]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function CrestColumns({
  color = ACCENT,
  background = CANVAS,
  speed = 1,
  count = 16,
}: FxProps & { count?: number }) {
  const draw = useMemo<DrawFn>(() => {
    let bg = ''
    let rgb: [number, number, number] | null = null
    return (ctx, w, h, t) => {
      if (!rgb) {
        bg = cssColor(ctx.canvas, background)
        rgb = hexRgb(cssColor(ctx.canvas, color))
      }
      const s = t * speed
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      const [cr, cg, cb] = rgb
      const stop = (a: number) => `rgba(${cr},${cg},${cb},${a.toFixed(3)})`
      const bw = w / count

      for (let i = 0; i < count; i++) {
        const u = count === 1 ? 0.5 : i / (count - 1)
        const bow = Math.abs(u - 0.5) * 2 // 0 center … 1 edge
        // V-shaped envelope plus a traveling wave: the crest dives toward
        // the bottom at the center and rolls as the wave passes.
        const crest =
          0.32 +
          0.42 * (1 - bow) +
          0.1 * Math.sin(s * 0.9 + i * 0.55) +
          0.03 * Math.sin(s * 0.37 + i * 1.7)
        const yc = Math.min(0.94, Math.max(0.06, crest))

        // Steady per-bar brightness — the light/dark striping.
        const shade = 0.35 + 0.65 * hash1(i * 3.13 + 1.7)

        const grad = ctx.createLinearGradient(0, 0, 0, h)
        grad.addColorStop(0, stop(0))
        grad.addColorStop(Math.max(0, yc - 0.45), stop(0.1 * shade))
        grad.addColorStop(yc, stop(shade))
        grad.addColorStop(Math.min(1, yc + 0.06), stop(0.22 * shade))
        grad.addColorStop(1, stop(0.04 * shade))

        ctx.fillStyle = grad
        ctx.fillRect(i * bw, 0, bw + 1, h)
      }
    }
  }, [color, background, speed, count])
  return <FxCanvas draw={draw} />
}
