# Generative Studio

A browser studio for making generative graphics and motion: pick from a library of real, working styles, stack them as layers, animate them, re-roll them by seed, and export images, video, GIFs, SVG and code.

Everything renders in your browser with WebGL2. Nothing is uploaded; projects and presets are kept on this device (IndexedDB).

## Run it

```bash
pnpm install
pnpm dev          # http://127.0.0.1:5183
```

```bash
pnpm typecheck    # TypeScript, whole project
pnpm test         # unit tests (colour, motion, audio analysis, exporters, store…)
pnpm build        # production build in dist/
pnpm qa           # renders and checks every style in headless Chrome (see below)
```

Requires a browser with WebGL2 (current Chrome, Edge, Firefox or Safari). Video export needs WebCodecs (Chrome, Edge, Safari 17+); GIF and PNG-frame export work everywhere.

## What it does

**Library.** All 377 named styles in 17 categories, each a real render (thumbnails are rendered, not pictures): 352 native, 10 variants and 15 approximations. Every card carries an honest badge: **Native** (its own renderer), **Variant** (another style's renderer with clearly different settings) or **Approx.** (looks like the named technique but simplifies it; the card says how). Search, starred styles, recently used, and your own presets under **Mine**.

| | Category | Styles | | Category | Styles |
|---|---|---|---|---|---|
| A | Gradient Styles | 25 | J | Waves & Topographic | 20 |
| B | Liquid & Organic | 20 | K | Retro & Vintage | 25 |
| C | Generative Art | 22 | L | Typography | 20 |
| D | Particle & Motion Effects | 20 | M | Distortion & Glitch | 20 |
| E | Abstract Geometry | 20 | N | Nature-Inspired | 20 |
| F | Texture & Surface Effects | 25 | O | Shader Effects (editable GLSL playground) | 25 |
| G | Optical & Experimental | 20 | P | Motion & Interaction (behaviours for any layer) | 25 |
| H | 3D & Futuristic | 25 | Q | Art Directions (whole compositions) | 25 |
| I | Light & Atmosphere | 20 | | | |

**Layers.** Any number of layers with 18 blend modes, opacity, visibility, locking and reordering. Effect layers (grain, halftone, glitch, bloom…) process everything beneath them. Each layer also has shared controls (move, scale, rotate, tilt, hue, warp, pointer push, click ripples).

**Controls.** Every setting comes from the style's own schema: sliders, colours, draggable points, text, options. Palettes have unlimited OKLCH stops, harmonies and a curated library. Randomise re-rolls everything or only colours, shapes, motion or textures, within tasteful ranges, and never touches anything you lock. A variations grid shows neighbouring seeds.

**Motion.** A timeline with play, scrub, loop length and frame rate. Any number, angle, colour or point can be keyframed (eight easings), and numbers can also be driven by motion sources: waves, random drift, the pointer, pointer speed, magnetism, scrolling, sound (microphone or a music file), clicks and dragging, each with spring smoothing. Stateless styles loop exactly; simulations are marked as not looping and get a crossfade in video exports.

**Export.**
- Images: PNG (exact transparency), JPEG, WebP, at any size; large images are rendered in tiles. SVG for vector styles.
- Animation: MP4 and WebM (tested encoders only; transparent WebM where supported), GIF (shared or per-frame palette, dithering) and a ZIP of PNG frames. Every frame is rendered at its exact time, so results do not depend on the computer's speed. A loaded music file can drive the motion and be included in the video.
- Code: CSS for linear, radial and conic gradients; for shader styles, a self-contained HTML page, a Three.js module and a standalone GLSL shader, each checked against the studio's own render by QA.

**Projects and presets.** Autosave, several projects, duplicate, and project files (`.studio.json`) to keep or share. Save a layer or a whole composition as a preset with its thumbnail.

## How it is built

Vite, React, TypeScript, Tailwind, Zustand and Three.js (sharing the studio's single WebGL2 context). Video muxing uses Mediabunny, GIF encoding gifenc; both load only when you export.

- `src/engine/`: the renderer contract and compositor (layers render to textures, are blended with premultiplied alpha, then a final adjustments pass), plus helpers for shaders, multi-pass effects, simulations, particles, vector drawing (Canvas and SVG from the same code), Three.js scenes, text, motion and offline audio analysis.
- `src/packs/<category>/`: one folder per category. `manifest.ts` holds the library cards and loads with the app; the renderer code in the other files downloads a category at a time, the first time it is needed (see `src/registry.ts`), so the app starts with about 250 kB instead of the whole library. Packs are discovered automatically. **`src/packs/README.md` is the guide to writing one.**
- `src/catalog/spec.ts`: the frozen list of 377 styles. A style appears in the library only once a pack provides it and it passes QA.
- `src/app/`, `src/ui/`, `src/state/`, `src/export/`: interface, controls, document store (undo, autosave), exporters.
- `src/qa/` and `scripts/qa.mjs`: automated QA.

## Granients: npm package and Claude skill

`packages/granients/` publishes the studio's styles as Granients (`granients` on npm), a library for websites: a `<generative-gradient>` tag, a React `<Gradient>` component and `createGradient()`. It draws with the same engine and renderer packs as the app (352 styles; the 25 motion behaviours stay in the studio). It also ships a Claude skill (`skill/granients/`) that `npx granients skill` installs.

```bash
pnpm build:lib   # catalogue + library + skill zip, into packages/granients/
```

- `scripts/meta.mjs` writes the style catalogue and the skill's style reference from the library. It also pins the CDN version in the docs, and fails if the docs name a style that does not exist.
- `examples/index.html` loads the built files the way a CDN does. Serve the package folder (for example `python3 -m http.server -d packages/granients`) and open `/examples/`. `examples/react.html` runs with `pnpm dev`.
- To publish: `cd packages/granients && npm publish` (after `npm login`).

## QA

`pnpm qa` opens `/qa.html` in headless Chrome and checks every style: it compiles and renders without errors; it is not blank (effects must visibly change the picture beneath); it animates when it says so and is still otherwise; it is repeatable; it loops exactly where it claims to; tiled renders match a single pass; vector styles export well-formed SVG; shader code exports draw the same picture on their own; random settings render cleanly; GPU resources are released; and no two styles look alike. It saves a contact sheet per category to `qa-out/` for review by eye, because no automated check can tell whether something looks good.

```bash
pnpm qa --pack retro,glitch        # some categories
pnpm qa --entry type/liquid-typography   # one style, with three large frames
QA_PARALLEL=1 pnpm qa              # one browser at a time (cooler, slower)
pnpm qa:safari                     # the same checks in Safari (look-alikes excepted), through safaridriver
pnpm qa:safari --smoke             # the app in Safari: a style from every category, then every export
```

Safari needs a one-time setup: run `sudo safaridriver --enable`, then in Safari turn on Settings → Advanced → "Show features for web developers" and Develop → "Allow Remote Automation". Safari opens its own window while the checks run.

## Approximations

These styles imitate their technique rather than run the full algorithm, and say so on their cards:

- **Ray Tracing** (3D & Futuristic): A classic distribution ray tracer: mirrors, glass and soft shadows are traced, but light bouncing off matte surfaces is replaced by a simple sky fill instead of being path traced.
- **Translucent 3D** (3D & Futuristic): Light follows one refracted path through each jelly and is absorbed along it; true subsurface scattering is imitated by a glow estimated from the thickness toward the light.
- **Pixel Sorting** (Distortion & Glitch): Each run is ranked from 32 evenly spaced samples rather than every pixel.
- **Datamoshing** (Distortion & Glitch): A made-up blocky motion field is applied over and over, like a duplicated P-frame, instead of the motion data of a real compressed video.
- **Digital Corruption** (Distortion & Glitch): No file is actually encoded and damaged; the typical results of corrupted JPEG data are drawn directly.
- **Lens Flares** (Light & Atmosphere): Ghosts, halo and starburst are drawn where a real lens puts them, not traced through lens elements.
- **Light Beams** (Light & Atmosphere): Each beam is a flat cone through drifting two-dimensional smoke, not light marched through a volume.
- **Liquid Art** (Liquid & Organic): Ribbons and cells are drawn from folded noise; no paint is simulated.
- **Melting Effects** (Liquid & Organic): Columns are stretched down by a drip pattern; nothing is simulated as a liquid.
- **Cloud Simulation** (Nature-Inspired): Cloud shapes come from drifting noise rather than simulated air; the light through them is raymarched.
- **Galaxy Simulation** (Nature-Inspired): Arms, dust and clusters come from a rotating spiral density pattern; no gravity is simulated.
- **Natural Erosion** (Nature-Inspired): Gullies are layered noise oriented down each slope, not simulated water and sediment.
- **Anamorphic Art** (Optical & Experimental): True cylinder-mirror angle mapping, but the mirror shows the corrected picture directly instead of a ray-traced reflection.
- **Lenticular Effects** (Optical & Experimental): The two views are the same picture shifted apart, and each rib is a simple squeeze and flip rather than traced refraction.
- **Crumpled Paper** (Texture & Surface Effects): Facets come from randomly tilted cells, not a simulated crushed sheet.

Ten more are **variants**: another style's renderer with clearly different settings, labelled with the style they come from.

## Known limits

- Simulations and particle systems restart at the loop point instead of looping exactly; video exports can crossfade the end into the start.
- Pointer, scroll, clicks and drags in exports follow a simulated path so exports are repeatable; recorded live input is not replayed.
- Text in the serif, monospace and condensed styles uses system fonts, which differ between computers (Inter, used everywhere else, is bundled).
- Some styles cannot be exported in tiles (blurs that read neighbouring pixels, 3D anti-aliasing at seams); they are limited to one render pass, up to 8192 px on the long side, and the export dialog says which layer is the cause.
- Without WebGL2 (or with `?webgl=off` in the address, to try it), only vector styles and the linear, radial and conic gradients are drawn, as live SVG and CSS; other layers are listed as not shown, and image, video and GIF export need WebGL2. SVG and CSS export still work.
- Tested in Chrome and Safari 27: the full QA passes in both. WebP export is not offered in Safari, which cannot encode it. Firefox has not been checked.
