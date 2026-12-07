import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Star Surge — a starfield rushing out from the center of the frame. Every
   star is derived from its index alone (angle, tempo, phase), and its
   position is a pure function of time, so the field is fully deterministic:
   seeking, reduced-motion stills, and resizes all compose the same sky.
   Stars ease outward on a quadratic ramp — near the center they hang as
   twinkling points, toward the rim they accelerate and stretch into
   streaks. Brightness follows the same ramp, and each star loops back to
   the core when it leaves the frame. */
const TAU = Math.PI * 2

function hash1(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453
  return s - Math.floor(s)
}

export function StarSurge({
  color = ACCENT,
  background = CANVAS,
  speed = 1,
  count = 260,
}: FxProps & { count?: number }) {
  const draw = useMemo<DrawFn>(() => {
    let star = ''
    let bg = ''
    return (ctx, w, h, t) => {
      if (!star) {
        star = cssColor(ctx.canvas, color)
        bg = cssColor(ctx.canvas, background)
      }
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = star
      ctx.lineCap = 'round'

      const cx = w / 2
      const cy = h / 2
      // Stars travel past the far corner before respawning at the core.
      const maxR = Math.hypot(w, h) * 0.56
      const s = t * speed

      for (let i = 0; i < count; i++) {
        const angle = hash1(i * 1.37 + 0.11) * TAU
        const tempo = 0.045 + 0.11 * hash1(i * 2.71 + 5.3)
        const phase = hash1(i * 3.93 + 9.7)

        // Progress loops 0 → 1; the quadratic ramp keeps stars slow near
        // the core and rushing at the rim.
        const p = (phase + s * tempo) % 1
        const q = p * p
        const r = q * maxR

        const dx = Math.cos(angle)
        const dy = Math.sin(angle)

        // Streak length grows with the same ramp — points in the middle,
        // motion-blur dashes near the edge.
        const len = 1 + q * q * maxR * 0.12
        const x = cx + dx * r
        const y = cy + dy * r

        const twinkle = 0.55 + 0.45 * Math.sin(s * (2 + 4 * hash1(i * 4.7 + 2.9)) + phase * TAU)
        ctx.globalAlpha = (0.1 + 0.9 * q) * twinkle
        ctx.lineWidth = 0.6 + 1.1 * q

        ctx.beginPath()
        ctx.moveTo(x - dx * len, y - dy * len)
        ctx.lineTo(x, y)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
  }, [color, background, speed, count])
  return <FxCanvas draw={draw} />
}
