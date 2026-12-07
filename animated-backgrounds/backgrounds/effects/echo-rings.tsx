import { useMemo } from 'react'
import { ShaderCanvas } from '../ShaderCanvas'
import { CANVAS, type FxProps } from './shared'

/* Echo Rings — soft color loops arcing across the frame. The ring center
   sits below the bottom edge (drifting a touch), so the loops read as wide
   arcs instead of a bullseye. Hue travels with radius: c0 holds the core,
   c1 the midfield, c2 the rim. Each RGB channel rides the same outward
   ripple a hair out of phase, which smears band edges into chromatic
   transitions rather than hard cuts. Everything stays blurred and slow; a
   core glow keeps the low center luminous under hero content. */
const ECHO_RINGS_FRAG = /* glsl */ `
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

void main() {
  vec2 uv = gl_FragCoord.xy / uRes - 0.5;
  uv.x *= uRes.x / uRes.y;
  float s = uTime * uSpeed;

  // Ring center floats below the bottom edge and drifts slowly.
  vec2 c = vec2(0.06 * sin(s * 0.18), -0.9 + 0.05 * sin(s * 0.11));
  float r = length(uv - c);

  // Wide soft rings drifting outward. Each channel is phased a hair
  // apart, so crest edges shift hue instead of cutting hard.
  float ph = r * 24.0 - s * 0.9;
  vec3 ripple = vec3(
    0.5 + 0.5 * sin(ph + 0.28),
    0.5 + 0.5 * sin(ph),
    0.5 + 0.5 * sin(ph - 0.28)
  );
  // Shape the wave so valleys sink to the canvas while crests stay wide
  // and soft.
  ripple = smoothstep(vec3(0.32), vec3(0.97), ripple);

  // Hue travels with radius: core color low, rim color far out.
  float rn = clamp((r - 0.35) / 1.15, 0.0, 1.0);
  vec3 hue = mix(uC0, uC1, smoothstep(0.0, 0.55, rn));
  hue = mix(hue, uC2, smoothstep(0.45, 1.0, rn));

  vec3 col = hue * ripple * 0.65;
  col += uC0 * exp(-r * 2.0) * 0.4; // luminous core low in the frame
  col = 1.0 - exp(-col * 1.7);

  // A whisper of grain so large soft gradients don't band.
  float gr = hash(gl_FragCoord.xy + floor(uTime * 5.0) * vec2(13.7, 7.3));
  col *= 0.96 + 0.08 * gr;
  col += (gr - 0.5) * 0.015;

  gl_FragColor = vec4(uBg + col, 1.0);
}
`

export function EchoRings({
  colors = ['#4130d6', '#8d2fd0', '#d62a55'],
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
  return <ShaderCanvas frag={ECHO_RINGS_FRAG} uniforms={uniforms} />
}
