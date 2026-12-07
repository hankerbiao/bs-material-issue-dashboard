import { useMemo } from 'react'
import { FxCanvas, cssColor, hash2, type DrawFn } from '../FxCanvas'
import { CANVAS, type FxProps } from './shared'

/* Light Strands — a silky ribbon of additive light strands. Dozens of
   translucent sinusoid strands share a centerline and pinch together at the
   envelope's zero crossings, so the crossings burn white; a noise overlay
   adds the film-grain texture. No WebGL — the glow is additive compositing. */
export function LightStrands({
  colors = ['#767676', '#f2f4f8', '#a6abb4'],
  background = CANVAS,
  speed = 1,
}: Omit<FxProps, 'color'> & { colors?: string[] }) {
  const colorKey = colors.join('|')
  const draw = useMemo<DrawFn>(() => {
    let bg = ''
    let resolved: string[] = []
    let pattern: CanvasPattern | null = null
    return (ctx, w, h, t) => {
      if (!bg) {
        bg = cssColor(ctx.canvas, background)
        resolved = colors.map((c) => cssColor(ctx.canvas, c))
        const tile = document.createElement('canvas')
        tile.width = 128
        tile.height = 128
        const tctx = tile.getContext('2d')
        if (tctx) {
          const img = tctx.createImageData(128, 128)
          for (let i = 0; i < img.data.length; i += 4) {
            img.data[i] = 255
            img.data[i + 1] = 255
            img.data[i + 2] = 255
            img.data[i + 3] = hash2(i % 512, i / 512) < 0.6 ? 0 : hash2(i / 4, i % 128) * 90
          }
          tctx.putImageData(img, 0, 0)
          pattern = ctx.createPattern(tile, 'repeat')
        }
      }
      const s = t * speed
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      const c0 = resolved[0]
      const c1 = resolved[1] ?? resolved[0]
      const c2 = resolved[2] ?? resolved[1] ?? resolved[0]
      const grad = ctx.createLinearGradient(0, 0, w, 0)
      grad.addColorStop(0, c0)
      grad.addColorStop(0.3, c1)
      grad.addColorStop(0.5, c2)
      grad.addColorStop(0.7, c1)
      grad.addColorStop(1, c0)

      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = grad

      const strands = 72
      const cy = h / 2
      for (let i = 0; i < strands; i++) {
        const o = i / (strands - 1) - 0.5
        const wob = hash2(i, 7) * 6.283
        ctx.beginPath()
        for (let x = 0; x <= w; x += 5) {
          const u = x / w
          // The band lies flat and level — no vertical path at all. Motion is
          // purely horizontal: the pinch waists and the strand shimmer
          // translate along x, light flowing through a straight ribbon.
          const pinch = Math.sin(u * 6.8 - s * 0.55 + 1.2)
          const y =
            cy +
            o * pinch * h * 0.42 +
            Math.sin(x * 0.02 - s * 1.1 + wob) * 3
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        // Two strokes over the same path: a wide faint halo, then the bright
        // core strand — additive blending turns the pair into a cheap glow.
        ctx.lineWidth = 8
        ctx.globalAlpha = 0.02
        ctx.stroke()
        ctx.lineWidth = 1.4
        ctx.globalAlpha = 0.075
        ctx.stroke()
      }

      if (pattern) {
        // Overlay grain only textures lit pixels — on pure black it is a no-op.
        const step = Math.floor(t * 5)
        ctx.globalCompositeOperation = 'overlay'
        ctx.globalAlpha = 0.55
        ctx.save()
        ctx.translate(((step * 53) % 128) - 64, ((step * 97) % 128) - 64)
        ctx.fillStyle = pattern
        ctx.fillRect(-128, -128, w + 256, h + 256)
        ctx.restore()
      }
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey, background, speed])
  return <FxCanvas draw={draw} />
}
