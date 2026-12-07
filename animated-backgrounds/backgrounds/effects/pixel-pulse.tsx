import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Pixel Pulse — an LED wall of rounded square cells pulsing as clean
   concentric rings radiating from the center. Every cell's brightness is
   a pure function of its distance to center, so the rings stay perfectly
   circular as they travel outward. Each cell is drawn twice under
   additive blending (soft oversize halo, then the core), and the hottest
   pixels tip toward white like an overdriven LED. Where Signal Grid
   twinkles at random and Dot Bloom follows noise weather, this one moves
   as one synchronized panel. */
function hexRgb(hex: string): [number, number, number] {
  let c = hex.replace('#', '').trim()
  if (c.length === 3) c = c.split('').map((ch) => ch + ch).join('')
  const n = parseInt(c, 16)
  if (Number.isNaN(n)) return [255, 255, 255]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function PixelPulse({
  color = ACCENT,
  background = CANVAS,
  speed = 1,
  density = 42,
}: FxProps & { density?: number }) {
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

      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'

      const cell = Math.min(44, Math.max(10, w / density))
      const cx = w / 2
      const cy = h / 2

      for (let y = cell / 2; y < h + cell; y += cell) {
        for (let x = cell / 2; x < w + cell; x += cell) {
          // Clean concentric rings: brightness depends on distance only.
          const d = Math.hypot(x - cx, y - cy)
          let v = 0.5 + 0.5 * Math.sin(d * 0.02 - s * 2.0)
          // Contrast: lit bands bloom, gaps go dark.
          v = Math.min(1, Math.max(0, (v - 0.25) / 0.65))
          v = v * v * (3 - 2 * v)
          if (v < 0.04) continue

          // Overdriven LEDs tip toward white at the top of the wave.
          const hot = Math.max(0, (v - 0.82) / 0.18) * 0.4
          const r = Math.round(cr + (255 - cr) * hot)
          const g = Math.round(cg + (255 - cg) * hot)
          const b = Math.round(cb + (255 - cb) * hot)

          const side = cell * 0.78
          const halo = cell * 0.94
          const rad = cell * 0.16

          ctx.fillStyle = `rgba(${r},${g},${b},${(0.2 * v).toFixed(3)})`
          ctx.beginPath()
          ctx.roundRect(x - halo / 2, y - halo / 2, halo, halo, rad * 1.4)
          ctx.fill()
          ctx.fillStyle = `rgba(${r},${g},${b},${(0.85 * v).toFixed(3)})`
          ctx.beginPath()
          ctx.roundRect(x - side / 2, y - side / 2, side, side, rad)
          ctx.fill()
        }
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
  }, [color, background, speed, density])
  return <FxCanvas draw={draw} />
}
