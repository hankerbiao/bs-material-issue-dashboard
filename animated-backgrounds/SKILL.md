---
name: animated-backgrounds
description: >-
  Add an animated background effect to a React app, behind a hero, section, or
  footer. Use whenever the user wants to add, change, swap, or tune an animated
  background / hero background / canvas or WebGL background effect, or names one
  of the bundled effects (Veil Rays, Silk Flow, Light Strands, Signal Grid,
  Glyph Tide, Ink Halftone, Dither Drift, Horizon Grid, Pulse Beams, Echo Rings,
  Star Surge, Comet Cascade, Mist Orb, Crest Columns, Dot Bloom, Photon Rush,
  Molten Panes, Satin Streaks, Neon Wash, Laser Field, Orbit Trails, Marble
  Flux, Velvet Sweep, Pixel Pulse, Dusk Filaments, Helix Haze, Aurora Spire,
  Glow Threads, Vapor Ribbons, Dawn Current, Shutter Fade, Storm Bolt, Opal
  Film, Gumball Drop, Nimbus Twist, Mercury Veins). Ships thirty-six
  zero-dependency React + TypeScript components that live next to this file in
  ./backgrounds.
---

# Animated Backgrounds

Thirty-six production-ready animated background effects as React components.
Canvas-2D and WebGL, **zero dependencies** (just React). Each effect already
handles DPR/retina scaling, and pauses itself off screen, in a hidden tab, and
under `prefers-reduced-motion`. Five of them also react to the cursor, with no
extra wiring.

The component source lives in the `backgrounds/` folder next to this SKILL.md.

## When to use

Trigger this skill when the user asks to add or change an animated background, a
hero background, a moving/canvas/WebGL background, or names one of the effects
below. If they only describe a vibe ("make my hero feel premium / techy /
retro"), pick the effect that fits from the list.

## Workflow

1. **Install the components once.** Copy the `backgrounds/` folder into the
   project's components directory (detect it, commonly `src/components/`,
   `app/components/`, or `components/`). Result: `<components>/backgrounds/`.
   If it is already there, skip this step.

2. **Pick the effect** that matches what the user wants:

   | Effect          | Feel                                          | Tech      |
   | --------------- | --------------------------------------------- | --------- |
   | `VeilRays`      | Cinematic light beams, premium                | WebGL     |
   | `SilkFlow`      | Soft flowing gradient ribbons                 | WebGL     |
   | `LightStrands`  | Woven strands, energetic/techy                | Canvas-2D |
   | `SignalGrid`    | Twinkling square grid, data                   | Canvas-2D |
   | `GlyphTide`     | ASCII glyph wave, terminal                    | Canvas-2D |
   | `InkHalftone`   | Print halftone dots, editorial                | Canvas-2D |
   | `DitherDrift`   | Lo-fi dithered drift, retro                   | Canvas-2D |
   | `HorizonGrid`   | Perspective grid, synthwave                   | Canvas-2D |
   | `PulseBeams`    | Flickering vertical light columns             | WebGL     |
   | `EchoRings`     | Soft color loops arcing from below            | WebGL     |
   | `StarSurge`     | Starfield rushing out from center             | Canvas-2D |
   | `CometCascade`  | Comet trails bending like a fountain          | Canvas-2D |
   | `MistOrb`       | Slow-turning sphere of fog                    | WebGL     |
   | `CrestColumns`  | Gradient bars with a rolling glow crest       | Canvas-2D |
   | `DotBloom`      | Halftone dots under drifting weather          | Canvas-2D |
   | `PhotonRush`    | Hyperspace streaks from a dark core           | Canvas-2D |
   | `MoltenPanes`   | Liquid chrome in vertical glass panes         | WebGL     |
   | `SatinStreaks`  | Diagonal satin light trails                   | WebGL     |
   | `NeonWash`      | Neon tube igniting, washing the wall          | WebGL     |
   | `LaserField`    | Laser baseline, rising beams, sparks          | Canvas-2D |
   | `OrbitTrails`   | Star-trail arcs circling a center             | Canvas-2D |
   | `MarbleFlux`    | Glossy marbled fluid folds                    | WebGL     |
   | `VelvetSweep`   | One curved cloth ribbon, sparse and dark      | WebGL     |
   | `PixelPulse`    | LED wall pulsing concentric rings             | Canvas-2D |
   | `DuskFilaments` | Neon filaments riding a shared S-curve        | WebGL     |
   | `HelixHaze`     | Dim twisted fiber rope, subtle texture        | WebGL     |
   | `AuroraSpire`   | Column of light with rising silky veils       | WebGL     |
   | `GlowThreads`   | Bending bundles of glowing threads            | WebGL     |
   | `VaporRibbons`  | Wide misty color bands snaking across         | WebGL     |
   | `DawnCurrent`   | Soft aurora current flowing mid-frame         | WebGL     |
   | `ShutterFade`   | Tilted blinds lit by the cursor (interactive) | WebGL     |
   | `StormBolt`     | Lightning bolt that re-strikes                | WebGL     |
   | `OpalFilm`      | Bright pastel iridescent foil (interactive)   | WebGL     |
   | `GumballDrop`   | Glossy balls, real 2D physics (interactive)   | Canvas-2D |
   | `NimbusTwist`   | Halo that squirms on hover (interactive)      | WebGL     |
   | `MercuryVeins`  | Churning liquid-metal veins (interactive)     | WebGL     |

3. **Wire it into the target section.** The effect renders a
   `position: absolute; inset: 0` canvas, so the section it goes behind must be
   `position: relative; overflow: hidden`, and the real content must sit above it
   (its own `position: relative; z-index: 1`, or higher stacking context).

   ```tsx
   import { SignalGrid } from '<components>/backgrounds/effects'

   <section style={{ position: 'relative', overflow: 'hidden' }}>
     <SignalGrid />
     <div style={{ position: 'relative', zIndex: 1 }}>
       {/* existing hero content, untouched */}
     </div>
   </section>
   ```

   Adapt to the project's styling system (Tailwind: `relative overflow-hidden`
   on the section, `relative z-10` on the content). Do not restyle the user's
   content; only add the wrapper positioning and the effect.

4. **Match the brand.** By default effects use `color="#f97316"` and
   `background="#0f1013"` (a few colorful ones ship their own tuned palette).
   Set these to the project's real colors. If the project exposes CSS
   variables, pass them through: `color="var(--color-accent)"`,
   `background="var(--color-background)"`.

5. **Verify.** Run the app and confirm the animation shows behind the section
   with the content fully readable on top. Tune `speed` or colors if asked.

## Props

Shared by most effects:

- `color?: string`: primary color; hex or `var(--token)`. Default `#f97316`.
- `background?: string`: canvas fill behind the effect. Default `#0f1013`.
- `speed?: number`: animation speed multiplier. Default `1`.

Palette effects take `colors={[c1, c2, c3]}` (three stops) instead of `color`:
`SilkFlow`, `LightStrands`, `EchoRings`, `CometCascade`, `PhotonRush`,
`MoltenPanes`, `SatinStreaks`, `DuskFilaments`, `AuroraSpire`, `GlowThreads`,
`VaporRibbons`, `DawnCurrent`, `ShutterFade`, `OrbitTrails`, `GumballDrop`,
`NimbusTwist`.

Per-effect extras (all optional, sensible defaults):

- `count`: `PulseBeams` (beams, 16), `StarSurge` (stars, 260), `CometCascade`
  (trails, 36), `PhotonRush` (streaks, 90), `LaserField` (beams, 70),
  `OrbitTrails` (trails, 80), `GlowThreads` (threads per bundle, 9),
  `ShutterFade` (blinds, 14), `GumballDrop` (balls, 26), `CrestColumns`
  (columns, 16).
- `density`: `DotBloom` (40), `PixelPulse` (42), columns of dots/LEDs across
  the width.
- `panes`: `MoltenPanes` (6).
- `characters`: `GlyphTide`, the dark-to-light glyph ramp.
- `anchor`: `SignalGrid`, `"left" | "right"`.

Interactive effects (`ShutterFade`, `OpalFilm`, `NimbusTwist`, `MercuryVeins`,
`GumballDrop`) listen to pointer movement on `window` automatically. No prop is
needed, and they idle gracefully when the cursor never arrives (touch-only
devices simply see the calm state).

Import everything from the barrel:

```tsx
import { VeilRays, PulseBeams, MercuryVeins } from '<components>/backgrounds/effects'
```

## Gotchas

- The container **must** be `position: relative` (or the canvas escapes to the
  page) and should be `overflow: hidden` (or it bleeds past the section).
- Put **one** effect per section. Do not stack several live effects, each runs
  its own loop.
- WebGL effects render nothing (transparent) if WebGL is unavailable, a
  graceful fallback rather than an error. Prefer a Canvas-2D effect if a hard
  guarantee is needed.
- `GumballDrop` is the one stateful effect: a small real physics sim, so its
  motion is not a pure function of time like the others. Purely cosmetic
  difference; lifecycle handling is identical.
- The components are framework-agnostic React (18/19). Works in Vite, Next.js
  (mark the page/section `"use client"`), Remix, TanStack, Astro React islands.
