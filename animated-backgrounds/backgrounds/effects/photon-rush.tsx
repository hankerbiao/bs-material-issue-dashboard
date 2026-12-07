import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { CANVAS, type FxProps } from './shared'

/* Photon Rush — a hyperspace jump: long light streaks racing radially out
   of a dark core. Where Star Surge (/11) is a field of tiny twinkling
   stars, this is a handful of bold comets: every streak is derived from
   its index (angle, tempo, tint) and its position is a pure function of
   time, accelerating hard on a cubic ramp. The center stays dark — streak
   alpha eases in only past the core hole — and each streak is one
   gradient stroke (transparent tail to bright head) under a wide halo
   pass, additively blended, with a near-white hot tip. Streak tint is
   drawn per index from the three palette stops. */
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

export function PhotonRush({
  colors = ['#8f7bff', '#f2f4f8', '#b48cf2'],
  background = CANVAS,
  speed = 1,
  count = 90,
}: Omit<FxProps, 'color'> & { colors?: string[]; count?: number }) {
  const colorKey = colors.join('|')
  const draw = useMemo<DrawFn>(() => {
    let bg = ''
    let tints: [number, number, number][] = []
    return (ctx, w, h, t) => {
      if (!bg) {
        bg = cssColor(ctx.canvas, background)
        tints = colors.map((c) => hexRgb(cssColor(ctx.canvas, c)))
      }
      const s = t * speed
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'

      const cx = w / 2
      const cy = h / 2
      const maxR = Math.hypot(w, h) * 0.58

      for (let i = 0; i < count; i++) {
        const angle = hash1(i * 1.37 + 0.11) * TAU
        const tempo = 0.16 + 0.22 * hash1(i * 2.71 + 5.3)
        const phase = hash1(i * 3.93 + 9.7)
        const tint = tints[Math.floor(hash1(i * 5.21 + 3.3) * tints.length) % tints.length]

        // Accelerating ramp: streaks surface early, then punch outward.
        const p = (phase + s * tempo) % 1
        const q = Math.pow(p, 1.7)
        const r = q * maxR

        // The core stays dark: streaks only surface past the hole.
        const gate = Math.min(1, Math.max(0, (q - 0.05) / 0.1))
        if (gate <= 0) continue

        const dx = Math.cos(angle)
        const dy = Math.sin(angle)
        const len = 6 + q * q * maxR * 0.5
        const hx = cx + dx * r
        const hy = cy + dy * r
        const tx = cx + dx * Math.max(0, r - len)
        const ty = cy + dy * Math.max(0, r - len)

        const amp = (0.65 + 0.35 * hash1(i * 9.1 + 4.9)) * gate
        const [cr, cg, cb] = tint
        const grad = ctx.createLinearGradient(tx, ty, hx, hy)
        grad.addColorStop(0, `rgba(${cr},${cg},${cb},0)`)
        grad.addColorStop(0.7, `rgba(${cr},${cg},${cb},0.55)`)
        grad.addColorStop(1, `rgba(${cr},${cg},${cb},1)`)

        ctx.beginPath()
        ctx.moveTo(tx, ty)
        ctx.lineTo(hx, hy)
        ctx.strokeStyle = grad
        ctx.lineWidth = (0.8 + 2.2 * q) * 3
        ctx.globalAlpha = 0.12 * amp
        ctx.stroke()
        ctx.lineWidth = 0.8 + 2.2 * q
        ctx.globalAlpha = 0.85 * amp
        ctx.stroke()

        // Hot tip: the last sliver burns toward white.
        const nx = hx - dx * Math.min(len, 10 + 26 * q)
        const ny = hy - dy * Math.min(len, 10 + 26 * q)
        ctx.beginPath()
        ctx.moveTo(nx, ny)
        ctx.lineTo(hx, hy)
        ctx.strokeStyle = `rgb(${Math.round(cr + (255 - cr) * 0.7)},${Math.round(cg + (255 - cg) * 0.7)},${Math.round(cb + (255 - cb) * 0.7)})`
        ctx.lineWidth = 1 + 1.6 * q
        ctx.globalAlpha = 0.9 * amp
        ctx.stroke()
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey, background, speed, count])
  return <FxCanvas draw={draw} />
}
