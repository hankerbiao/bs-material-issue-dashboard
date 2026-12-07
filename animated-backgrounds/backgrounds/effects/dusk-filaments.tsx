import { useMemo } from 'react'
import { ShaderCanvas } from '../ShaderCanvas'
import { CANVAS, type FxProps } from './shared'

/* Dusk Filaments — stacked neon filaments riding one shared S-curve, a
   warm sweep gliding along them. The stack is a single scalar field:
   screen y times the line count plus a two-sine wobble; distance to the
   nearest integer of that field is distance to the nearest filament, so
   every line bends in parallel for free. Each filament is a hot core in
   a wide soft halo, and the red and blue channels sample the field a
   hair apart for a chromatic fringe. Tint slides between the cool and
   warm palette stops as the sweep passes; the third stop burns in the
   core. */
const DUSK_FILAMENTS_FRAG = /* glsl */ `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform float uSpeed;
uniform vec3 uC0;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uBg;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Distance from the field value to its nearest filament, 0..0.5.
float lineDist(float u) {
  return abs(fract(u) - 0.5);
}
// Filament profile: hot core inside a wide soft halo.
float profile(float d) {
  return exp(-pow(d * 26.0, 1.7)) + 0.3 * exp(-pow(d * 7.0, 2.0));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float x = (uv.x - 0.5) * (uRes.x / uRes.y);
  float s = uTime * uSpeed;

  // One shared S-curve bends the whole stack in parallel.
  float wob = 0.75 * sin(x * 1.7 + s * 0.25) + 0.18 * sin(x * 3.1 - s * 0.15);
  float u = uv.y * 4.5 + wob;

  // Chromatic fringe: red and blue ride the field slightly apart.
  float ig = profile(lineDist(u));
  float ir = profile(lineDist(u + 0.012));
  float ib = profile(lineDist(u - 0.012));

  // A warm sweep glides along the filaments.
  float warm = 0.5 + 0.5 * sin(x * 1.2 - s * 0.8 + u * 0.7);
  warm = smoothstep(0.15, 0.85, warm);

  vec3 tint = mix(uC0, uC1, warm);
  vec3 col = vec3(
    tint.r * ir,
    tint.g * ig,
    tint.b * ib
  );
  // The core burns toward the highlight stop.
  col += uC2 * pow(ig, 3.0) * 0.45;
  col = 1.0 - exp(-col * 1.8);

  float gr = hash(gl_FragCoord.xy + floor(uTime * 5.0) * vec2(13.7, 7.3));
  col *= 0.93 + 0.14 * gr;
  col += (gr - 0.5) * 0.025;

  gl_FragColor = vec4(uBg + col, 1.0);
}
`

export function DuskFilaments({
  colors = ['#4638d8', '#f04fd0', '#f2ecff'],
  background = CANVAS,
  speed = 1,
}: Omit<FxProps, 'color'> & { colors?: string[] }) {
  const uniforms = useMemo(
    () => ({
      uC0: colors[0],
      uC1: colors[1] ?? colors[0],
      uC2: colors[2] ?? colors[1] ?? colors[0],
      uBg: background,
      uSpeed: speed,
    }),
    [colors, background, speed],
  )
  return <ShaderCanvas frag={DUSK_FILAMENTS_FRAG} uniforms={uniforms} />
}
