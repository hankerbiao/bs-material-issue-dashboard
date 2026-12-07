import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Horizon Grid — an endless floor grid scrolling toward the viewer,
   with a soft glow at the horizon. */
export function HorizonGrid({ color = ACCENT, background = CANVAS, speed = 1 }: FxProps) {
  const draw = useMemo<DrawFn>(() => {
    let line = ''
    let bg = ''
    return (ctx, w, h, t) => {
      if (!line) {
        line = cssColor(ctx.canvas, color)
        bg = cssColor(ctx.canvas, background)
      }
      const s = t * speed
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      const y0 = h * 0.42
      const cx = w / 2
      ctx.strokeStyle = line
      ctx.lineWidth = 1

      // Horizon glow band.
      const glow = ctx.createLinearGradient(0, y0 - 42, 0, y0)
      glow.addColorStop(0, 'transparent')
      glow.addColorStop(1, line)
      ctx.save()
      ctx.globalAlpha = 0.22
      ctx.fillStyle = glow
      ctx.fillRect(0, y0 - 42, w, 42)
      ctx.restore()

      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.moveTo(0, y0)
      ctx.lineTo(w, y0)
      ctx.stroke()

      // Verticals fanning out from the vanishing point.
      for (let u = -11; u <= 11; u++) {
        ctx.globalAlpha = 0.12 + 0.3 * (1 - Math.abs(u) / 12)
        ctx.beginPath()
        ctx.moveTo(cx, y0)
        ctx.lineTo(cx + u * w * 0.11, h + 10)
        ctx.stroke()
      }

      // Horizontals flowing toward the viewer.
      const rows = 13
      const frac = (s * 0.55) % 1
      for (let k = 1; k <= rows; k++) {
        const p = (k - 1 + frac) / rows
        const y = y0 + (h - y0) * Math.pow(p, 2.4)
        ctx.globalAlpha = 0.1 + 0.75 * p
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
  }, [color, background, speed])
  return <FxCanvas draw={draw} />
}
