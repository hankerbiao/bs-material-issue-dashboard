import { useMemo } from 'react'
import { ShaderCanvas } from '../ShaderCanvas'
import { CANVAS, type FxProps } from './shared'

/* Mercury Veins — a sea of liquid metal in one color. The fluid comes
   from three coordinate-folding passes (cos/sin shears with a rotation
   between each, amplitudes shrinking per pass), which is what makes the
   surface churn instead of ripple. Brightness is a reciprocal of how
   close a drifting phase plane comes to zero across that folded field:
   near the crossing the surface burns white-hot, everywhere else it
   falls to dark metal. The pointer shifts the fluid's phase and drops a
   damped ripple where it rests, so dragging across the frame stirs the
   pool. */
const MERCURY_VEINS_FRAG = /* glsl */ `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform float uSpeed;
uniform vec2 uMouse;
uniform vec3 uC0;
uniform vec3 uBg;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  float mn = min(uRes.x, uRes.y);
  vec2 uv = (2.0 * gl_FragCoord.xy - uRes) / mn;
  float s = uTime * uSpeed;

  // The pointer leans the fluid's phase.
  vec2 m = (uMouse - 0.5) * 2.0;
  vec2 p = uv + m * 0.3;

  // Three folding passes; a small rotation between passes keeps the
  // churn from aligning into stripes.
  mat2 R = mat2(0.96, -0.28, 0.28, 0.96);
  float amp = 0.34;
  for (int i = 1; i <= 3; i++) {
    float fi = float(i);
    p.x += amp / fi * cos(fi * 2.1 * p.y + s * 0.6 + 1.7);
    p.y += amp / fi * sin(fi * 1.6 * p.x - s * 0.45 + 4.1);
    p = R * p;
  }

  // A damped ripple spreads from wherever the cursor rests.
  vec2 d = uv - m;
  float dist = length(d);
  p += (d / (dist + 1e-3)) * sin(dist * 18.0 - s * 2.2) * exp(-dist * 7.0) * 0.06;

  // Veins: the folded field burns where the phase plane crosses zero.
  float ph = abs(sin(p.x + p.y - s * 0.35));
  float i1 = 0.085 / (ph + 0.07);
  // A second, fainter crossing at another angle enriches the pool.
  float ph2 = abs(sin(p.x - p.y * 0.7 + s * 0.27 + 2.0));
  float i2 = 0.035 / (ph2 + 0.08);

  float i = i1 + i2 * 0.6;
  vec3 col = uC0 * i * 0.7;
  col = 1.0 - exp(-col * 1.9);

  float gr = hash(gl_FragCoord.xy + floor(uTime * 5.0) * vec2(13.7, 7.3));
  col *= 0.94 + 0.12 * gr;
  col += (gr - 0.5) * 0.02;

  gl_FragColor = vec4(uBg + col, 1.0);
}
`

export function MercuryVeins({ color = '#e6e6ec', background = CANVAS, speed = 1 }: FxProps) {
  const uniforms = useMemo(
    () => ({ uC0: color, uBg: background, uSpeed: speed }),
    [color, background, speed],
  )
  return <ShaderCanvas frag={MERCURY_VEINS_FRAG} uniforms={uniforms} mouse />
}
