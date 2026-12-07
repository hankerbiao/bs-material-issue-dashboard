import { useEffect, useRef } from 'react'

/*
 * FxCanvas — shared engine for the kit's background effects.
 *
 * Every effect is a pure draw function; this component owns the boring parts:
 * DPR-aware sizing, the animation loop, pausing while offscreen or in a
 * hidden tab, and prefers-reduced-motion (one static frame, no loop).
 */

export type DrawFn = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  /** elapsed time in seconds */
  t: number,
) => void

/** Resolve a `var(--token)` reference (or pass a literal color through). */
export function cssColor(el: HTMLElement, color: string): string {
  if (!color.startsWith('var(')) return color
  const name = color.slice(4, -1).trim()
  return getComputedStyle(el).getPropertyValue(name).trim() || '#f97316'
}

/** Deterministic per-cell pseudo-random in [0, 1) — stable across frames. */
export function hash2(i: number, j: number): number {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453
  return s - Math.floor(s)
}

export function FxCanvas({ draw }: { draw: DrawFn }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = 1

    let w = 0
    let h = 0
    let raf = 0
    let inView = true
    const started = performance.now()
    let lastDraw = 0
    const minFrameMs = 42 // ~24fps cap for smooth low-CPU ambient background

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      if (now - lastDraw < minFrameMs) return
      lastDraw = now
      draw(ctx, w, h, (now - started) / 1000)
    }
    const start = () => {
      if (reduceMotion || raf || !inView || document.hidden) return
      raf = requestAnimationFrame(frame)
    }
    const stop = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }

    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // Reduced motion still deserves a composed frame, not a blank tile.
      draw(ctx, w, h, reduceMotion ? 2.5 : (performance.now() - started) / 1000)
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()

    const io = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? true
      if (inView) start()
      else stop()
    })
    io.observe(canvas)

    const onVisibility = () => {
      if (document.hidden) stop()
      else start()
    }
    document.addEventListener('visibilitychange', onVisibility)
    start()

    return () => {
      stop()
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [draw])

  return (
    <canvas
      ref={ref}
      aria-hidden
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  )
}
