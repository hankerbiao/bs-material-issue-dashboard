import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Dither Drift — smooth wave bands quantized through a Bayer matrix into a
   retro ordered-dither pattern. */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]

export function DitherDrift({ color = ACCENT, background = CANVAS, speed = 1 }: FxProps) {
  const draw = useMemo<DrawFn>(() => {
    let fill = ''
    let bg = ''
    return (ctx, w, h, t) => {
      if (!fill) {
        fill = cssColor(ctx.canvas, color)
        bg = cssColor(ctx.canvas, background)
      }
      const s = t * speed
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = fill
      // Kept well below full strength so hero text stays readable on top.
      ctx.globalAlpha = 0.55

      const block = 7
      const cols = Math.ceil(w / block)
      const rows = Math.ceil(h / block)
      for (let j = 0; j < rows; j++) {
        const bayerRow = BAYER[j % 4]
        for (let i = 0; i < cols; i++) {
          const px = i * block
          const py = j * block
          const w1 = 0.5 + 0.5 * Math.sin(py * 0.02 - s * 0.9 + Math.sin(px * 0.008 + s * 0.35) * 2.2)
          const w2 = 0.5 + 0.5 * Math.sin((px - py) * 0.01 + s * 0.5)
          const v = w1 * 0.7 + w2 * 0.3
          if (v > (bayerRow[i % 4] + 0.5) / 16) {
            ctx.fillRect(px, py, block - 1, block - 1)
          }
        }
      }
      ctx.globalAlpha = 1
    }
  }, [color, background, speed])
  return <FxCanvas draw={draw} />
}
