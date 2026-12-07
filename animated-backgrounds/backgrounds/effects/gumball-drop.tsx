import { useEffect, useMemo, useRef } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { CANVAS, type FxProps } from './shared'

/* Gumball Drop — glossy balls tumbling into a pit, shoved around by the
   cursor. The kit's one stateful exception: this is a real little 2D
   physics simulation (gravity, wall bounce, pairwise collisions with
   positional separation, a phantom cursor ball that shoulders through
   the pile), so it keeps velocities between frames instead of being a
   pure function of time. The 3D look is faked per ball with an offset
   radial gradient plus a specular dot — no lights, no meshes, no
   dependencies. Balls re-seed deterministically from their index
   whenever the canvas is resized. */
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

type Ball = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  c: [number, number, number]
}

export function GumballDrop({
  colors = ['#4c3ff2', '#f0f0f4', '#5c5a66'],
  background = CANVAS,
  speed = 1,
  count = 26,
}: Omit<FxProps, 'color'> & { colors?: string[]; count?: number }) {
  const pointerRef = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  const colorKey = colors.join('|')
  const draw = useMemo<DrawFn>(() => {
    let bg = ''
    let stops: [number, number, number][] = []
    let balls: Ball[] = []
    let simW = 0
    let simH = 0
    let lastT = 0

    const mix3 = (u: number): [number, number, number] => {
      const c0 = stops[0]
      const c1 = stops[1] ?? c0
      const c2 = stops[2] ?? c1
      const [a, b, k] = u < 0.5 ? [c0, c1, u * 2] : [c1, c2, u * 2 - 1]
      return [
        Math.round(a[0] + (b[0] - a[0]) * k),
        Math.round(a[1] + (b[1] - a[1]) * k),
        Math.round(a[2] + (b[2] - a[2]) * k),
      ]
    }

    const seed = (w: number, h: number) => {
      simW = w
      simH = h
      balls = []
      const base = Math.min(w, h)
      for (let i = 0; i < count; i++) {
        const r = base * (0.035 + 0.055 * Math.pow(hash1(i * 1.37 + 0.31), 1.4))
        balls.push({
          x: r + hash1(i * 2.71 + 5.3) * (w - 2 * r),
          y: r + hash1(i * 3.93 + 9.7) * (h - 2 * r),
          vx: (hash1(i * 5.9 + 1.9) - 0.5) * base * 0.4,
          vy: (hash1(i * 7.9 + 8.3) - 0.5) * base * 0.2,
          r,
          c: mix3(hash1(i * 9.1 + 4.9)),
        })
      }
    }

    return (ctx, w, h, t) => {
      if (!bg) {
        bg = cssColor(ctx.canvas, background)
        stops = colors.map((c) => hexRgb(cssColor(ctx.canvas, c)))
      }
      if (w !== simW || h !== simH) seed(w, h)

      const dt = Math.min(Math.max(t - lastT, 0), 0.05) * speed
      lastT = t

      // Integrate: gravity, drag, walls (ceiling open).
      const g = h * 2.2
      const bounce = 0.78
      for (const b of balls) {
        b.vy += g * dt
        b.vx *= 0.999
        b.vy *= 0.999
        b.x += b.vx * dt
        b.y += b.vy * dt
        if (b.x - b.r < 0) {
          b.x = b.r
          b.vx = -b.vx * bounce
        } else if (b.x + b.r > w) {
          b.x = w - b.r
          b.vx = -b.vx * bounce
        }
        if (b.y + b.r > h) {
          b.y = h - b.r
          b.vy = -b.vy * bounce
          b.vx *= 0.96
        }
      }

      // Pairwise collisions: positional separation plus a normal-velocity
      // swap, two relaxation passes so piles stay firm.
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < balls.length; i++) {
          for (let j = i + 1; j < balls.length; j++) {
            const A = balls[i]
            const B = balls[j]
            const dx = B.x - A.x
            const dy = B.y - A.y
            const dist = Math.hypot(dx, dy) || 1e-4
            const overlap = A.r + B.r - dist
            if (overlap > 0) {
              const nx = dx / dist
              const ny = dy / dist
              const push = overlap / 2
              A.x -= nx * push
              A.y -= ny * push
              B.x += nx * push
              B.y += ny * push
              const va = A.vx * nx + A.vy * ny
              const vb = B.vx * nx + B.vy * ny
              const dv = (va - vb) * 0.82
              if (dv > 0) {
                A.vx -= dv * nx
                A.vy -= dv * ny
                B.vx += dv * nx
                B.vy += dv * ny
              }
            }
          }
        }
      }

      // The cursor is a phantom ball shouldering through the pile.
      const pt = pointerRef.current
      if (pt) {
        const rect = ctx.canvas.getBoundingClientRect()
        const px = pt.x - rect.left
        const py = pt.y - rect.top
        if (px > -50 && px < w + 50 && py > -50 && py < h + 50) {
          const pr = Math.min(w, h) * 0.09
          for (const b of balls) {
            const dx = b.x - px
            const dy = b.y - py
            const dist = Math.hypot(dx, dy) || 1e-4
            const overlap = pr + b.r - dist
            if (overlap > 0) {
              const nx = dx / dist
              const ny = dy / dist
              b.x += nx * overlap
              b.y += ny * overlap
              b.vx += nx * overlap * 14
              b.vy += ny * overlap * 14
            }
          }
        }
      }

      // Render: offset radial gradient + specular dot fakes the 3D.
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      for (const b of balls) {
        const [r, gc, bl] = b.c
        const grad = ctx.createRadialGradient(
          b.x - b.r * 0.35,
          b.y - b.r * 0.4,
          b.r * 0.1,
          b.x,
          b.y,
          b.r,
        )
        grad.addColorStop(0, `rgb(${Math.min(255, r + 90)},${Math.min(255, gc + 90)},${Math.min(255, bl + 90)})`)
        grad.addColorStop(0.55, `rgb(${r},${gc},${bl})`)
        grad.addColorStop(1, `rgb(${Math.round(r * 0.4)},${Math.round(gc * 0.4)},${Math.round(bl * 0.4)})`)
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r, 0, 6.283)
        ctx.fill()

        ctx.fillStyle = 'rgba(255,255,255,0.55)'
        ctx.beginPath()
        ctx.arc(b.x - b.r * 0.42, b.y - b.r * 0.46, b.r * 0.16, 0, 6.283)
        ctx.fill()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey, background, speed, count])
  return <FxCanvas draw={draw} />
}
