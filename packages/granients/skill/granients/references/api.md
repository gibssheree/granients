# Granients API

Install with `npm i granients`, or load it from the CDN: `https://cdn.jsdelivr.net/npm/granients@1.0.0/dist/element.js`.

## Entry points

| Import | Gives |
|---|---|
| `granients` | `createGradient(target, options)`, `isSupported()`, `DEFAULT_PRESET` |
| `granients/element` | Registers `<generative-gradient>` (a side effect); exports `GenerativeGradientElement` |
| `granients/react` | `<Gradient>` (a client component; React 18 or later) |
| `granients/styles` | `styles`, `categories`, `findStyles(query)`, `getStyle(id)`: the catalogue as data |
| `granients/styles.json` | The same catalogue as JSON |

## Options

All options are optional. They are the same in all three forms: properties on `createGradient` and React, attributes on the element. Attribute names are kebab-case.

| Option | Type | Default | Notes |
|---|---|---|---|
| `preset` | string | `gradients/mesh-gradient` | Style id from the catalogue. An `effect` id given here is drawn over the default gradient. |
| `colors` | string[] | the style's own | Hex. Attribute: comma separated. The list is repeated or trimmed to the number of colours the style uses. |
| `effects` | string[] | none | Ids of `effect` styles drawn on top, in order. |
| `seed` | number | the studio's seed | Another random arrangement. |
| `speed` | number | 1 | Speeds the loop up or slows it down. 0 holds still. |
| `paused` | boolean | false | |
| `time` | number | a good moment | Seconds. The first frame, and the frame held when paused or when motion is reduced. |
| `duration` | number | 10 | Loop length in seconds. |
| `background` | string | the style's own, or `#0b0b0d` | Hex. |
| `transparent` | boolean | false | |
| `params` | object | none | Per-style settings by name. Attribute: JSON. Each name goes to the first layer of the style that has a setting by that name, so one object tunes every layer: for `gradients/grainy-gradient`, `{ "warp": 0.5, "amount": 0.2 }` sets the mesh's warp and the grain's amount. When two layers share a name (grainy-gradient's mesh and grain both have `softness`), only the first layer gets it. Effects in `effects` keep their own settings. Unknown names are ignored, and values are clamped to their range. |
| `quality` | number | 1.5 | Max device-pixel ratio. Canvases bigger than about 2.6 megapixels render smaller and scale up. |
| `fps` | number | 60 | Frame-rate cap. |
| `interactive` | boolean | true | Styles that react follow the pointer over the element. When the pointer is idle they move on their own. |
| `reducedMotion` | `'respect' \| 'ignore'` | `'respect'` | `respect` holds a still frame when the system asks for reduced motion. |
| `gpu` | `'low-power' \| 'high-performance'` | `'low-power'` | Which GPU to ask for. |
| `onError` | (message) => void | `console.warn` | The element fires a `gradient-error` event instead, with `event.detail.message`. |

## Controller (from `createGradient`, `element.controller`, or React `ref.current.controller`)

```ts
interface GradientController {
  readonly ready: Promise<void>;      // the style's code has loaded; rejects for an unknown id
  readonly supported: boolean;        // false without WebGL2 (a CSS gradient is shown instead)
  readonly playing: boolean;
  readonly time: number;              // seconds into the loop
  update(options): Promise<void>;     // change any options; resolves when redrawn
  play(): void;
  pause(): void;
  snapshot({ width?, height?, time?, type?, quality? }): Promise<Blob>;
  destroy(): void;                    // frees the WebGL context
}
```

- `createGradient(target, options)`: if `target` is a `<canvas>`, it draws into it. Otherwise it fills the element, with a canvas behind the element's children. The element is made `position: relative` (if it was static) and `isolation: isolate`, so the canvas stays inside it.
- The element's methods: `play()`, `pause()`, `snapshot()`, `ready`, `controller`. You can set `colors`, `effects`, `params` or `options` as properties (arrays and objects); they take precedence over the attributes.
- React ref (`GradientHandle`): `play()`, `pause()`, `snapshot()`, `controller`.
- `snapshot` renders at any size up to the GPU's limit, usually 8192 or 16384 px. Give one side to keep the on-screen shape. Simulation styles are run to the exact moment, so large snapshots of them take a little longer.

## Element styling

- `:host` is `display: block; position: relative; overflow: hidden; min-height: 150px`. Size it like a `<div>`.
- Children are shown on top and are laid out by the element itself, as in a `<div>` (so `display: grid; place-items: center` on the element centres them). The canvas sits in `::part(stage)`, behind them.

## Behaviour

- It draws only while on screen and while the tab is visible. Paused gradients draw nothing until something changes.
- Simple styles loop exactly at `duration`. Simulations (fluid, smoke, particles) keep evolving.
- Fonts used by typography styles fall back to the page's fonts when they are not loaded.
- The code for each category downloads the first time a style from it is used, from the same place as the main file (npm bundle or CDN).

## Browsers

These browsers have WebGL2: Chrome and Edge 56+, Firefox 51+, Safari 15+, and current mobile browsers. Elsewhere, `supported` is false and a CSS gradient in the style's colours is shown.
