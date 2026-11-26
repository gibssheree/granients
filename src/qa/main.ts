/**
 * Automated QA for every library entry. Open /qa.html, or run `pnpm qa` for a headless run.
 *
 *   /qa.html                     every built entry
 *   /qa.html?pack=liquid,waves   only those categories
 *   /qa.html?entry=liquid/metaballs   one entry, with three large frames to look at
 *
 * It proves that each entry compiles, draws something, animates when it says it does, is
 * repeatable, loops, tiles and survives random parameters, and that the compositor's blend
 * modes and transparency behave. It cannot judge whether a result looks good: the contact
 * sheet at the bottom is for reviewing that by eye.
 *
 * Results are also left on `window.__qa` and in `<script id="qa-json">` for scripted runs.
 */
import { previewBaseLayers, previewLayers, previewScene } from '@/app/thumbnails';
import { hasLayerTransform, motionLoops, simulatedInputs } from '@/engine/motion';
import { shaderCode } from '@/export/shaderCode';
import { CATALOG, CATEGORIES } from '@/catalog/spec';
import '@fontsource-variable/inter';
import { Engine, type Scene } from '@/engine/engine';
import { meshMemory } from '@/engine/mesh';
import { resolveParams } from '@/engine/params';
import { randomizeLayer } from '@/engine/randomize';
import { BLEND_MODES, type Entry, type Frame, type Layer } from '@/engine/types';
import { COVERAGE, LIBRARY, getEntry, getGenerator, loadAllRenderers, registryProblems } from '@/registry';

const W = 256;
const H = 160;
const BIG_W = 640;
const BIG_H = 400;
const DURATION = 10;
const TIMES = [0, 3.3, 6.6];

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}
interface EntryResult {
  id: string;
  name: string;
  fidelity: string;
  ok: boolean;
  checks: Check[];
  frame: Uint8Array;
  /** For effects: how much they change the picture beneath (mean, 0..255). */
  effectChange: number | null;
  /** For effects: where and how strongly they change the picture, as an image (stretched to full range). */
  changeMap: Uint8Array | null;
  ms: number;
}

/* --------------------------------------------------- standalone shader code */

let codeGl: WebGL2RenderingContext | null = null;

/** Compile an exported fragment shader in its own WebGL2 context and draw it, as the exported HTML page does. Returns RGBA rows top first, or an error. */
function standaloneRender(glsl: string, time: number): Uint8Array | string {
  if (!codeGl) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    codeGl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!codeGl) return 'no second WebGL2 context for the code check';
    codeGl.bindVertexArray(codeGl.createVertexArray());
  }
  const gl = codeGl;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }');
  const fs = compile(gl.FRAGMENT_SHADER, glsl);
  const program = gl.createProgram()!;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  try {
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) return `exported GLSL does not compile: ${(gl.getShaderInfoLog(fs) ?? '').split('\n')[0]}`;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return `exported GLSL does not link: ${gl.getProgramInfoLog(program)}`;
    const sig = simulatedInputs(DURATION).at(time);
    gl.useProgram(program);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(gl.getUniformLocation(program, 'u_resolution'), W, H);
    gl.uniform1f(gl.getUniformLocation(program, 'u_time'), time);
    gl.uniform2f(gl.getUniformLocation(program, 'u_pointer'), sig.pointer[0], sig.pointer[1]);
    gl.uniform2f(gl.getUniformLocation(program, 'u_pointerVel'), sig.pointerVelocity[0], sig.pointerVelocity[1]);
    // Over black, as the studio composites it: premultiplied colour plus black beneath.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    const raw = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    const out = new Uint8Array(raw.length);
    const row = W * 4;
    for (let y = 0; y < H; y++) out.set(raw.subarray((H - 1 - y) * row, (H - y) * row), y * row);
    return out;
  } finally {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
  }
}

/* ------------------------------------------------------------------ metrics */

function diff(a: Uint8Array, b: Uint8Array): { mean: number; max: number } {
  let sum = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    if (d > max) max = d;
  }
  return { mean: sum / a.length, max };
}

function stats(px: Uint8Array): { distinct: number; spread: number } {
  const seen = new Set<number>();
  let sum = 0;
  let sumSq = 0;
  const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    seen.add(((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3));
    const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    sum += l;
    sumSq += l * l;
  }
  const mean = sum / n;
  return { distinct: seen.size, spread: Math.sqrt(Math.max(0, sumSq / n - mean * mean)) };
}

const SIG_W = 24;
const SIG_H = 15;

/** A 24 × 15 brightness map plus average colour, for spotting entries that look the same. */
function signature(px: Uint8Array): { lum: number[]; avg: [number, number, number] } {
  const cells = new Float64Array(SIG_W * SIG_H);
  const counts = new Float64Array(SIG_W * SIG_H);
  const avg: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const k = Math.floor((y * SIG_H) / H) * SIG_W + Math.floor((x * SIG_W) / W);
      cells[k] += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      counts[k]++;
      avg[0] += px[i];
      avg[1] += px[i + 1];
      avg[2] += px[i + 2];
    }
  }
  const n = W * H;
  return { lum: [...cells].map((c, k) => Math.round(c / counts[k])), avg: [avg[0] / n, avg[1] / n, avg[2] / n] };
}

/**
 * Whether two signatures look alike: the same layout of light and dark (correlation of the brightness
 * maps) and nearly the same average colour. Pictures with no visible structure at all are compared by colour alone.
 * Shared with the command-line runner, which applies the same rule across categories.
 */
export function looksAlike(a: { lum: number[]; avg: number[] }, b: { lum: number[]; avg: number[] }): boolean {
  const colour = Math.hypot(a.avg[0] - b.avg[0], a.avg[1] - b.avg[1], a.avg[2] - b.avg[2]);
  if (colour >= 14) return false;
  const n = a.lum.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a.lum[i];
    mb += b.lum[i];
  }
  ma /= n;
  mb /= n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (a.lum[i] - ma) * (b.lum[i] - mb);
    va += (a.lum[i] - ma) ** 2;
    vb += (b.lum[i] - mb) ** 2;
  }
  const flatA = Math.sqrt(va / n) < 0.75;
  const flatB = Math.sqrt(vb / n) < 0.75;
  if (flatA || flatB) return flatA && flatB && colour < 8;
  return cov / Math.sqrt(va * vb) > 0.93;
}

/* ------------------------------------------------------------- entry checks */

function checkEntry(engine: Engine, entry: Entry, name: string): EntryResult {
  const started = performance.now();
  const checks: Check[] = [];
  const add = (label: string, ok: boolean, detail: string) => checks.push({ name: label, ok, detail });
  // Effects and behaviours are tested over a still picture, so any motion measured is their own.
  // Behaviours: an off-centre radial gradient changes under any move, scale or turn.
  const base = entry.role === 'behaviour' ? 'gradients/sunset-gradient' : 'gradients/linear-gradient';
  const layers = previewLayers(entry, 'tmp:qa', base);
  let effectChange: number | null = null;
  let changeMap: Uint8Array | null = null;
  const ids = layers.map((l) => l.id);
  const meshBefore = meshMemory(engine.ctx.gl);
  const scene = previewScene(layers, entry.look);
  scene.timeline.duration = DURATION;
  const gens = layers.map((l) => getGenerator(l.generatorId)!);
  const stateful = gens.some((g) => g.caps.stateful);
  const render = (s: Scene, time: number) => engine.readPixels(s, { width: W, height: H, time });
  const errorsFor = () => ids.map((id) => engine.errors.get(id)).filter(Boolean) as string[];

  // 1. Compiles and renders without GL errors.
  const f0 = render(scene, TIMES[0]);
  const f1 = render(scene, TIMES[1]);
  const f2 = render(scene, TIMES[2]);
  const errs = errorsFor();
  const glError = engine.ctx.error();
  add('renders', errs.length === 0 && !glError, errs.length ? errs[0].split('\n').slice(0, 4).join(' | ') : (glError ?? 'no errors'));

  // 2. Not blank. Effects and behaviours are judged by how much they change the picture.
  if (entry.role === 'effect' || entry.role === 'behaviour') {
    const without = previewScene(previewBaseLayers(entry, 'tmp:qa', base));
    const beneath = render(without, TIMES[1]);
    const d = diff(beneath, f1);
    effectChange = d.mean;
    changeMap = new Uint8Array(f1.length);
    const k = 255 / Math.max(1, d.max);
    for (let i = 0; i < f1.length; i += 4) {
      for (let c = 0; c < 3; c++) changeMap[i + c] = Math.min(255, Math.abs(f1[i + c] - beneath[i + c]) * k);
      changeMap[i + 3] = 255;
    }
    add('changes the picture', d.mean > 0.3, `mean change ${d.mean.toFixed(2)} / 255`);
  } else {
    const s = stats(f1);
    add('not blank', s.distinct >= 8 && s.spread > 2, `${s.distinct} colours, brightness spread ${s.spread.toFixed(1)}`);
  }

  // 3. Moves if it claims to, and only then.
  const m1 = diff(f0, f1);
  const m2 = diff(f1, f2);
  if (entry.animated) add('animates', m1.mean > 0.15 && m2.mean > 0.15, `frame change ${m1.mean.toFixed(2)}, ${m2.mean.toFixed(2)}`);
  else add('stays still', m1.max === 0 && m2.max === 0, `largest change ${Math.max(m1.max, m2.max)}`);

  // 4. Same input, same pixels. Simulations are thrown away and run again from the start.
  if (stateful) {
    engine.release(ids);
    const again = diff(f1, render(scene, TIMES[1]));
    add('repeatable', again.max <= 1, `fresh run from the same seed: largest difference ${again.max}`);
  } else {
    const again = diff(f1, render(scene, TIMES[1]));
    add('repeatable', again.max === 0, `largest difference ${again.max}`);
  }

  // 5. Loops exactly, where the renderers and every motion claim to. QA renders with the simulated
  // inputs, as exports do, so input-driven motion must loop too.
  if (gens.every((g) => g.caps.loop === 'exact') && layers.every((l) => motionLoops(l, DURATION, { simulated: true }))) {
    const d = diff(f0, render(scene, DURATION));
    add('loops', d.max <= 2, `start vs end: largest difference ${d.max}, mean ${d.mean.toFixed(3)}`);
  }

  // 6. A 2×2 tiled render matches a single pass (needed for large exports). Moved layers are never tiled.
  if (gens.every((g) => g.caps.tile === 'free') && !layers.some(hasLayerTransform)) {
    const whole = render(scene, TIMES[1]);
    const tiled = new Uint8Array(W * H * 4);
    const tw = W / 2;
    const th = H / 2;
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        const t = engine.readPixels(scene, { width: W, height: H, time: TIMES[1], tile: { x: tx * tw, y: ty * th, w: tw, h: th } });
        for (let row = 0; row < th; row++) tiled.set(t.subarray(row * tw * 4, (row + 1) * tw * 4), ((ty * th + row) * W + tx * tw) * 4);
      }
    }
    const d = diff(whole, tiled);
    if (gens.some((g) => g.kind === 'vector' || g.kind === 'mesh')) {
      // The browser's 2D rasteriser, and multisampling on 3D edges, may anti-alias a stray pixel differently.
      // What matters for export is that nothing breaks along the tile seams.
      let stray = 0;
      let seam = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const px = Math.max(Math.abs(whole[i] - tiled[i]), Math.abs(whole[i + 1] - tiled[i + 1]), Math.abs(whole[i + 2] - tiled[i + 2]));
          if (px <= 2) continue;
          if (Math.abs(x - (tw - 0.5)) < 2 || Math.abs(y - (th - 0.5)) < 2) seam++;
          else stray++;
        }
      }
      add('tiles', seam === 0 && stray <= Math.ceil(W * H * 0.0005), `tiled vs single pass: ${seam} pixels differ along the seams, ${stray} stray anti-aliasing pixels elsewhere`);
    } else {
      add('tiles', d.max <= 1, `tiled vs single pass: largest difference ${d.max}`);
    }
  }

  // 7. Vector renderers must also produce well-formed SVG.
  if (gens.every((g) => g.svg)) {
    let detail = '';
    let ok = true;
    for (const [i, layer] of layers.entries()) {
      const gen = gens[i];
      const frame: Frame = {
        time: TIMES[1],
        phase: TIMES[1] / DURATION,
        duration: DURATION,
        width: W,
        height: H,
        tile: { x: 0, y: 0, w: W, h: H },
        params: resolveParams(layer, gen),
        palette: layer.palette,
        seed: layer.seed,
        pointer: [0.5, 0.5],
        quality: 1,
        backdrop: null,
      };
      try {
        const markup = gen.svg!(frame);
        const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${markup}</svg>`, 'image/svg+xml');
        const shapes = doc.querySelectorAll('path, rect, circle').length;
        if (doc.querySelector('parsererror')) {
          ok = false;
          detail = 'SVG markup is not well-formed';
        } else if (shapes === 0) {
          ok = false;
          detail = 'SVG has no shapes';
        } else detail = `${shapes} shapes, ${(markup.length / 1024).toFixed(0)} KB`;
      } catch (e) {
        ok = false;
        detail = e instanceof Error ? e.message : String(e);
      }
    }
    add('exports SVG', ok, detail);
  }

  // 8. Exported shader code draws the same picture on its own, outside the studio.
  if (layers.length === 1 && entry.role !== 'effect' && entry.role !== 'behaviour') {
    const code = shaderCode(layers[0], gens[0], { name: 'qa', timeline: { duration: DURATION }, canvas: { background: '#000000', transparent: false } });
    if (code.ok) {
      const own = standaloneRender(code.code.glsl, TIMES[1]);
      if (typeof own === 'string') add('exports code', false, own);
      else {
        const neutral = { ...scene, canvas: { background: '#000000', transparent: false }, adjust: { temperature: 0, saturation: 0, brightness: 0, contrast: 0 } };
        const d = diff(own, engine.readPixels(neutral, { width: W, height: H, time: TIMES[1], quality: 1 }));
        add('exports code', d.mean <= 1.5, `standalone shader vs studio: mean difference ${d.mean.toFixed(2)}, largest ${d.max}`);
      }
    }
  }

  // 8. Randomise: rolls must all render and not come out blank. (Fewer, earlier rolls for simulations: each restarts the run.)
  let fuzzOk = true;
  const rolls = stateful ? 2 : 5;
  let fuzzDetail = `${rolls} random rolls rendered`;
  for (let k = 0; k < rolls && fuzzOk; k++) {
    const rolled: Layer[] = layers.map((l, i) => randomizeLayer(l, getGenerator(l.generatorId)!, 'all', 1000 + k * 97 + i));
    const px = render({ ...scene, layers: rolled }, stateful ? 1.5 : 2.1);
    const e = errorsFor();
    const s = stats(px);
    if (e.length || engine.ctx.error()) {
      fuzzOk = false;
      fuzzDetail = `roll ${k + 1} failed: ${e[0] ?? 'GL error'}`;
    } else if (s.distinct < 4 || s.spread < 0.8) {
      fuzzOk = false;
      fuzzDetail = `roll ${k + 1} came out blank (${s.distinct} colours, spread ${s.spread.toFixed(1)})`;
    }
  }
  add('randomise', fuzzOk, fuzzDetail);

  // 9. Nothing left behind on the GPU.
  engine.release(ids);
  engine.freeTargets();
  engine.ctx.clearRampCache();
  const { textures, framebuffers } = engine.ctx.counters;
  const mesh = meshMemory(engine.ctx.gl);
  const meshLeft = mesh.geometries - meshBefore.geometries + (mesh.textures - meshBefore.textures);
  add(
    'no leaks',
    textures === 0 && framebuffers === 0 && meshLeft <= 0,
    `${textures} textures, ${framebuffers} framebuffers left${mesh.geometries || mesh.textures ? `; 3D: ${mesh.geometries} geometries, ${mesh.textures} textures` : ''}`,
  );

  return { id: entry.id, name, fidelity: entry.fidelity, ok: checks.every((c) => c.ok), checks, frame: f1, effectChange, changeMap, ms: performance.now() - started };
}

/** Three larger frames of one entry, for looking at detail and motion. */
function bigFrames(engine: Engine, entry: Entry): Uint8Array[] {
  const layers = previewLayers(entry, 'tmp:qa-big');
  const scene = previewScene(layers, entry.look);
  scene.timeline.duration = DURATION;
  const frames = TIMES.map((time) => engine.readPixels(scene, { width: BIG_W, height: BIG_H, time, quality: 2 }));
  engine.release(layers.map((l) => l.id));
  engine.freeTargets();
  engine.ctx.clearRampCache();
  return frames;
}

/* --------------------------------------------------------- compositor checks */

function checkCompositor(engine: Engine): Check[] {
  const checks: Check[] = [];
  const base = getEntry('gradients/linear-gradient');
  const top = getEntry('gradients/mesh-gradient');
  if (!base || !top) return [{ name: 'compositor', ok: false, detail: 'needs the linear and mesh gradient entries' }];
  const under = previewLayers(base, 'tmp:qa-under');
  const over = previewLayers(top, 'tmp:qa-over');
  const scene = (layers: Layer[], transparent = false): Scene => ({ ...previewScene(layers), canvas: { background: '#101014', transparent } });
  const opts = { width: W, height: H, time: 1 };

  // Every blend mode renders, and all but Normal change the result.
  const normal = engine.readPixels(scene([...under, ...over]), opts);
  const same: string[] = [];
  const failed: string[] = [];
  for (const mode of BLEND_MODES) {
    const px = engine.readPixels(scene([...under, ...over.map((l) => ({ ...l, blend: mode.value }))]), opts);
    if (engine.ctx.error()) failed.push(mode.label);
    else if (mode.value !== 'normal' && diff(normal, px).mean < 0.5) same.push(mode.label);
  }
  checks.push({
    name: `${BLEND_MODES.length} blend modes`,
    ok: failed.length === 0 && same.length === 0,
    detail: failed.length ? `failed: ${failed.join(', ')}` : same.length ? `no visible effect: ${same.join(', ')}` : 'all render and all differ from Normal',
  });

  // Opacity 0 shows only what is beneath; 0.5 sits between.
  const onlyUnder = engine.readPixels(scene(under), opts);
  const hidden = engine.readPixels(scene([...under, ...over.map((l) => ({ ...l, opacity: 0.0001 }))]), opts);
  const half = engine.readPixels(scene([...under, ...over.map((l) => ({ ...l, opacity: 0.5 }))]), opts);
  const dHidden = diff(onlyUnder, hidden);
  const dHalfA = diff(onlyUnder, half).mean;
  const dHalfB = diff(normal, half).mean;
  checks.push({ name: 'opacity', ok: dHidden.max <= 1 && dHalfA > 1 && dHalfB > 1, detail: `near-zero opacity differs by ${dHidden.max}; half sits ${dHalfA.toFixed(1)} and ${dHalfB.toFixed(1)} from each end` });

  // Transparent canvas: nothing drawn means alpha 0; a half-opacity layer keeps its true colour.
  const empty = engine.readPixels(scene([], true), { ...opts, straightAlpha: true });
  let maxAlpha = 0;
  for (let i = 3; i < empty.length; i += 4) maxAlpha = Math.max(maxAlpha, empty[i]);
  const solid = engine.readPixels(scene(over, true), { ...opts, straightAlpha: true });
  const faded = engine.readPixels(scene(over.map((l) => ({ ...l, opacity: 0.5 })), true), { ...opts, straightAlpha: true });
  let colourDrift = 0;
  let alphaMin = 255;
  let alphaMax = 0;
  for (let i = 0; i < solid.length; i += 4) {
    colourDrift = Math.max(colourDrift, Math.abs(solid[i] - faded[i]), Math.abs(solid[i + 1] - faded[i + 1]), Math.abs(solid[i + 2] - faded[i + 2]));
    alphaMin = Math.min(alphaMin, faded[i + 3]);
    alphaMax = Math.max(alphaMax, faded[i + 3]);
  }
  checks.push({
    name: 'transparency',
    ok: maxAlpha === 0 && alphaMin >= 126 && alphaMax <= 129 && colourDrift <= 4,
    detail: `empty canvas alpha ${maxAlpha}; half-opacity alpha ${alphaMin}–${alphaMax}; colour drift ${colourDrift}`,
  });

  engine.release([...under, ...over].map((l) => l.id));
  engine.freeTargets();
  engine.ctx.clearRampCache();
  return checks;
}

/* -------------------------------------------------------------------- report */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.style.cssText = style;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** One image holding every cell, so a headless run can save the contact sheet as a file. */
function composeSheet(cells: { pixels: Uint8Array; w: number; h: number; label: string; ok: boolean }[], columns: number): string {
  if (cells.length === 0) return '';
  const { w, h } = cells[0];
  const label = 22;
  const gap = 8;
  const rows = Math.ceil(cells.length / columns);
  const sheet = document.createElement('canvas');
  sheet.width = columns * (w + gap) + gap;
  sheet.height = rows * (h + label + gap) + gap;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#0b0b0d';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const tile = document.createElement('canvas');
  tile.width = w;
  tile.height = h;
  const tctx = tile.getContext('2d')!;
  cells.forEach((cell, i) => {
    const x = gap + (i % columns) * (w + gap);
    const y = gap + Math.floor(i / columns) * (h + label + gap);
    tctx.putImageData(new ImageData(new Uint8ClampedArray(cell.pixels), w, h), 0, 0);
    ctx.drawImage(tile, x, y);
    ctx.fillStyle = cell.ok ? '#c9c9d1' : '#ff8a8a';
    ctx.fillText(`${cell.ok ? '' : '✗ '}${cell.label}`.slice(0, Math.floor(w / 6.4)), x + 2, y + h + label / 2 + 1);
  });
  return sheet.toDataURL('image/jpeg', 0.9);
}

async function run() {
  const root = document.getElementById('qa')!;
  document.body.style.cssText = 'margin:0;background:#0b0b0d;color:#e9e9ee;font:12px/1.5 ui-sans-serif,system-ui,sans-serif;';
  root.style.cssText = 'max-width:1180px;margin:0 auto;padding:24px;';
  const status = el('div', 'color:#8b8b96;padding:8px 0;', 'Running…');
  root.append(el('h1', 'font-size:18px;margin:0 0 4px;', 'Generative Studio — QA'), status);

  const query = new URLSearchParams(location.search);
  const packs = query.get('pack')?.split(',').filter(Boolean) ?? null;
  const single = query.get('entry');
  /** Shards of a full run skip the library-wide checks; the runner does them once. */
  const shard = query.has('shard');
  const items = LIBRARY.filter((i) => (single ? i.id === single : !packs || packs.includes(i.category)));
  const filtered = !!(packs || single);

  const publish = (payload: unknown, sheet = '') => {
    (window as unknown as { __qa: unknown }).__qa = payload;
    const json = document.createElement('script');
    json.type = 'application/json';
    json.id = 'qa-json';
    json.textContent = JSON.stringify(payload).replace(/</g, '\\u003c');
    document.body.append(json);
    if (sheet) {
      const img = document.createElement('img');
      img.id = 'qa-sheet';
      img.src = sheet;
      img.style.display = 'none';
      document.body.append(img);
    }
  };

  // Text in vector styles must use the real font, not a fallback.
  await document.fonts.load('400 16px "Inter Variable"').catch(() => undefined);
  // The app loads style code a category at a time; QA checks everything, so load it all.
  await loadAllRenderers();

  const canvas = document.createElement('canvas');
  let engine: Engine;
  try {
    engine = new Engine(canvas);
  } catch (e) {
    status.textContent = `Cannot run: ${e instanceof Error ? e.message : e}`;
    publish({ done: true, ok: false, error: String(e) });
    return;
  }

  // Catalogue and registry.
  const ids = CATALOG.map((c) => c.id);
  const general: Check[] = shard
    ? []
    : [
        { name: 'catalogue size', ok: ids.length === 377, detail: `${ids.length} items in ${CATEGORIES.length} categories (spec: 377 in 17)` },
        { name: 'unique ids', ok: new Set(ids).size === ids.length, detail: `${ids.length - new Set(ids).size} duplicates` },
        { name: 'registry', ok: registryProblems().length === 0, detail: registryProblems().join('; ') || 'every entry matches the catalogue and has its renderers' },
        ...checkCompositor(engine),
      ];
  if (single && items.length === 0) general.push({ name: 'entry exists', ok: false, detail: `no built entry with id "${single}"` });

  const results: EntryResult[] = [];
  for (const item of items) {
    status.textContent = `Checking ${item.name}… (${results.length + 1} of ${items.length})`;
    await new Promise((r) => setTimeout(r, 0));
    try {
      results.push(checkEntry(engine, item.entry, item.name));
    } catch (e) {
      results.push({
        id: item.id,
        name: item.name,
        fidelity: item.entry.fidelity,
        ok: false,
        checks: [{ name: 'crashed', ok: false, detail: e instanceof Error ? `${e.message}` : String(e) }],
        frame: new Uint8Array(W * H * 4),
        effectChange: null,
        changeMap: null,
        ms: 0,
      });
      engine.ctx.gl.disable(engine.ctx.gl.BLEND);
    }
  }

  // Entries that look alike. Effects are compared by what they change, not by the shared test picture.
  const sigs = results.map((r) => signature(r.changeMap ?? r.frame));
  const alike: string[] = [];
  for (let a = 0; a < results.length; a++) {
    for (let b = a + 1; b < results.length; b++) {
      // An effect is shown over a test picture, so it is only comparable with other effects,
      // and then by what it changes and how strongly.
      const ea = results[a].effectChange;
      const eb = results[b].effectChange;
      if ((ea === null) !== (eb === null)) continue;
      const sameStrength = ea === null || eb === null || Math.abs(ea - eb) / Math.max(ea, eb, 1e-6) < 0.15;
      if (sameStrength && looksAlike(sigs[a], sigs[b])) alike.push(`${results[a].name} ≈ ${results[b].name}`);
    }
  }
  general.push({ name: 'entries look different', ok: alike.length === 0, detail: alike.join('; ') || 'no two entries share a brightness pattern and average colour' });

  const failedEntries = results.filter((r) => !r.ok);
  const ok = general.every((c) => c.ok) && failedEntries.length === 0;

  status.textContent = '';
  const scope = single ? `Entry ${single}. ` : packs ? `Packs: ${packs.join(', ')}. ` : '';
  root.append(
    el(
      'div',
      `padding:12px 14px;border-radius:10px;margin:8px 0 18px;font-size:13px;background:${ok ? 'rgb(111 220 160 / .1)' : 'rgb(255 122 122 / .1)'};color:${ok ? '#86e3b0' : '#ff9a9a'};`,
      `${scope}${ok ? 'All checks passed.' : 'Some checks failed.'} ${results.length - failedEntries.length} of ${results.length} entries pass. Library coverage: ${COVERAGE.built} of ${COVERAGE.total}.`,
    ),
  );

  const table = (title: string, rows: { label: string; checks: Check[] }[]) => {
    root.append(el('h2', 'font-size:13px;margin:18px 0 6px;color:#a3a3ad;', title));
    const t = el('table', 'width:100%;border-collapse:collapse;');
    for (const row of rows) {
      for (const [i, c] of row.checks.entries()) {
        const tr = el('tr', 'border-top:1px solid rgb(255 255 255 / .06);');
        tr.append(
          el('td', 'padding:4px 8px 4px 0;white-space:nowrap;vertical-align:top;font-weight:600;', i === 0 ? row.label : ''),
          el('td', `padding:4px 8px;white-space:nowrap;vertical-align:top;color:${c.ok ? '#86e3b0' : '#ff9a9a'};`, `${c.ok ? '✓' : '✗'} ${c.name}`),
          el('td', 'padding:4px 0;color:#8b8b96;', c.detail),
        );
        t.append(tr);
      }
    }
    root.append(t);
  };
  table('Catalogue and compositor', [{ label: 'General', checks: general }]);
  table('Entries', results.map((r) => ({ label: `${r.name} (${r.fidelity}, ${Math.round(r.ms)} ms)`, checks: r.checks })));

  // Contact sheet for review by eye.
  let cells = results.map((r) => ({ pixels: r.frame, w: W, h: H, label: r.name, ok: r.ok }));
  let columns = 6;
  if (single && items.length === 1) {
    const frames = bigFrames(engine, items[0].entry);
    cells = frames.map((pixels, i) => ({ pixels, w: BIG_W, h: BIG_H, label: `${items[0].name} at ${TIMES[i]} s`, ok: results[0]?.ok ?? false }));
    columns = 2;
  }
  const sheetUrl = composeSheet(cells, columns);
  root.append(el('h2', 'font-size:13px;margin:22px 0 8px;color:#a3a3ad;', single ? 'Frames' : `Contact sheet (frame at ${TIMES[1]} s)`));
  if (sheetUrl) {
    const img = el('img', 'max-width:100%;border-radius:8px;display:block;');
    img.src = sheetUrl;
    root.append(img);
  }

  engine.dispose();
  publish(
    {
      done: true,
      ok,
      scope: single ?? packs?.join(',') ?? 'all',
      filtered,
      coverage: COVERAGE,
      general: general.map(({ name, ok: pass, detail }) => ({ name, ok: pass, detail })),
      entries: results.map((r, i) => ({
        id: r.id,
        name: r.name,
        ok: r.ok,
        ms: Math.round(r.ms),
        failed: r.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`),
        // For the runner's library-wide look-alike check across shards.
        signature: { lum: sigs[i].lum, avg: sigs[i].avg.map((v) => Math.round(v * 10) / 10), effect: r.effectChange },
      })),
    },
    sheetUrl,
  );
}

void run();
