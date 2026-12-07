# Granients

352 animated gradient and generative styles for the web, drawn live with WebGL2. Styles include mesh, aurora, grainy, liquid, glass, chrome, neon, particles, noise, retro, glitch and 3D.

You use one tag or one React component, and it works with any framework. It has no dependencies, and each category downloads only when you use one of its styles. A Claude skill is included.

**Website: [granients.art](https://granients.art)**. Browse all 352 styles live, try your own colours in the [playground](https://granients.art/playground), or design and export your own in [Granients Studio](https://granients.art/studio/).

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/granients@1.0.0/dist/element.js"></script>

<generative-gradient preset="gradients/aurora-gradient" colors="#0b1026,#2b59ff,#19f5a0" style="height: 70vh">
  <h1>Your headline</h1>
</generative-gradient>
```

## Install

```bash
npm install granients
```

### React and Next.js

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

### Vue, Svelte, Angular, Astro or plain HTML

```js
import 'granients/element';
```

```html
<generative-gradient preset="liquid/lava-lamp" colors="#ff3d00,#ffb300" speed="0.6"></generative-gradient>
```

In Vue, tell the compiler it is a custom element: `compilerOptions.isCustomElement = (tag) => tag === 'generative-gradient'`.

### JavaScript

```js
import { createGradient } from 'granients';

const gradient = createGradient(document.querySelector('#hero'), { preset: 'gradients/fluid-gradient' });
gradient.update({ colors: ['#0f2027', '#2c5364', '#7de2d1'] });
const png = await gradient.snapshot({ width: 2400 }); // a Blob
gradient.destroy();
```

## Find a style

```bash
npx granients list aurora          # search
npx granients list --category liquid --long
npx granients show gradients/grainy-gradient
npx granients snippet retro/synthwave --react --colors "#ff2a6d,#05d9e8"
```

You can also read the catalogue from code: `import { styles, findStyles } from 'granients/styles'`, or use `granients/styles.json`.

There are 16 categories: Gradient Styles, Liquid & Organic, Generative Art, Particles, Geometry, Textures, Optical, Futuristic & 3D, Light & Atmosphere, Waves & Lines, Retro, Typography, Glitch, Nature, Shaders and Art Directions.

## Options

| Option | Attribute | Default | |
|---|---|---|---|
| `preset` | `preset` | `gradients/mesh-gradient` | Style id |
| `colors` | `colors="#a,#b"` | the style's own | Hex colours |
| `effects` | `effects="textures/film-grain"` | none | Effect styles on top |
| `speed` | `speed` | 1 | 0 holds still |
| `paused` | `paused` | false | |
| `seed` | `seed` | the style's own | Another random layout |
| `time` | `time` | a good moment | Seconds; also the still frame |
| `duration` | `duration` | 10 | Loop length |
| `background` | `background` | the style's own | Hex |
| `transparent` | `transparent` | false | |
| `quality` | `quality` | 1.5 | Max pixel density |
| `fps` | `fps` | 60 | Frame-rate cap |
| `interactive` | `interactive="false"` | true | Pointer-reactive styles |
| `reducedMotion` | `reduced-motion` | `respect` | |
| `gpu` | `gpu` | `low-power` | |
| `params` | `params` (JSON) | none | Per-style settings by name, for every layer of the style. A name two layers share goes to the first. |

You can find the full API in [skill/granients/references/api.md](skill/granients/references/api.md).

## Kind to laptops

- It draws only while it is on screen and the tab is visible.
- The frame rate is capped at 60 fps, and big canvases render at a capped size.
- It asks for the low-power GPU.
- People who choose reduced motion in their system settings see a still frame.
- Browsers without WebGL2 get a CSS gradient in the style's colours.

Each live gradient uses one WebGL context, and browsers allow about 16, so keep it to a few per page. For grids of cards, use still images from `snapshot()`.

## Claude skill

The package includes a skill that teaches Claude to pick a style, match your brand colours and write the code for your stack. In Claude Code, the simplest way to get it is the plugin:

```
/plugin install granients --marketplace gibssheree/granients
```

Or copy it into a project:

```bash
npx granients skill            # this project (.claude/skills)
npx granients skill --global   # every project (~/.claude/skills)
```

For claude.ai, upload `granients-skill.zip` in Customize > Skills. That zip is attached to each release; you can also zip `skill/granients` yourself.

## License

[MIT](https://github.com/gibssheree/granients/blob/main/LICENSE). The source code, issues and Generative Studio, where every style was made, are on [GitHub](https://github.com/gibssheree/granients).
