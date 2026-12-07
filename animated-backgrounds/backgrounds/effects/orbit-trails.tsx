import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { CANVAS, type FxProps } from './shared'

/* Orbit Trails — thin arcs of light circling a shared center, like star
   trails in a long exposure. Every arc derives from its index: radius,
   span, tint, and an angular speed that falls off with radius, so inner
   orbits whip around while outer ones glide. Each arc is stroked once
   with a conic gradient running transparent tail to bright head, which
   keeps the trail continuous with no segment seams. Positions are pure
   functions of time; the whole sky is deterministic. */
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

export function OrbitTrails({
  colors = ['#8f7bff', '#5b6cff', '#c96af2'],
  background = CANVAS,
  speed = 1,
  count = 80,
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
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.lineCap = 'round'

      const cx = w / 2
      const cy = h / 2
      const maxR = Math.hypot(w, h) * 0.55

      for (let i = 0; i < count; i++) {
        const rr = (0.05 + 0.95 * Math.pow(hash1(i * 1.37 + 0.31), 0.85)) * maxR
        const span = 0.4 + 1.7 * hash1(i * 2.71 + 5.3)
        // Inner orbits whip, outer orbits glide.
        const omega = (0.02 + 26 / (60 + rr)) * (0.6 + 0.8 * hash1(i * 3.9 + 7.7))
        const a0 = hash1(i * 5.9 + 1.9) * TAU + s * omega
        const [cr, cg, cb] = tints[Math.floor(hash1(i * 7.3 + 3.3) * tints.length) % tints.length]
        const amp = 0.45 + 0.55 * hash1(i * 9.1 + 4.9)

        // Conic gradient around the center: transparent at the tail,
        // full at the head, dead past the arc.
        const frac = span / TAU
        const g = ctx.createConicGradient(a0, cx, cy)
        g.addColorStop(0, `rgba(${cr},${cg},${cb},0)`)
        g.addColorStop(frac, `rgba(${cr},${cg},${cb},${amp.toFixed(3)})`)
        g.addColorStop(Math.min(frac + 0.002, 1), 'rgba(0,0,0,0)')
        g.addColorStop(1, 'rgba(0,0,0,0)')

        ctx.strokeStyle = g
        ctx.lineWidth = 1.1 + 1.1 * hash1(i * 11.3 + 8.9)
        ctx.beginPath()
        ctx.arc(cx, cy, rr, a0, a0 + span)
        ctx.stroke()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey, background, speed, count])
  return <FxCanvas draw={draw} />
}
