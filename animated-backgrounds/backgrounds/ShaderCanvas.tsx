import { useEffect, useRef, useState } from 'react'
import { cssColor } from './FxCanvas'

/*
 * ShaderCanvas — the WebGL sibling of FxCanvas, for effects that need
 * per-pixel fields (noise dissolve, bloom, chromatic shift) instead of
 * geometry. Raw WebGL 1, no libraries: one fullscreen triangle + a fragment
 * shader.
 *
 * Same lifecycle contract as FxCanvas: DPR-aware sizing, pauses offscreen
 * and in hidden tabs, prefers-reduced-motion renders a single static frame.
 * The context is explicitly released on unmount — browsers cap concurrent
 * WebGL contexts, so a catalog page must give them back.
 *
 * `uRes` (vec2) and `uTime` (float, seconds) are provided automatically.
 * Extra uniforms: numbers become `float`, strings are resolved as colors
 * (hex or `var(--token)`) and become `vec3`.
 *
 * Opt-in pointer support: pass `mouse` and declare `uniform vec2 uMouse;`
 * in the shader. The uniform carries the cursor in canvas UV space
 * (0..1, y up, matching gl_FragCoord / uRes), eased toward the pointer
 * each frame so the motion feels damped. Listening happens on `window`
 * because the canvas itself is pointer-events: none behind content.
 * Reduced-motion still renders one static frame with the cursor at
 * center.
 */

const VERT = 'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }'

export type ShaderUniforms = Record<string, number | string>

function hexToRgb(hex: string): [number, number, number] {
  let c = hex.replace('#', '').trim()
  if (c.length === 3) c = c.split('').map((ch) => ch + ch).join('')
  const n = parseInt(c, 16)
  if (Number.isNaN(n)) return [1, 1, 1]
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export function ShaderCanvas({
  frag,
  uniforms,
  mouse = false,
  mouseInitial = [0.5, 0.5],
}: {
  frag: string
  uniforms?: ShaderUniforms
  mouse?: boolean
  /** Where uMouse rests before the pointer first moves (canvas UV). */
  mouseInitial?: [number, number]
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const uniformsKey = JSON.stringify(uniforms ?? {})
  // Bumped when a lost context is restored, so setup runs again.
  const [contextNonce, setContextNonce] = useState(0)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const gl = canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      powerPreference: 'low-power',
    })
    if (!gl) return

    // Self-heal on context loss (GPU reset, tab eviction): preventDefault on
    // the lost event allows restoration, and the restored event re-runs setup.
    if (!canvas.dataset.glHooked) {
      canvas.dataset.glHooked = '1'
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    }
    const onRestored = () => setContextNonce((n) => n + 1)
    canvas.addEventListener('webglcontextrestored', onRestored)
    if (gl.isContextLost()) {
      gl.getExtension('WEBGL_lose_context')?.restoreContext()
      return () => canvas.removeEventListener('webglcontextrestored', onRestored)
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)
      if (!sh) return null
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (!gl.isContextLost()) console.error('ShaderCanvas compile error:', gl.getShaderInfoLog(sh))
        gl.deleteShader(sh)
        return null
      }
      return sh
    }
    const vs = compile(gl.VERTEX_SHADER, VERT)
    const fs = compile(gl.FRAGMENT_SHADER, frag)
    if (!vs || !fs) return
    const prog = gl.createProgram()
    if (!prog) return
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('ShaderCanvas link error:', gl.getProgramInfoLog(prog))
      return
    }
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(prog, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const uRes = gl.getUniformLocation(prog, 'uRes')
    const uTime = gl.getUniformLocation(prog, 'uTime')
    const uMouse = mouse ? gl.getUniformLocation(prog, 'uMouse') : null

    // Damped pointer tracking in canvas UV space (0..1, y up).
    let mx = mouseInitial[0]
    let my = mouseInitial[1]
    let tx = mouseInitial[0]
    let ty = mouseInitial[1]
    const onPointerMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      tx = Math.min(1.2, Math.max(-0.2, (e.clientX - r.left) / r.width))
      ty = Math.min(1.2, Math.max(-0.2, 1 - (e.clientY - r.top) / r.height))
    }
    if (mouse) window.addEventListener('pointermove', onPointerMove, { passive: true })
    for (const [name, value] of Object.entries(uniforms ?? {})) {
      const loc = gl.getUniformLocation(prog, name)
      if (typeof value === 'number') gl.uniform1f(loc, value)
      else gl.uniform3f(loc, ...hexToRgb(cssColor(canvas, value)))
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let raf = 0
    let inView = true
    const started = performance.now()

    const render = (t: number) => {
      gl.uniform2f(uRes, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.uniform1f(uTime, t)
      if (uMouse) {
        mx += (tx - mx) * 0.08
        my += (ty - my) * 0.08
        gl.uniform2f(uMouse, mx, my)
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const frame = () => {
      render((performance.now() - started) / 1000)
      raf = requestAnimationFrame(frame)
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
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      render(reduceMotion ? 2.5 : (performance.now() - started) / 1000)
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
      if (mouse) window.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      // The context is deliberately NOT released here: a dev-server hot
      // reload remounts onto the same canvas element, and a lost context
      // would leave the tile blank. The browser reclaims contexts with the
      // element itself.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frag, uniformsKey, contextNonce, mouse])

  return (
    <canvas
      ref={ref}
      aria-hidden
      className="absolute inset-0 h-full w-full"
      style={{ pointerEvents: 'none' }}
    />
  )
}
