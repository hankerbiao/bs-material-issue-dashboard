import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Ink Halftone — print-style halftone dots, radius modulated by a
   travelling wave field. */
export function InkHalftone({ color = ACCENT, background = CANVAS, speed = 1 }: FxProps) {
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

      const cell = 13
      for (let cy = cell / 2; cy < h + cell; cy += cell) {
        for (let cx = cell / 2; cx < w + cell; cx += cell) {
          const w1 = 0.5 + 0.5 * Math.sin((cx + cy * 1.4) * 0.018 - s * 1.1)
          const w2 = 0.5 + 0.5 * Math.sin(cx * 0.03 - s * 0.55 + Math.sin(cy * 0.02 + s * 0.4) * 1.5)
          const v = w1 * 0.55 + w2 * 0.45
          const r = 5.4 * Math.pow(v, 1.35)
          if (r < 0.4) continue
          ctx.globalAlpha = 0.3 + 0.7 * v
          ctx.beginPath()
          ctx.arc(cx, cy, r, 0, 6.283)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    }
  }, [color, background, speed])
  return <FxCanvas draw={draw} />
}
