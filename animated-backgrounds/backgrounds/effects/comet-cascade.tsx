import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { CANVAS, type FxProps } from './shared'

/* Comet Cascade — comet trails pouring down the middle of the frame, then
   banking outward near the floor like a fountain hitting glass. The
   structure is deliberately orderly, not scattered: trails ride fixed,
   evenly spaced lanes, every lane shares one tempo, and phases are
   staggered per wave, so the heads sweep down in synchronized rows. Outer
   lanes bank higher and throw wide; center lanes dive deeper and splay
   narrow — that nesting is what draws the fountain skirt. Each position is
   a pure function of time (fully deterministic). The bend is piecewise: a
   gravity-eased drop, then a squared-out horizontal term that leaves the
   bend with zero slope, so the corner is a curve instead of an elbow. The
   path parameter clamps at the floor and the whole comet dissolves on a
   life envelope instead of exiting geometrically — center trails have
   nowhere to exit. Each trail is two strokes over one path (wide faint
   halo, bright core) whose gradient carries both the palette tint by
   height and the tail's alpha ramp, so the trail stays a continuous
   streak instead of beading at segment joints. */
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

export function CometCascade({
  colors = ['#5b4bd8', '#9b3fd4', '#e04fae'],
  background = CANVAS,
  speed = 1,
  count = 36,
}: Omit<FxProps, 'color'> & { colors?: string[]; count?: number }) {
  const colorKey = colors.join('|')
  const draw = useMemo<DrawFn>(() => {
    let bg = ''
    let stops: [number, number, number][] = []
    // Palette lookup by normalized height: c0 → c1 → c2.
    const mix3 = (u: number): [number, number, number] => {
      const c0 = stops[0]
      const c1 = stops[1] ?? c0
      const c2 = stops[2] ?? c1
      const [a, b, k] = u < 0.5 ? [c0, c1, u * 2] : [c1, c2, u * 2 - 1]
      return [
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k,
        a[2] + (b[2] - a[2]) * k,
      ]
    }
    return (ctx, w, h, t) => {
      if (!bg) {
        bg = cssColor(ctx.canvas, background)
        stops = colors.map((c) => hexRgb(cssColor(ctx.canvas, c)))
      }
      const s = t * speed
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      const cx = w / 2
      const cols = 9
      const waves = Math.max(1, Math.round(count / cols))
      const yStart = h * 0.02
      const maxDrop = h * 0.68 - yStart

      for (let i = 0; i < cols * waves; i++) {
        const li = i % cols
        const ri = (i / cols) | 0
        const off = li / (cols - 1) - 0.5 // -0.5 left … 0.5 right
        const bow = Math.abs(off) * 2 // 0 center … 1 edge
        const jitter = hash1(i * 2.71 + 5.3)

        const x0 = cx + off * w * 0.3 + (jitter - 0.5) * w * 0.012
        // Outer lanes bank high, center lanes dive deep — nested arcs.
        const yBend = h * (0.68 - 0.25 * Math.pow(bow, 1.3))
        const dy2 = Math.max(0, h * 0.88 - yBend)
        const spread = off * 2 * w * 0.72
        // One tempo for the whole cascade; phases stagger per wave so the
        // heads fall in synchronized rows instead of scattering.
        const phase = ri / waves + (hash1(i * 7.9 + 8.3) - 0.5) * 0.03
        const amp = 0.7 + 0.3 * hash1(i * 9.1 + 4.9)
        // Bend arrives sooner on short drops, keeping fall speed shared.
        const ub = 0.62 * ((yBend - yStart) / maxDrop)

        // Head runs past 1 so the tail has time to drain before respawn.
        const u = ((phase + s * 0.1) % 1) * 1.2

        // Fade in at spawn, dissolve before respawn — no geometric exit.
        const env = Math.max(0, Math.min(1, Math.min(u / 0.06, (1.18 - u) / 0.16)))
        if (env <= 0) continue

        const pos = (uu: number): [number, number] => {
          if (uu <= ub) {
            const e = uu / ub
            return [x0, yStart + (yBend - yStart) * Math.pow(e, 1.35)]
          }
          const v = Math.min((uu - ub) / (1 - ub), 1)
          return [
            x0 + spread * Math.pow(v, 2.1),
            yBend + dy2 * (1 - Math.pow(1 - v, 2)),
          ]
        }

        const tail = 0.28 + 0.04 * jitter
        const S = 20
        const pts: [number, number][] = []
        for (let k = 0; k <= S; k++) {
          const uu = u - tail * (1 - k / S)
          if (uu < 0) continue
          pts.push(pos(uu))
        }
        if (pts.length < 2) continue

        const tp = pts[0]
        const head = pts[pts.length - 1]
        const grad = ctx.createLinearGradient(tp[0], tp[1], head[0], head[1])
        for (const q of [0, 0.5, 1]) {
          const pt = pts[Math.round(q * (pts.length - 1))]
          const [r, g, b] = mix3(Math.min(1, pt[1] / h))
          grad.addColorStop(
            q,
            `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${(q * q).toFixed(3)})`,
          )
        }

        ctx.beginPath()
        ctx.moveTo(tp[0], tp[1])
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1])
        ctx.strokeStyle = grad
        ctx.lineWidth = 7
        ctx.globalAlpha = 0.14 * amp * env
        ctx.stroke()
        ctx.lineWidth = 1.9
        ctx.globalAlpha = 0.9 * amp * env
        ctx.stroke()

        // Hot tip: the last sliver of the path burns toward white.
        const neck = pts[pts.length - 2]
        const [hr, hg, hb] = mix3(Math.min(1, head[1] / h))
        ctx.beginPath()
        ctx.moveTo(neck[0], neck[1])
        ctx.lineTo(head[0], head[1])
        ctx.strokeStyle = `rgb(${Math.round(hr + (255 - hr) * 0.6)},${Math.round(hg + (255 - hg) * 0.6)},${Math.round(hb + (255 - hb) * 0.6)})`
        ctx.lineWidth = 2.4
        ctx.globalAlpha = 0.9 * amp * env
        ctx.stroke()
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey, background, speed, count])
  return <FxCanvas draw={draw} />
}
