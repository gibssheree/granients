# Writing a renderer pack

A pack is one folder, `src/packs/<category key>/`. Files are found by name, so adding a pack never edits a shared file.

- `manifest.ts` exports `entries` (what appears in the library). It loads with the app, so keep it to data: no renderer code, and imports only of types or small constants.
- Every other file exports `generators` (renderer code). The app downloads a folder's renderers the first time a layer, thumbnail or export needs one, so **a renderer id must start with its folder name** (`retro.synthwave` in `retro/`; a trailing "s" may be dropped, as in `texture.grain` in `textures/`). QA reports any renderer whose id does not match its folder.

Category keys and the exact item names are in `src/catalog/spec.ts`. An entry id is `<key>/<slug of the name>`, for example `liquid/ink-in-water`. An id that is not in the catalogue is reported by QA.

Working examples of every kind: `gradients/mesh.ts` and `gradients/classic.ts` (shaders), `textures/grain.ts` (effect), `light/bloom.ts` (multi-pass effect), `futuristic/raymarch.ts` (raymarched 3D), `geometry/torus.ts` (Three.js 3D), `liquid/fluid.ts` (simulation), `particles/flow.ts` (particles), `waves/topographic.ts` (vector).

## Entries

```ts
export const entries: Entry[] = [{
  id: 'liquid/lava-lamp',
  fidelity: 'native',            // 'native' | 'variant' | 'approximation'
  role: 'generator',             // 'effect' entries are added on top of what the user has
  animated: true,                // QA checks this is true to the pixels
  description: 'One or two plain sentences: what it looks like and what makes it special.',
  layers: [{ generator: 'liquid.metaballs', params: { … }, palette: ['#…', '#…'] }],
}];
```

Be honest about `fidelity`:
- **native**: this entry has its own renderer, or is the main entry of a renderer.
- **variant**: the same renderer as another entry, with settings that make it look clearly different. Set `variantOf` to that entry's name.
- **approximation**: looks like the named technique but is not the real algorithm. Set `note` to one sentence saying what is simplified.

An entry may stack several layers (a picture plus an effect, for example). Two entries must never look alike: QA flags pairs with the same brightness pattern and average colour.

## Parameters

Every control in the properties panel, every Randomise rule and every shader uniform comes from the parameter schema.

| type | value | shader uniform `u_<name>` | notes |
|---|---|---|---|
| `float` | number | `float` | `min`, `max`, optional `step`, `unit` |
| `int` | number | `int` | `min`, `max` |
| `angle` | degrees | `float` in radians | |
| `bool` | boolean | `bool` | |
| `select` | option value | `int` (option index) | `options: [{ value, label }]` |
| `color` | `#rrggbb` | `vec3` sRGB | |
| `point` | `[x, y]` 0..1 | `vec2` | draggable on the canvas |
| `points` | list of points | `vec2 u_x[12]`, `int u_xCount` | `linkPalette` keeps one per colour |

- `group` decides the panel section and the Randomise scope: `color`, `shape`, `distort`, `texture`, `light`, `motion`, `render`.
- `rand` is the **tasteful** range Randomise uses. Make it narrower than `min..max` so random results stay good. A `select`, `bool`, `angle` or `point` without `rand` is never randomised; a `color` never is.
- `when: (p) => boolean` hides a control that does not apply.
- `animatable: false` for anything that reallocates (counts, grid sizes).
- `label` and `hint` are for people who are not programmers: plain words, no jargon.
- These names are taken by the engine and cannot be parameter names: `resolution`, `tileOffset`, `targetSize`, `time`, `phase`, `duration`, `seed`, `unit`, `quality`, `pointer`, `ramp`, `colors`, `colorCount`, `backdrop`, `simSize`, `texel`, `stepIndex`, `dt`, `passSize`, nor the name of one of your own passes or simulation buffers.

A palette is declared with `palette: { mode, min, max, default, moods? }`. `ramp` is a continuous gradient read with `ramp(t)`; `discrete` is separate colours read from `u_colors[i]`. `moods` limits which curated palettes Randomise picks (`vivid`, `soft`, `dark`, `warm`, `cool`, `mono`); renderers that emit light on a dark ground should leave out `dark` and `mono`.

## Rules every renderer follows

1. **Coordinates:** `uv` is 0..1 from the **top-left**, y down. `fragCoord` is artwork pixels from the top-left.
2. **Resolution independence:** sizes in pixels must be multiplied by `u_unit` (GLSL) or `surface.unit` (vector): that is `min(width, height) / 1000`. A preview at 800 px and an export at 8000 px must look the same.
3. **Looping:** stateless renderers must loop exactly. Animate only through `u_phase` (time ÷ duration) with whole cycles: `sin(TAU * cyc(rate) * u_phase)`, where `cyc(rate)` turns cycles-per-second into a whole number of cycles per loop, or through `loopNoise(p, travel)` / `loopFbm(p, travel, octaves)`. Never use `u_time` directly for motion. A speed of 0 must give a still picture.
4. **Determinism:** the same seed, parameters and time give the same pixels. No `Math.random()`, no `Date`, no `performance.now()`. Use `u_seed` in GLSL and the provided `rng` in JavaScript.
5. **Colour:** return straight (un-premultiplied) colour; the engine premultiplies. Avoid burning out to white: compress the brightest channel instead of clamping (see `gradients/aurora.ts`).
6. **Aspect:** nothing may stretch. Use `aspect()` or `u_resolution.x / u_resolution.y`.

## Shaders — `defineShader`

Write `vec4 mainImage(vec2 uv, vec2 fragCoord)`. Available without declaring anything:

- Uniforms: `u_resolution`, `u_time`, `u_phase`, `u_duration`, `u_seed`, `u_unit`, `u_quality`, `u_pointer`, `u_colors[12]`, `u_colorCount`, plus one per parameter.
- `ramp(t)`, `aspect()`, `cyc(rate)`, `PI`, `TAU`.
- Colour: `toLinear`, `toSrgb`, `luma`, `vibrance(c, amount)`, `rot(angle)`.
- Noise: `hash11`, `hash21`, `hash22`, `hash31` (they floor their input: pass cell ids), `vnoise(vec2)` 0..1, `gnoise(vec3)` −1..1, `fbm(vec3, octaves)`, `loopNoise(vec2, travel)`, `loopFbm(vec2, travel, octaves)`.

GLSL ES 3.00 pitfalls: integer and float never mix (`2.0 * x`, `float(i)`); loop bounds must be constants (`for (int i = 0; i < 8; i++) { if (i >= u_count) break; … }`); `%` only on integers; no implicit `int` → `float`.

## Effects — `defineShader({ effect: true })`

An effect processes everything beneath it. Read the picture with `backdrop(uv)` (straight colour and alpha) and keep its alpha. If the effect reads `backdrop` anywhere other than its own `uv` (blur, displacement, offsets), set `caps: { tile: 'none' }`, because large exports are rendered in tiles and a tile cannot see its neighbours.

## Multi-pass shaders — `defineShader({ passes, common })`

For blurs, glows and anything that needs a picture processed more than once. Each pass is a full-screen shader defining `vec4 process(vec2 uv, vec2 fragCoord)`, rendered in order into its own half-float buffer at `scale` × the layer size. Later passes and the final `mainImage` read a pass with `P(u_<name>, uv)`; inside a pass, `passTexel()` is one of its texels in uv units. Pass output is stored as is (linear, unclamped, not premultiplied). GLSL in `common` is shared by every pass and `mainImage`. A pass can read only the passes before it. Effects whose passes read neighbouring pixels need `caps: { tile: 'none' }`. See `light/bloom.ts`.

## Raymarched 3D — `SDF` and `RAYMARCH` from `@/engine/glsl/raymarch`

Include them in a shader's `frag`: `${SDF}`, then your `float map(vec3 p)`, then `${RAYMARCH}`, then `mainImage`. You get:

- Shapes: `sdSphere sdBox sdRoundBox sdTorus sdCapsule sdCylinder sdOctahedron sdPlane sdEllipsoid sdCone sdLink`; operators `opUnion opSubtract opIntersect opSmoothUnion opSmoothSubtract opSmoothIntersect opRound opShell opRepeat opTwist`; rotations `rotX rotY rotZ`.
- `cameraRay(uv, ro, ta, zoom)` (aspect-correct, y up), `march(ro, rd, far)` (−1 on a miss), `calcNormal`, `softShadow(ro, rd, tmin, tmax, k)`, `calcAO(p, n)`, `fresnel(n, rd, f0)`, `studioEnv(dir)` (linear studio reflections), `thinFilm(nm, cosTheta)` (soap-film colour).
- Step counts follow the quality setting. Keep `map` cheap: it runs about 100 times per pixel, and thumbnails, QA and the live preview all render it. Work in linear colour and convert with `toSrgb` at the end; roll highlights off rather than clipping. See `futuristic/raymarch.ts`.

## Three.js 3D — `defineMesh` from `@/engine/mesh`

`import { THREE, defineMesh } from '@/engine/mesh'`. `setup(kit, f)` builds a scene and camera once and returns `{ scene, camera, update(f), dispose? }`; `update` poses everything per frame. List parameters that change geometry in `rebuild` (setup runs again when they or the seed change). Apply palette colours in `update`, or set `rebuildOnPalette: true` if they are baked into geometry. The scene renders into a linear high-range buffer and is then tone-mapped (`toneMapping: 'aces' | 'neutral' | 'none'`, `exposure`).

- `f.colors` and `f.ramp(t)` are `THREE.Color`s in linear space; `f.turn(cycles)` gives angles that loop exactly; `f.rng` and `f.noise` are seeded; `f.aspect` is width / height.
- `kit.environment()` is a shared studio environment for reflections (`scene.environment = kit.environment()`; never dispose it).
- **Never use `LineSegments`, `Line`, `Points` or `wireframe: true`.** WebGL draws them one screen pixel wide, so they look different at every export size and break tiled exports. Use `kit.gridWire({ cells, width, color, opacity })` (grid lines along the surface's uv, width in thousandths of the short side) on a second mesh sharing the geometry, or `kit.edgeTubes(geometry, radius)` (edges as thin tubes), or small spheres/instanced meshes instead of points.
- `MeshPhysicalMaterial` gives you clearcoat, transmission (glass), iridescence, sheen and roughness: use them.
- Shadow maps are on: set `castShadow` on a light and on meshes, `receiveShadow` on floors (soft PCF shadows).
- Everything reachable from `scene` is freed for you; free anything else in `dispose`. QA checks for leaks.
- Cameras get the artwork's aspect automatically, and tiled exports use the camera's view offset. See `geometry/torus.ts`.

## Simulations — `defineSim`

State lives in half-float textures; every step runs your passes in order. Each pass defines `vec4 simulate(vec2 uv)` and reads buffers with `S(u_<buffer>, uv)` (never `texture()` directly: `S` handles the y direction). Extra uniforms: `u_simSize`, `u_texel`, `u_stepIndex`, `u_dt`, and `u_time` is simulation time. `display` is an ordinary `mainImage` that turns the state into the picture.

- `grid` is cells along the short side. Make it a `select` parameter, not a quality level.
- `warmup` single iterations of your passes run after a reset (substeps are not applied), so the first frame is already developed.
- A simulation is `loop: 'none'`: it restarts at the loop point. Do not claim otherwise.
- Keep a step cheap. Open `/qa.html?pack=<key>` in a browser window to see how long each entry takes (headless `pnpm qa` runs on virtual time and cannot measure speed).
- `liquid/fluid.ts` exports `FLUID_COMMON`, a full incompressible-fluid solver's shared code, for reuse.

## Particles — `defineParticles`

`init(ctx, i)` sets particle `i`; `update(ctx)` advances all of them one step (1/60 s); optional `lines(ctx)` adds links with `ctx.line(...)`; `look(p)` picks trail, blend, sprite and background.

- The world is x: 0..`ctx.aspect`, y: 0..1. Sizes are fractions of the artwork height.
- Arrays: `x y vx vy age life size tone alpha` and four spare channels `a b c d`. `tone` is the position along the palette.
- `ctx.rng`, `ctx.noise` (JavaScript noise incl. `curl`), `ctx.time`, `ctx.dt`, `ctx.pointer`, `ctx.state` (per-instance scratch), `ctx.respawn(i)`.
- `trail`: 0 draws only current positions; 0.9 short tails; 0.99 long; 1 never fades.
- Helpers: `wrap`, `bounce`, `FlowGrid` (sample a coarse field instead of computing noise per particle).
- Budget: `update` runs for every step, including hundreds in a row when catching up. Keep it under about 2 ms: no per-particle noise for more than a few thousand particles, no O(n²) loops beyond a few hundred.

## Vector — `defineVector`

`draw(surface, frame)` draws with `surface.path/rect/circle/line/poly/curve/group/background`. The same function renders the preview and the SVG export, so use only the `Surface` methods. `frame` adds `rng`, `noise`, `colors`, `ramp(t)` and `turn(cycles)` (an angle that loops exactly). Animate through `frame.phase`, `frame.turn()` and `frame.noise.loop2(x, y, frame.phase, travel)`.

Text: `surface.text(text, x, y, { size, font, weight, align, baseline, letterSpacing, fill, stroke, width, opacity })` draws one line and exports as SVG `<text>`; `surface.measure(text, style)` gives its width. `font` is `'sans'` (Inter, any weight 100–900: use it when exact results matter), `'serif'`, `'mono'` or `'condensed'` (these three are system fonts and differ between computers). Sizes are artwork pixels: multiply by `surface.unit`.

Clipping: `surface.group({ clip }, draw)` clips to a rectangle `[x, y, w, h]` or to any shape given as SVG path data (`'M… Z'`), in both the preview and the SVG export.

Voronoi and Delaunay: `import { Delaunay } from 'd3-delaunay'` is installed.

Tiled exports: Chrome's canvas may smooth edges differently in a tile that contains only rectangles. Starting with a background drawn as a path (not `surface.background`) and drawing circles as arc paths keeps tiles identical. QA's tile check will tell you.

Budget: a draw should take under about 10 ms and stay under a few thousand paths. Set `animated: false` if the picture never moves; it is then drawn once.

## Text and typography — `@/engine/text`

- A `text` parameter (`{ type: 'text', default, maxLength?, multiline?, rand? }`) gives people a field to type their own words. `rand` lists words Randomise may pick. Text is not keyframed.
- Describe what to draw with a `TextSpec`: `{ text, font, weight, italic, size, letterSpacing, lineHeight, align, x, y, fitWidth }`. `size` is the font size as a fraction of the artwork height; `x`, `y` place the block (0..1 from the top-left); `fitWidth` shrinks long text to that fraction of the width. Use `font: 'sans'` (Inter, any weight 100–900).
- **Shaders:** `defineShader({ texts: { word: (p) => spec } })` gives a sampler `u_word`; read coverage with `textAt(u_word, uv)` (0..1). The texture spans the whole artwork, so it tiles. Passes can read it too (blur it for bevels, glows and chrome). See `type/displaced.ts`.
- **Three.js:** `kit.textShapes(spec, f.aspect, width)` returns `THREE.Shape`s with real holes, traced from the font; use `ExtrudeGeometry` for solid 3D lettering. See `type/extruded.ts`.
- **Particles:** `textPoints(spec, ctx.aspect, count, ctx.rng)` gives points spread over the inside of the letters (world coordinates), for particles that form words.
- **Vector:** `surface.text(...)` draws real text (SVG `<text>`); `textOutlines(spec, aspect)` gives the letters' outlines as closed loops (holes marked), for outline, morphing or SVG-path lettering.

## Art directions — `role: 'direction'`

An art direction (category Q) builds a whole composition in one click: it replaces the person's layers (locked layers are kept on top; one undo step), sets the canvas background and adjustments from `look`, and selects the first layer. `layers` are listed bottom first, and the first one should be the main picture.

```ts
{
  id: 'directions/op-art', fidelity: 'native', role: 'direction', animated: true,
  description: 'Black-and-white patterns that seem to move, printed on warm paper.',
  look: { background: '#f2efe8', adjust: { contrast: 0.08 } },
  layers: [
    { generator: 'optical.opart', palette: ['#111111', '#f2efe8'] },
    { generator: 'texture.paper', blend: 'multiply', opacity: 0.55 },
    { generator: 'texture.grain' },
  ],
}
```

A recipe layer can set `locks` (parameter names, `'@palette'`, `'@seed'`) so Randomise keeps what defines the style, such as the direction's palette, and re-rolls the rest.

Compose existing renderers wherever they fit (`grep -rn "id: '" src/packs` lists them); write a new renderer only for what nothing else draws, such as a layout with a typographic grid. A direction should read as that style at a glance, stay good under Randomise with every layer re-rolled, and must not look like a single existing entry.

## Motion

Every layer can already be keyframed and modulated by the person using the app, and behaviours add pointer, scroll, sound, click and drag reactions. Renderers do not need to do anything for this. A renderer that wants its own interaction can read `frame.signals` (pointer, pointer velocity, scroll, audio levels, last click, drag) and, in shaders, `u_pointer` and `u_pointerVel`. Exports and QA use a simulated performance, so results stay repeatable.

## Checking your work

```bash
pnpm typecheck                         # whole project
pnpm qa --pack liquid                  # your pack: prints failures, saves qa-out/liquid.jpg (contact sheet)
pnpm qa --entry liquid/lava-lamp       # one entry: saves three large frames to qa-out/liquid-lava-lamp.jpg
```

QA proves an entry renders, is not blank, moves only if `animated`, is repeatable, loops (stateless), tiles (`tile: 'free'`), exports SVG (vector), survives random parameters and leaks nothing. It cannot tell whether it looks good. **Open the contact sheet and the large frames and look.** An entry is finished when it passes QA, looks intentional and attractive at its defaults, still looks good after Randomise, and looks different from every other entry.
