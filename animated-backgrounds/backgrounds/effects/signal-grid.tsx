import { useMemo } from 'react'
import { FxCanvas, cssColor, hash2, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Signal Grid — a fine grid of squares that quietly twinkle, dense at
   one edge and fading to empty at the other. */
export function SignalGrid({
  color = ACCENT,
  background = CANVAS,
  speed = 1,
  anchor = 'left',
}: FxProps & { anchor?: 'left' | 'right' }) {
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

      const cell = 18
      const size = 9
      const cols = Math.ceil(w / cell)
      const rows = Math.ceil(h / cell)
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const r = hash2(i, j)
          const px = i * cell + cell / 2
          const density = anchor === 'left' ? 1 - px / w : px / w
          if (r > density * 0.92) continue
          const period = 1.6 + hash2(j, i) * 3
          const tw = 0.5 + 0.5 * Math.sin((s * 6.283) / period + r * 6.283)
          const a = Math.pow(tw, 3)
          ctx.globalAlpha = 0.08 + 0.92 * a * (0.35 + 0.65 * density)
          ctx.fillRect(px - size / 2, j * cell + (cell - size) / 2, size, size)
        }
      }
      ctx.globalAlpha = 1
    }
  }, [color, background, speed, anchor])
  return <FxCanvas draw={draw} />
}
