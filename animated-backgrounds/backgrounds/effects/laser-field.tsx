import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Laser Field — a glowing laser baseline along the bottom edge, thin
   beams growing out of it, and sparks drifting up. Everything derives
   from an index and is a pure function of time. Beams stay anchored to
   the floor: each one breathes through a sine envelope (grow, hold,
   retract) at its own tempo, most short, a rare few tall. Sparks launch
   on their own cycles, swaying slightly as they climb, brightest
   mid-flight. Beams and sparks are drawn twice (faint halo + core) under
   additive blending; the floor band is a vertical gradient with a hot
   core line, so the beams read as fed by it. */
const TAU = Math.PI * 2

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

export function LaserField({
  color = ACCENT,
  background = CANVAS,
  speed = 1,
  count = 70,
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
      const [cr, cg, cb] = rgb
      const tint = (a: number) => `rgba(${cr},${cg},${cb},${a.toFixed(3)})`

      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 1

      // Laser baseline: an elliptical glow dome pooled at bottom-center,
      // fading toward the edges instead of burning full width.
      const skirtH = 44
      ctx.save()
      ctx.translate(w / 2, h)
      ctx.scale(1, skirtH / (w * 0.5))
      const dome = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.5)
      dome.addColorStop(0, tint(0.55))
      dome.addColorStop(0.55, tint(0.2))
      dome.addColorStop(1, tint(0))
      ctx.fillStyle = dome
      ctx.fillRect(-w / 2, -w * 0.5, w, w * 0.5)
      ctx.restore()

      // Hot core line, white-hot at center, tapering out with the dome.
      const hotC = `rgba(${Math.round(cr + (255 - cr) * 0.55)},${Math.round(cg + (255 - cg) * 0.55)},${Math.round(cb + (255 - cb) * 0.55)},0.85)`
      const core = ctx.createLinearGradient(0, 0, w, 0)
      core.addColorStop(0, tint(0))
      core.addColorStop(0.16, tint(0.18))
      core.addColorStop(0.5, hotC)
      core.addColorStop(0.84, tint(0.18))
      core.addColorStop(1, tint(0))
      ctx.fillStyle = core
      ctx.fillRect(0, h - 2.5, w, 2.5)

      // Beams: anchored to the floor, breathing through a sine envelope.
      for (let i = 0; i < count; i++) {
        const x = hash1(i * 1.37 + 0.31) * w
        const tempo = 0.06 + 0.16 * hash1(i * 2.71 + 5.3)
        const p = (hash1(i * 3.93 + 9.7) + s * tempo) % 1
        const env = Math.sin(Math.PI * p)
        // Mostly short reeds; a rare few reach high.
        const tall = Math.pow(hash1(i * 5.9 + 1.9), 2.5)
        const len = h * (0.08 + 0.58 * tall) * env
        if (len < 3) continue
        // Beams near the center burn brighter — fed by the dome.
        const centerBias = 1 - Math.min(1, Math.abs(x - w / 2) / (w * 0.55))
        const amp =
          (0.4 + 0.6 * hash1(i * 9.1 + 4.9)) * env * (0.45 + 0.55 * Math.pow(centerBias, 1.2))

        const grad = ctx.createLinearGradient(0, h, 0, h - len)
        grad.addColorStop(0, tint(0.85 * amp))
        grad.addColorStop(1, tint(0))
        ctx.strokeStyle = grad
        ctx.beginPath()
        ctx.moveTo(x, h)
        ctx.lineTo(x, h - len)
        ctx.lineWidth = 3.5
        ctx.globalAlpha = 0.16
        ctx.stroke()
        ctx.lineWidth = 1.1
        ctx.globalAlpha = 1
        ctx.stroke()
      }

      // Sparks: slow climbers, swaying, brightest mid-flight.
      const sparks = Math.round(count * 0.55)
      for (let i = 0; i < sparks; i++) {
        const tempo = 0.03 + 0.06 * hash1(i * 6.7 + 3.7)
        const q = (hash1(i * 7.9 + 8.3) + s * tempo) % 1
        const x =
          hash1(i * 11.3 + 2.9) * w + Math.sin(s * 0.6 + i * 1.7) * 6
        const y = h * (0.98 - q * 0.85)
        const a = Math.sin(Math.PI * q) * (0.35 + 0.65 * hash1(i * 12.7 + 6.1))
        const r = 1 + 2.2 * hash1(i * 13.9 + 0.7)

        ctx.fillStyle = tint(0.12 * a)
        ctx.beginPath()
        ctx.arc(x, y, r * 3, 0, TAU)
        ctx.fill()
        ctx.fillStyle = tint(0.9 * a)
        ctx.beginPath()
        ctx.arc(x, y, r, 0, TAU)
        ctx.fill()
      }

      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
  }, [color, background, speed, count])
  return <FxCanvas draw={draw} />
}
