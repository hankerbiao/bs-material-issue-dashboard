import { useMemo } from 'react'
import { FxCanvas, cssColor, type DrawFn } from '../FxCanvas'
import { ACCENT, CANVAS, type FxProps } from './shared'

/* Glyph Tide — a density ramp of terminal glyphs breathing as a wave field. */
export function GlyphTide({
  color = ACCENT,
  background = CANVAS,
  speed = 1,
  characters = ' .:-+*=%@#',
}: FxProps & { characters?: string }) {
  const draw = useMemo<DrawFn>(() => {
    let glyph = ''
    let bg = ''
    let font = ''
    return (ctx, w, h, t) => {
      if (!glyph) {
        glyph = cssColor(ctx.canvas, color)
        bg = cssColor(ctx.canvas, background)
        const mono = getComputedStyle(ctx.canvas).getPropertyValue('--font-mono').trim()
        font = `12px ${mono || 'monospace'}`
      }
      const s = t * speed
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = glyph
      ctx.font = font
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const cell = 14
      for (let cy = cell / 2; cy < h; cy += cell) {
        for (let cx = cell / 2; cx < w; cx += cell) {
          const w1 = 0.5 + 0.5 * Math.sin(cx * 0.03 + s * 1.1 + Math.sin(cy * 0.045 + s * 0.6) * 2)
          const w2 = 0.5 + 0.5 * Math.sin((cx + cy) * 0.012 - s * 0.8)
          const v = w1 * 0.65 + w2 * 0.35
          const idx = Math.min(characters.length - 1, Math.floor(v * characters.length))
          const ch = characters[idx]
          if (ch === ' ') continue
          ctx.globalAlpha = 0.2 + 0.8 * v
          ctx.fillText(ch, cx, cy)
        }
      }
      ctx.globalAlpha = 1
    }
  }, [color, background, speed, characters])
  return <FxCanvas draw={draw} />
}
