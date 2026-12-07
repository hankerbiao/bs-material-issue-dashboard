import { useMemo } from 'react'
import { ShaderCanvas } from '../ShaderCanvas'
import { CANVAS, type FxProps } from './shared'

/* Dawn Current — one soft current of light flowing across mid-frame,
   like an aurora seen through fog. Two glow layers ride the same idea:
   the band's centerline is displaced by drifting fbm, and intensity is
   an exponential falloff from that wandering line, so the ribbon swells
   where the noise piles up and thins where it cancels. Each layer walks
   the three palette stops along x on its own clock, so hues slide
   through the current instead of sitting still. Everything stays
   diffuse; there is no hard edge in the whole frame. */
const DAWN_CURRENT_FRAG = /* glsl */ `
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
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

vec3 palette(float t) {
  vec3 c = mix(uC0, uC1, smoothstep(0.0, 0.55, t));
  return mix(c, uC2, smoothstep(0.5, 1.0, t));
}

// One glow layer: exponential falloff from an fbm-displaced centerline.
float current(vec2 p, float seed, float s) {
  float wave = (fbm(vec2(p.x * 0.9 + seed, s * 0.1 + seed * 2.0)) - 0.5) * 0.45
    + 0.08 * sin(p.x * 2.2 + seed * 3.0 + s * 0.2);
  float m = abs(p.y - wave);
  float spread = 0.08 + 0.06 * fbm(vec2(p.x * 0.7 + seed * 5.0, s * 0.08));
  // Tighter than a pure exponential: the glow stays soft but the frame
  // above and below the current goes properly dark.
  return exp(-pow(m / spread, 1.6)) * 0.85;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes - 0.5;
  uv.x *= uRes.x / uRes.y;
  float s = uTime * uSpeed;

  vec3 col = vec3(0.0);

  // Two layers on separate clocks, hues sliding along the current.
  float i1 = current(uv, 1.7, s);
  float t1 = 0.5 + 0.5 * sin(uv.x * 1.4 + s * 0.16);
  col += palette(t1) * i1;

  float i2 = current(uv, 6.3, s + 3.0);
  float t2 = 0.5 + 0.5 * sin(uv.x * 1.1 - s * 0.11 + 2.0);
  col += palette(t2) * i2 * 0.6;

  col = 1.0 - exp(-col * 1.6);

  float gr = hash(gl_FragCoord.xy + floor(uTime * 5.0) * vec2(13.7, 7.3));
  col *= 0.93 + 0.14 * gr;
  col += (gr - 0.5) * 0.025;

  gl_FragColor = vec4(uBg + col, 1.0);
}
`

export function DawnCurrent({
  colors = ['#5b8af2', '#a86df2', '#f25b9e'],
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
  return <ShaderCanvas frag={DAWN_CURRENT_FRAG} uniforms={uniforms} />
}
