import { useMemo } from 'react'
import { ShaderCanvas } from '../ShaderCanvas'
import { CANVAS, type FxProps } from './shared'

/* Aurora Spire — a slow column of light climbing through the frame,
   silky veils rising inside it. The column is a Gaussian envelope around
   a slightly tilted axis that snakes with low-frequency noise; inside,
   domain-warped fbm sampled in column-local coordinates rises steadily,
   and a phase shear across the width makes the veils appear to wrap
   around the column rather than just scroll up. Color runs bottom stop
   to top stop along the height, with the third stop burning in the
   densest wisps. No raymarching, no dependencies: the volumetric feel is
   faked in 2D for a fraction of the cost. */
const AURORA_SPIRE_FRAG = /* glsl */ `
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

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = vec2((uv.x - 0.5) * (uRes.x / uRes.y), uv.y);
  float s = uTime * uSpeed;

  // Tilted axis that snakes slowly with height.
  float axis = (uv.y - 0.5) * 0.22 + 0.12 * (fbm(vec2(uv.y * 1.6, s * 0.07)) - 0.5);
  float dx = p.x - axis;

  // Column envelope: a soft Gaussian whose width breathes with height.
  float wdt = 0.2 + 0.08 * fbm(vec2(uv.y * 2.2 + 7.0, s * 0.06));
  float column = exp(-pow(dx / wdt, 2.0));

  // Rising veils: warped fbm in column-local coordinates. The phase
  // shear across the width fakes the wrap-around rotation.
  vec2 q = vec2(dx * 3.0 + uv.y * 1.4 + s * 0.18, uv.y * 1.3 - s * 0.28);
  float warp = fbm(q * 1.6 + vec2(0.0, s * 0.05));
  float veil = fbm(q * 2.1 + vec2(warp * 1.7, -warp * 0.5));
  veil = pow(smoothstep(0.3, 0.85, veil), 1.7);

  // A finer, faster layer of wisps on top.
  float wisp = fbm(vec2(dx * 6.5 - uv.y * 2.0 - s * 0.1, uv.y * 3.2 - s * 0.5));
  wisp = pow(smoothstep(0.5, 0.9, wisp), 2.0) * 0.6;

  float i = column * (veil + wisp) + column * column * 0.12;

  // Bottom stop to top stop along the height; hottest wisps burn to the
  // third stop.
  vec3 tint = mix(uC1, uC0, smoothstep(0.05, 0.95, uv.y));
  vec3 col = tint * i * 1.6 + uC2 * pow(i, 3.0) * 0.45;
  col = 1.0 - exp(-col * 1.7);

  float gr = hash(gl_FragCoord.xy + floor(uTime * 5.0) * vec2(13.7, 7.3));
  col *= 0.93 + 0.14 * gr;
  col += (gr - 0.5) * 0.025;

  gl_FragColor = vec4(uBg + col, 1.0);
}
`

export function AuroraSpire({
  colors = ['#6d4df2', '#f27dd7', '#f4ecff'],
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
  return <ShaderCanvas frag={AURORA_SPIRE_FRAG} uniforms={uniforms} />
}
