import { useMemo } from 'react'
import { FxCanvas, cssColor, hash2, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Dot Bloom — a halftone dot matrix under drifting weather. Where Ink
   Halftone (/05) drives its dot radii with a coherent travelling wave,
   this one samples a three-octave value-noise field whose octaves slide
   in different directions, so soft cloud patches of light form, morph,
   and drift across the grid instead of sweeping through it. Dot radius
   and alpha both follow the field, with a smoothstep contrast curve that
   keeps the patches punchy and the gaps truly dark. */
function vnoise(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const ux = xf * xf * (3 - 2 * xf)
  const uy = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

export function DotBloom({
  color = ACCENT,
  background = CANVAS,
  speed = 1,
  density = 40,
}: FxProps & { density?: number }) {
  const draw = useMemo<DrawFn>(() => {
    let dot = ''
    let bg = ''
    return (ctx, w, h, t) => {
      if (!dot) {
        dot = cssColor(ctx.canvas, color)
        bg = cssColor(ctx.canvas, background)
      }
      const s = t * speed
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = dot

      const cell = Math.min(40, Math.max(8, w / density))
      const ns = 3 // noise patches per frame height
      for (let cy = cell / 2; cy < h + cell; cy += cell) {
        for (let cx = cell / 2; cx < w + cell; cx += cell) {
          const px = (cx / h) * ns
          const py = (cy / h) * ns
          // Octaves translate in different directions — that is what
          // makes the patches morph instead of just scrolling.
          let v =
            0.55 * vnoise(px + s * 0.55, py + s * 0.12) +
            0.3 * vnoise(px * 2.1 + 40 - s * 0.3, py * 2.1 + s * 0.2) +
            0.15 * vnoise(px * 4.2 + 90 + s * 0.5, py * 4.2 - s * 0.35)
          // Contrast curve: bright patches bloom, gaps stay dark.
          v = Math.min(1, Math.max(0, (v - 0.45) / 0.35))
          v = v * v * (3 - 2 * v)

          const r = cell * 0.34 * Math.pow(v, 1.3)
          if (r < 0.3) continue
          // Two passes per dot: a wide faint halo under a muted core —
          // glow without shadowBlur, and nothing burns to full white.
          ctx.globalAlpha = 0.08 * v
          ctx.beginPath()
          ctx.arc(cx, cy, r * 2.2, 0, 6.283)
          ctx.fill()
          ctx.globalAlpha = 0.12 + 0.5 * v
          ctx.beginPath()
          ctx.arc(cx, cy, r, 0, 6.283)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    }
  }, [color, background, speed, density])
  return <FxCanvas draw={draw} />
}
