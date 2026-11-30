---
name: granients
description: Adds animated gradient and generative backgrounds to web pages with Granients, the `granients` npm library (352 styles, including mesh, aurora, grainy, liquid, glass, chrome, neon, particles, noise, retro, glitch and 3D). Use when the user wants a gradient, an animated or shader background, a hero or section background, a mesh, aurora, blob, liquid or grainy gradient, or generative art in a website or app (React, Next.js, Vue, Svelte, Astro, plain HTML) or in an HTML artifact.
---

# Granients

Granients (`granients` on npm) draws 352 live styles with WebGL2. Each style is a single element or component and works with any framework. It saves power on its own: it pauses off screen and in background tabs, caps the frame rate at 60 fps, and limits pixel density. It shows a still frame to people who ask their system for reduced motion, and a plain CSS gradient where WebGL2 is missing.

## Workflow

1. **Read the brief.** Note the mood, the brand colours, where it goes (hero, card, full page or section) and the framework (check `package.json`).
2. **Pick a style.** Search [references/styles.md](references/styles.md) for mood words (grep it; don't read it all), or, where you have a terminal, run `npx granients@1.0.0 list <words>`. Offer one main pick and one or two alternatives, by id. "Picking well" below gives good starting points.
3. **Choose the integration** (see the table), and pin the version for CDN use.
4. **Recolour it** with the brand's colours: `colors` takes 2–6 hex values.
5. **Put content on top** as children, and keep text readable (see "Readable text").
6. **Give it a size.** The element fills its box. Its default minimum height is 150px.

| Project | Use |
|---|---|
| React, Next.js, Remix | `npm i granients` → `import { Gradient } from 'granients/react'` (already a client component) |
| Vue, Svelte, Angular, Astro, Lit, plain HTML with a bundler | `npm i granients` → `import 'granients/element'` once → `<generative-gradient>` |
| No build step, static HTML, Claude artifacts, CodePen | `<script type="module" src="https://cdn.jsdelivr.net/npm/granients@1.0.0/dist/element.js"></script>` → `<generative-gradient>` |
| Full control (vanilla JS, canvas, games) | `import { createGradient } from 'granients'` |

## Code

**HTML (CDN, no build):**

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/granients@1.0.0/dist/element.js"></script>

<generative-gradient preset="gradients/aurora-gradient" colors="#0b1026,#2b59ff,#19f5a0" style="height: 70vh">
  <h1>Ship faster</h1>
</generative-gradient>
```

**React / Next.js:**

```tsx
import { Gradient } from 'granients/react';

export function Hero() {
  return (
    <Gradient preset="gradients/mesh-gradient" colors={['#ff5f6d', '#ffc371', '#3ad1c9']} className="h-[70vh]">
      <h1>Ship faster</h1>
    </Gradient>
  );
}
```

**Vue / Svelte** (after `import 'granients/element'`): use `<generative-gradient preset="…" colors="#a,#b,#c">`. In Vue, set `compilerOptions.isCustomElement = (tag) => tag === 'generative-gradient'`.

**Full-page background behind content:**

```html
<generative-gradient preset="gradients/blurred-gradient" style="position: fixed; inset: 0; z-index: -1"></generative-gradient>
```

**Vanilla JS:**

```js
import { createGradient } from 'granients';
const g = createGradient(document.querySelector('#hero'), { preset: 'liquid/lava-lamp', colors: ['#ff3d00', '#ffb300'] });
// g.update({ colors: [...] }), g.pause(), g.play(), await g.snapshot({ width: 1920 }), g.destroy()
```

Where you have a terminal, run `npx granients@1.0.0 snippet <id> [--react|--npm] [--colors "#a,#b"]` to print these for any style.

## Options

| Option (React prop) | Attribute | What it does |
|---|---|---|
| `preset` | `preset` | Style id. Default `gradients/mesh-gradient`. |
| `colors` | `colors="#a,#b"` | Replaces the style's palette. |
| `effects` | `effects="textures/film-grain"` | Effect styles drawn on top (kind `effect` in the catalogue). |
| `speed` | `speed` | 1 normal, 0.3 calm, 0 still. |
| `paused` | `paused` | Start paused. |
| `seed` | `seed` | Another random layout of the same style. |
| `time` | `time` | Moment shown first, and when still (seconds). |
| `background` | `background` | Colour behind the style. |
| `transparent` | `transparent` | Let the page show through. |
| `quality` | `quality` | Max pixel density. Default 1.5; use 1 for big, heavy backgrounds. |
| `fps` | `fps` | Max frame rate. Default 60; 30 is fine for slow styles. |
| `interactive` | `interactive="false"` | Stop styles that follow the pointer. |
| `reducedMotion` | `reduced-motion="ignore"` | Only when motion is the content. |
| `params` | `params='{"…":…}'` | Advanced per-style settings. |

The full API, events and snapshot details are in [references/api.md](references/api.md).

## Picking well

- **Calm brand or SaaS hero:** `gradients/mesh-gradient`, `gradients/fluid-gradient`, `gradients/blurred-gradient`, `gradients/pastel-gradient`, `gradients/aurora-gradient`.
- **Textured, editorial, warm:** `gradients/grainy-gradient`, `gradients/noise-gradient`, or any gradient plus `effects="textures/film-grain"`.
- **Bold, tech, crypto, gaming:** `gradients/neon-gradient`, `gradients/holographic-gradient`, `gradients/iridescent-gradient`, `liquid/liquid-chrome`, `light/neon-glow`.
- **Glass and premium:** `gradients/glass-gradient`, `futuristic/glassmorphism`, `gradients/metallic-gradient`, `liquid/liquid-metal`.
- **Playful:** `liquid/blob-animation`, `liquid/lava-lamp`, `liquid/metaballs`, `retro/memphis-design`.
- **Night sky and atmosphere:** `nature/aurora-borealis`, `nature/star-fields`, `nature/nebula-art`, `light/volumetric-light`.
- **Retro:** `retro/synthwave`, `retro/vaporwave`, `retro/y2k-aesthetic`, `retro/crt-aesthetic`.
- **Lines and data:** `waves/topographic-lines`, `waves/flowing-ribbons`, `particles/particle-networks`, `particles/flow-fields`.
- **Whole art directions** (several layers, their own colours): kind `scene`, for example `directions/minimalist-luxury`, `directions/cyberpunk`, `directions/solarpunk`.

Prefer the `gradients/*` styles behind text: they are smooth, light to draw and easy to read over. Kinds in the catalogue: `picture` (draws on its own), `scene` (a full composition) and `effect` (goes in `effects`, on top of a picture). Styles flagged `still` do not move.

## Readable text

These are decorative, so the canvas is `aria-hidden`. Keep text readable over them:

- choose darker or softer `colors` behind white text, or lighter ones behind dark text
- or put a scrim between the gradient and the text: `background: rgb(0 0 0 / .35)` on the content, or a `linear-gradient` from transparent to the page colour
- or `backdrop-filter: blur()` on a card

## Performance

- Every live gradient uses its own WebGL context, and browsers allow about 16. Keep it to 1–4 live gradients per page. For grids of many cards, use one live gradient, or still images from `snapshot()`.
- Heavy styles (3D in `geometry/` and `futuristic/`, fluid simulations in `liquid/` and `nature/`, raymarched scenes) suit one showcase section, not every page. For full-screen use, set `quality` to 1 or `fps` to 30.
- The code for each category downloads only when a style from it is used. The core is about 115 kB gzipped; the 3D styles add Three.js (about 210 kB).
- Server rendering is safe: nothing runs until the element or component mounts in the browser.

## Still images

`await gradient.snapshot({ width: 2400, type: 'image/png' })` returns a Blob at any size. Use it for social images, email headers or poster frames. The element and the React ref expose `snapshot()` too.

## Troubleshooting

- **Nothing shows.** The element has no height: give it one. Check the console for `[granients]` messages. An unknown id lists the fix.
- **Vue warns about an unknown element.** Add the `isCustomElement` rule above.
- **Colours look off.** Use hex only (`#rrggbb` or `#rgb`). Some styles use as many colours as you give, others a fixed number, which the library handles.
