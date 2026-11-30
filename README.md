<div align="center">

<img src="website/public/og.jpg" alt="Granients: add moving gradients to anything you build" width="100%" />

<br />
<br />

# Granients

**352 animated gradients for the web.**<br />
Add one to any page with a single HTML tag or a React component. Free and open source.

<br />

[![License: MIT](https://img.shields.io/badge/license-MIT-0e0e10?style=flat-square)](LICENSE)
[![352 styles](https://img.shields.io/badge/styles-352-0e0e10?style=flat-square)](#the-catalogue)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-0e0e10?style=flat-square)](packages/granients/package.json)
[![Types included](https://img.shields.io/badge/types-included-0e0e10?style=flat-square)](packages/granients/types)
[![CI](https://img.shields.io/github/actions/workflow/status/gibssheree/granients/ci.yml?branch=main&style=flat-square&label=CI&color=0e0e10)](https://github.com/gibssheree/granients/actions/workflows/ci.yml)

[Quick start](#quick-start) &nbsp;·&nbsp; [Styles](#the-catalogue) &nbsp;·&nbsp; [Options](#options) &nbsp;·&nbsp; [Claude skill](#claude-skill) &nbsp;·&nbsp; [Run it locally](#run-it-locally) &nbsp;·&nbsp; [Contributing](CONTRIBUTING.md)

</div>

<br />

<table>
  <tr>
    <td width="25%"><img src="website/public/styles/gradients-mesh-gradient.webp" alt="Mesh Gradient" /><br /><sub><b>Mesh</b> · <code>gradients/mesh-gradient</code></sub></td>
    <td width="25%"><img src="website/public/styles/gradients-liquid-gradient.webp" alt="Liquid Gradient" /><br /><sub><b>Liquid</b> · <code>gradients/liquid-gradient</code></sub></td>
    <td width="25%"><img src="website/public/styles/gradients-holographic-gradient.webp" alt="Holographic Gradient" /><br /><sub><b>Holographic</b> · <code>gradients/holographic-gradient</code></sub></td>
    <td width="25%"><img src="website/public/styles/gradients-grainy-gradient.webp" alt="Grainy Gradient" /><br /><sub><b>Grainy</b> · <code>gradients/grainy-gradient</code></sub></td>
  </tr>
  <tr>
    <td><img src="website/public/styles/light-aurora-lights.webp" alt="Aurora Lights" /><br /><sub><b>Aurora</b> · <code>light/aurora-lights</code></sub></td>
    <td><img src="website/public/styles/liquid-lava-lamp.webp" alt="Lava Lamp" /><br /><sub><b>Lava lamp</b> · <code>liquid/lava-lamp</code></sub></td>
    <td><img src="website/public/styles/retro-synthwave.webp" alt="Synthwave" /><br /><sub><b>Synthwave</b> · <code>retro/synthwave</code></sub></td>
    <td><img src="website/public/styles/gradients-neon-gradient.webp" alt="Neon Gradient" /><br /><sub><b>Neon</b> · <code>gradients/neon-gradient</code></sub></td>
  </tr>
  <tr>
    <td><img src="website/public/styles/futuristic-liquid-chrome.webp" alt="Liquid Chrome" /><br /><sub><b>Liquid chrome</b> · <code>futuristic/liquid-chrome</code></sub></td>
    <td><img src="website/public/styles/futuristic-claymorphism.webp" alt="Claymorphism" /><br /><sub><b>Clay</b> · <code>futuristic/claymorphism</code></sub></td>
    <td><img src="website/public/styles/futuristic-3d-metaballs.webp" alt="3D Metaballs" /><br /><sub><b>Metaballs</b> · <code>futuristic/3d-metaballs</code></sub></td>
    <td><img src="website/public/styles/gradients-glass-gradient.webp" alt="Glass Gradient" /><br /><sub><b>Glass</b> · <code>gradients/glass-gradient</code></sub></td>
  </tr>
</table>

<p align="center"><sub>Every image above is a single frame rendered by the package itself. On a page, they move.</sub></p>

<br />

## What is this?

Granients is a library of **animated backgrounds for websites and apps**. Each style is a small WebGL program that draws a moving picture (a soft mesh gradient, an aurora, liquid chrome, film grain and 348 more) into whatever element you put it in. Your content sits on top.

You choose a style by name, give it your brand colours, and you are done. There is nothing to design, no video files to host, and no heavy runtime: the core is about 115 kB, and it pauses itself whenever nobody can see it.

This repository holds three things that work together:

| | What | Where |
|---|---|---|
| 📦 | **The `granients` package**: the library you install. A `<generative-gradient>` tag, a React `<Gradient>` component and a JavaScript API. | [`packages/granients`](packages/granients) |
| 🎨 | **Generative Studio**: the browser app where every style was designed, tuned and checked. The package is built from its engine. | [`src/`](src) · [docs](docs/STUDIO.md) |
| 🌐 | **The website**: the showcase, style catalogue, playground and docs, rendered with the package. | [`website/`](website) |

<br />

## Quick start

> [!NOTE]
> Version 0.1.0 is not on npm yet. Until it is, build the package from this repository: see [Run it locally](#run-it-locally). The code below is exactly what you will write once it is published.

**1. Install**

```bash
npm install granients
```

**2. Add a gradient.** Give it a height; anything inside sits on top.

<details open>
<summary><b>HTML</b>: works with any framework, or none</summary>

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/granients@0.1.0/dist/element.js"></script>

<generative-gradient preset="gradients/aurora-gradient" colors="#0b1026,#2b59ff,#19f5a0" style="height: 70vh">
  <h1>Your headline</h1>
</generative-gradient>
```

</details>

<details>
<summary><b>React and Next.js</b></summary>

```tsx
import { Gradient } from 'granients/react';

export function Hero() {
  return (
    <Gradient preset="gradients/mesh-gradient" colors={['#ff5f6d', '#ffc371', '#3ad1c9']} style={{ height: '70vh' }}>
      <h1>Your headline</h1>
    </Gradient>
  );
}
```

It is already a client component, so it works in the Next.js app router as it is.

</details>

<details>
<summary><b>Vue, Svelte, Angular and Astro</b></summary>

Import the element once, then use the tag in any template:

```js
import 'granients/element';
```

```html
<generative-gradient preset="liquid/lava-lamp" colors="#ff3d00,#ffb300" speed="0.6"></generative-gradient>
```

In Vue, tell the compiler it is a custom element: `compilerOptions.isCustomElement = (tag) => tag === 'generative-gradient'`.

</details>

<details>
<summary><b>Plain JavaScript</b></summary>

```js
import { createGradient } from 'granients';

const gradient = createGradient(document.querySelector('#hero'), { preset: 'gradients/fluid-gradient' });

gradient.update({ colors: ['#0f2027', '#2c5364', '#7de2d1'] });
const png = await gradient.snapshot({ width: 2400 }); // a still image, as a Blob
gradient.destroy();
```

</details>

**3. Make it yours.** Change the `preset` to any of the 352 style ids, pass your own `colors`, slow it down with `speed`, or add an effect such as film grain on top with `effects`.

<br />

## Options

Every option is optional. Use them as props in React, as properties in JavaScript, and as kebab-case attributes on the element.

| Option | What it does | Default |
|---|---|---|
| `preset` | Which style to draw, by id | `gradients/mesh-gradient` |
| `colors` | Your colours, as hex. Repeated or trimmed to fit the style | the style's own |
| `effects` | Effect styles drawn on top, in order, e.g. `textures/film-grain` | none |
| `speed` | `0.5` is half speed, `0` holds still | `1` |
| `paused` | Start paused | `false` |
| `seed` | Another random arrangement of the same style | the style's own |
| `time` | The first frame, in seconds; also the frame held when paused | a good moment |
| `duration` | Loop length, in seconds | `10` |
| `background` | Colour behind the style | the style's own |
| `transparent` | Let the page show through gaps | `false` |
| `quality` | Highest device-pixel ratio to render at | `1.5` |
| `fps` | Frame-rate cap | `60` |
| `interactive` | Let pointer-reactive styles follow the pointer | `true` |
| `reducedMotion` | `respect` shows a still frame when the system asks for less motion; `ignore` plays anyway | `respect` |
| `gpu` | `low-power` or `high-performance` | `low-power` |
| `params` | Advanced per-style settings, by name | none |

The full API, including snapshots and the catalogue, is in [`skill/granients/references/api.md`](packages/granients/skill/granients/references/api.md).

<br />

## The catalogue

352 styles in 16 categories. Every id is `category/style-name`.

| Category | Styles | Try |
|---|---:|---|
| Gradient Styles | 25 | `gradients/mesh-gradient`, `gradients/grainy-gradient` |
| Liquid & Organic | 20 | `liquid/lava-lamp` |
| Generative Art | 22 | `generative/generative-landscapes` |
| Particles & Motion | 20 | `particles/floating-particles` |
| Abstract Geometry | 20 | `geometry/isometric-geometry` |
| Texture & Surface | 25 | `textures/film-grain` |
| Optical & Experimental | 20 | `optical/moire-patterns` |
| 3D & Futuristic | 25 | `futuristic/liquid-chrome` |
| Light & Atmosphere | 20 | `light/aurora-lights` |
| Waves & Topographic | 20 | `waves/topographic-lines` |
| Retro & Vintage | 25 | `retro/synthwave` |
| Typography | 20 | `type/liquid-typography` |
| Distortion & Glitch | 20 | `glitch/rgb-split` |
| Nature-Inspired | 20 | `nature/aurora-borealis` |
| Shader Effects | 25 | `shaders/voronoi-shaders` |
| Art Directions | 25 | `directions/bauhaus` |

Browse them from the terminal:

```bash
npx granients list aurora                      # search by name
npx granients show gradients/grainy-gradient   # description and colours
npx granients snippet retro/synthwave --react  # code to paste
```

<br />

## Kind to laptops

A moving background should never make a fan spin up. Granients is built to stay out of the way:

- **It only draws when it can be seen.** Off screen or in a background tab, it stops completely.
- **60 fps at most**, and very large canvases render at a capped size.
- **It asks for the low-power GPU** by default.
- **Reduced motion is respected**: people who turn it on see a still frame.
- **No WebGL2? No problem**: older browsers get a CSS gradient in the style's colours.
- **Small to load**: no dependencies, about 115 kB gzipped for the core. Each category's code downloads the first time one of its styles is used, and Three.js (about 210 kB) only for 3D styles.

Each live gradient uses one WebGL context, and browsers allow about 16, so keep it to a few per page. For a grid of cards, use still images from `snapshot()`.

<br />

## Claude skill

The package ships with a skill that teaches Claude to choose a style, match your brand colours and write the code for your stack.

```bash
npx granients skill            # this project (.claude/skills)
npx granients skill --global   # every project (~/.claude/skills)
```

On claude.ai, upload `granients-skill.zip` in **Settings → Capabilities → Skills**.

<br />

## Browser support

| Chrome & Edge | Firefox | Safari | Mobile |
|:---:|:---:|:---:|:---:|
| 56+ | 51+ | 15+ | current |

That is every browser with WebGL2. Elsewhere, Granients shows a CSS gradient in the style's colours instead.

<br />

## How the repository fits together

```mermaid
flowchart LR
  studio["🎨 Generative Studio<br/><code>src/</code>"] -- "pnpm build:lib" --> pkg["📦 granients<br/><code>packages/granients</code>"]
  pkg -- "imported as a user would" --> site["🌐 Website<br/><code>website/</code>"]
  pkg -- "npm publish" --> npm[("npm")]
```

The studio holds the engine and the 377 styles. `pnpm build:lib` turns its 352 web-ready styles into the package, writes the style catalogue and packs the Claude skill. The website imports the built package exactly the way your project would, and every gradient image on it was rendered by the package's own `snapshot()`.

<br />

## Run it locally

You need [Node.js](https://nodejs.org) 22 or newer and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/gibssheree/granients.git
cd granients
pnpm install
pnpm --dir website install
```

| Command | What it does |
|---|---|
| `pnpm dev` | Generative Studio at http://127.0.0.1:5183 |
| `pnpm build:lib` | Builds the package into `packages/granients/dist` (run this before the website) |
| `pnpm site:dev` | The website at http://127.0.0.1:5191 |
| `pnpm site:build` | The website as static files in `website/dist` |
| `pnpm typecheck` | TypeScript across the studio and the package |
| `pnpm test` | Unit tests |
| `pnpm qa` | Renders and checks every style in headless Chrome |

To try the package in another project before it is on npm, run `pnpm build:lib`, then `npm pack` inside `packages/granients`, and install the `.tgz` file it creates.

<br />

## Contributing

Bug reports, new styles and fixes are all welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get set up, and please follow the [code of conduct](CODE_OF_CONDUCT.md). To report a security problem, see [SECURITY.md](SECURITY.md) rather than opening a public issue.

<br />

## License

[MIT](LICENSE). Use it in personal and commercial projects; keep the copyright notice with copies of the code.

<br />

<div align="center">
<sub>Made with WebGL2, a lot of shaders, and respect for your battery.</sub>
</div>
