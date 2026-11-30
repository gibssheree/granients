import { Engine, type Scene } from '@/engine/engine';
import { paletteFromColors } from '@/engine/color';
import { simulatedInputs, type InputProvider, type Signals } from '@/engine/motion';
import { sanitizeParams } from '@/engine/params';
import { hashString } from '@/engine/rng';
import type { Entry, Layer, ParamValues, Vec2 } from '@/engine/types';
import { ensureEntry, getEntry, getGenerator } from '@/registry';
import { layersFromEntry } from '@/state/project';
import type { GradientController, GradientOptions, SnapshotOptions } from '../types/index';

export const DEFAULT_PRESET = 'gradients/mesh-gradient';

/** Past this many pixels the canvas renders smaller and is scaled up: big screens stay smooth and cool. */
const MAX_PIXELS = 2_600_000;
/** How long the pointer stays in charge after the person last moved it; then the style's own wander takes over. */
const POINTER_HOLD = 2.5;

let instances = 0;

export function isSupported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** `#rgb` or `#rrggbb` → `#rrggbb`, or null. */
function hex(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return null;
}

/** A pointer that follows the person while they use it, and the style's own simulated wander otherwise. */
class PointerInputs implements InputProvider {
  readonly live = true;
  private sim: InputProvider;
  private pos: Vec2 = [0.5, 0.5];
  private prev: Vec2 = [0.5, 0.5];
  private movedAt = -Infinity;
  private click: { wall: number; pos: Vec2 } | null = null;
  /** Artwork time of the last `at` call, to place clicks on the timeline. */
  private lastT = 0;
  private wallAtT = 0;

  constructor(duration: number) {
    this.sim = simulatedInputs(duration);
  }

  move(x: number, y: number) {
    this.prev = this.pos;
    this.pos = [x, y];
    this.movedAt = performance.now() / 1000;
  }

  press(x: number, y: number) {
    this.move(x, y);
    this.click = { wall: performance.now() / 1000, pos: [x, y] };
  }

  at(t: number): Signals {
    const sim = this.sim.at(t);
    const wall = performance.now() / 1000;
    this.lastT = t;
    this.wallAtT = wall;
    if (wall - this.movedAt > POINTER_HOLD) return sim;
    const v: Vec2 = [(this.pos[0] - this.prev[0]) * 30, (this.pos[1] - this.prev[1]) * 30];
    const click = this.click ? { time: Math.max(0, this.lastT - (this.wallAtT - this.click.wall)), pos: this.click.pos } : sim.click;
    return { ...sim, pointer: this.pos, pointerVelocity: v, pointerSpeed: Math.min(1, Math.hypot(v[0], v[1]) * 1.2), click };
  }
}

interface Built {
  scene: Scene;
  entry: Entry;
  stateful: boolean;
  colors: string[];
}

class Gradient implements GradientController {
  readonly supported: boolean;
  ready: Promise<void>;

  private opts: GradientOptions;
  private readonly id = ++instances;
  private readonly canvas: HTMLCanvasElement;
  private readonly ownCanvas: boolean;
  private readonly host: HTMLElement;
  private engine: Engine | null = null;
  private built: Built | null = null;
  private version = 0;
  private clock = 0;
  private raf = 0;
  private last = 0;
  private lastDraw = 0;
  private dirty = true;
  private pending = false;
  private inView = true;
  private lost = false;
  private destroyed = false;
  private reduced: MediaQueryList | null;
  private pointer: PointerInputs | null = null;
  private reported = new Set<string>();
  private cleanups: (() => void)[] = [];

  constructor(target: HTMLElement, options: GradientOptions, pointerTarget?: HTMLElement) {
    this.opts = { ...options };
    this.host = pointerTarget ?? target;
    if (target instanceof HTMLCanvasElement) {
      this.canvas = target;
      this.ownCanvas = false;
    } else {
      this.canvas = document.createElement('canvas');
      this.canvas.setAttribute('aria-hidden', 'true');
      // Behind the element's own children (z-index -1), inside its box: it needs to be positioned and its own stacking context.
      this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:-1;';
      const computed = getComputedStyle(target);
      if (computed.position === 'static') target.style.position = 'relative';
      if (computed.isolation !== 'isolate') target.style.isolation = 'isolate';
      target.prepend(this.canvas);
      this.ownCanvas = true;
    }
    this.clock = options.time ?? NaN;
    this.reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

    try {
      this.engine = new Engine(this.canvas, { powerPreference: options.gpu ?? 'low-power' });
    } catch {
      this.engine = null;
    }
    this.supported = !!this.engine;
    if (this.engine) {
      this.engine.onErrorsChanged = () => {
        for (const message of this.engine?.errors.values() ?? []) this.report(message);
      };
      this.listen();
    }
    this.ready = this.rebuild();
    // An unknown style is reported through onError and `ready`; do not leave an unhandled rejection.
    this.ready.catch(() => {});
  }

  get playing(): boolean {
    return !this.opts.paused && (this.opts.speed ?? 1) !== 0 && !this.reducedNow();
  }

  get time(): number {
    return Number.isNaN(this.clock) ? 0 : this.clock;
  }

  private reducedNow(): boolean {
    return (this.opts.reducedMotion ?? 'respect') === 'respect' && !!this.reduced?.matches;
  }

  private report(message: string) {
    if (this.reported.has(message)) return;
    this.reported.add(message);
    if (this.opts.onError) this.opts.onError(message);
    else console.warn(`[granients] ${message}`);
  }

  private listen() {
    const canvas = this.canvas;
    const onLost = (e: Event) => {
      e.preventDefault();
      this.lost = true;
    };
    const onRestored = () => {
      this.lost = false;
      this.engine?.restore();
      this.invalidate();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    const resize = new ResizeObserver(() => this.invalidate());
    resize.observe(canvas);
    const view = new IntersectionObserver(
      (records) => {
        this.inView = records[records.length - 1].isIntersecting;
        if (this.inView) this.invalidate();
      },
      { rootMargin: '120px' },
    );
    view.observe(this.host);
    const onVisibility = () => !document.hidden && this.invalidate();
    document.addEventListener('visibilitychange', onVisibility);
    const onMotion = () => this.invalidate();
    this.reduced?.addEventListener('change', onMotion);
    const onFonts = () => this.invalidate();
    document.fonts?.addEventListener('loadingdone', onFonts);

    const at = (e: PointerEvent): [number, number] | null => {
      const r = this.host.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
    const onMove = (e: PointerEvent) => {
      const p = this.opts.interactive !== false && this.pointer ? at(e) : null;
      if (p) this.pointer!.move(p[0], p[1]);
    };
    const onDown = (e: PointerEvent) => {
      const p = this.opts.interactive !== false && this.pointer ? at(e) : null;
      if (p) this.pointer!.press(p[0], p[1]);
    };
    this.host.addEventListener('pointermove', onMove, { passive: true });
    this.host.addEventListener('pointerdown', onDown, { passive: true });

    this.cleanups.push(
      () => canvas.removeEventListener('webglcontextlost', onLost),
      () => canvas.removeEventListener('webglcontextrestored', onRestored),
      () => resize.disconnect(),
      () => view.disconnect(),
      () => document.removeEventListener('visibilitychange', onVisibility),
      () => this.reduced?.removeEventListener('change', onMotion),
      () => document.fonts?.removeEventListener('loadingdone', onFonts),
      () => this.host.removeEventListener('pointermove', onMove),
      () => this.host.removeEventListener('pointerdown', onDown),
    );
  }

  /** Turn the options into layers. Loads the style's code first. */
  private async rebuild(): Promise<void> {
    const version = ++this.version;
    const o = this.opts;
    const presetId = o.preset ?? DEFAULT_PRESET;
    let base = getEntry(presetId);
    if (!base || base.role === 'behaviour') {
      const message = `Unknown style "${presetId}". Run \`npx granients list\` to see every style.`;
      this.report(message);
      throw new Error(message);
    }
    const effects: Entry[] = [];
    for (const id of o.effects ?? []) {
      const e = getEntry(id);
      if (e?.role === 'effect') effects.push(e);
      else this.report(e ? `"${id}" is not an effect style; put it in \`preset\` instead.` : `Unknown effect "${id}".`);
    }
    if (base.role === 'effect') {
      // An effect needs a picture beneath it.
      effects.unshift(base);
      base = getEntry(DEFAULT_PRESET)!;
    }
    await Promise.all([base, ...effects].map((e) => ensureEntry(e)));
    if (version !== this.version || this.destroyed) return;

    const seed = o.seed ?? hashString(base.id) % 0x7fffffff;
    const colors = (o.colors ?? []).map(hex).filter((c): c is string => c !== null);
    if (o.colors && colors.length < o.colors.length) this.report(`Colours must be hex, like #ff5f6d. Ignored: ${o.colors.filter((c) => !hex(c)).join(', ')}`);

    const layers: Layer[] = [];
    const add = (entry: Entry, picture: boolean) => {
      for (const layer of layersFromEntry(entry)) {
        const i = layers.length;
        const gen = getGenerator(layer.generatorId);
        let next: Layer = { ...layer, id: `gg${this.id}:${i}`, seed: seed + i };
        if (picture && gen?.palette && colors.length) {
          const { min, max } = gen.palette;
          const list = Array.from({ length: Math.min(max, Math.max(min, colors.length)) }, (_, k) => colors[k % colors.length]);
          next = { ...next, palette: paletteFromColors(list) };
        }
        if (picture && i === 0 && gen && o.params) {
          next = { ...next, params: { ...next.params, ...sanitizeParams(gen.params, o.params as ParamValues) } };
        }
        layers.push(next);
      }
    };
    add(base, true);
    for (const e of effects) add(e, false);

    const stateful = layers.some((l) => getGenerator(l.generatorId)?.caps.stateful);
    const own = layers[0]?.palette?.stops.map((s) => s.color) ?? [];
    const duration = Math.max(0.5, o.duration ?? 10);
    this.built = {
      entry: base,
      stateful,
      colors: colors.length ? colors : own,
      scene: {
        canvas: { background: hex(o.background ?? '') ?? base.look?.background ?? '#0b0b0d', transparent: !!o.transparent },
        timeline: { duration },
        adjust: { temperature: 0, saturation: 0, brightness: 0, contrast: 0, ...base.look?.adjust },
        layers,
      },
    };
    if (Number.isNaN(this.clock)) this.clock = base.previewTime ?? (stateful ? 1.6 : 3.3);
    this.pointer = o.interactive === false ? null : new PointerInputs(duration);
    this.reported.clear();
    this.engine?.prune(new Set(layers.map((l) => l.id)));

    if (!this.engine) {
      this.showFallback();
      return;
    }
    this.invalidate();
  }

  /** Without WebGL2: a CSS gradient in the style's colours. */
  private showFallback() {
    const colors = this.built?.colors.length ? this.built.colors : ['#7f5af0', '#2cb67d'];
    const el = this.ownCanvas ? this.canvas.parentElement! : this.canvas;
    el.style.background = colors.length > 1 ? `linear-gradient(135deg, ${colors.join(', ')})` : colors[0];
  }

  private invalidate() {
    this.dirty = true;
    this.schedule();
  }

  private schedule() {
    if (!this.raf && !this.destroyed && this.engine) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.raf = 0;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    if (!this.built || this.lost) return;
    // Off screen or in a background tab: stop entirely. The observers wake it up again.
    if (!this.inView || document.hidden) {
      this.last = 0;
      return;
    }
    const playing = this.playing;
    if (playing) this.clock += dt * (this.opts.speed ?? 1);
    if (!playing && !this.dirty && !this.pending) {
      // Nothing to draw until something changes; `invalidate` starts the loop again.
      this.last = 0;
      return;
    }

    const fps = Math.max(1, this.opts.fps ?? 60);
    if (this.dirty || this.pending || now - this.lastDraw >= 1000 / fps - 4) {
      this.draw();
      this.lastDraw = now;
    }
    this.schedule();
  };

  /** The canvas size in device pixels, capped for power. */
  private size(): { width: number; height: number } {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    let scale = Math.min(Math.max(window.devicePixelRatio || 1, 1), Math.max(0.25, this.opts.quality ?? 1.5));
    if (w * h * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (w * h));
    const limit = this.engine?.ctx.maxTextureSize ?? 4096;
    return { width: Math.min(limit, Math.max(1, Math.round(w * scale))), height: Math.min(limit, Math.max(1, Math.round(h * scale))) };
  }

  /** Loop time: whole loops wrap, except for simulations, which keep running. */
  private loopTime(t: number): number {
    if (!this.built || this.built.stateful) return t;
    const d = this.built.scene.timeline.duration;
    return ((t % d) + d) % d;
  }

  private draw() {
    if (!this.engine || !this.built) return;
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) {
      this.dirty = false;
      return;
    }
    const { width, height } = this.size();
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.pending = this.engine.render(this.built.scene, {
      width,
      height,
      time: this.loopTime(this.clock),
      quality: 1,
      inputs: this.pointer ?? undefined,
      catchUpMs: 8,
    });
    this.dirty = false;
  }

  async update(options: GradientOptions): Promise<void> {
    const before = this.opts;
    this.opts = { ...before, ...options };
    if (options.time !== undefined) this.clock = options.time;
    const rebuildKeys: (keyof GradientOptions)[] = ['preset', 'colors', 'effects', 'seed', 'params', 'background', 'transparent', 'duration', 'interactive'];
    const changed = rebuildKeys.some((k) => k in options && JSON.stringify(options[k]) !== JSON.stringify(before[k]));
    if (changed) {
      this.ready = this.rebuild();
      this.ready.catch(() => {});
      return this.ready;
    }
    this.invalidate();
  }

  play() {
    this.opts = { ...this.opts, paused: false };
    if ((this.opts.speed ?? 1) === 0) this.opts.speed = 1;
    this.invalidate();
  }

  pause() {
    this.opts = { ...this.opts, paused: true };
    this.invalidate();
  }

  async snapshot(options: SnapshotOptions = {}): Promise<Blob> {
    await this.ready;
    if (!this.engine || !this.built) throw new Error('WebGL2 is not available in this browser, so no image can be made.');
    const shown = this.size();
    const aspect = shown.width / shown.height;
    let width = options.width ?? (options.height ? Math.round(options.height * aspect) : shown.width);
    let height = options.height ?? (options.width ? Math.round(options.width / aspect) : shown.height);
    const limit = this.engine.ctx.maxTextureSize;
    if (width > limit || height > limit) {
      const k = limit / Math.max(width, height);
      width = Math.floor(width * k);
      height = Math.floor(height * k);
    }
    const pixels = this.engine.readPixels(this.built.scene, {
      width,
      height,
      time: this.loopTime(options.time ?? this.clock),
      quality: 1,
      straightAlpha: !!this.opts.transparent,
    });
    this.invalidate();
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    out.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer), width, height), 0, 0);
    return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('The image could not be encoded.'))), options.type ?? 'image/png', options.quality));
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.version++;
    cancelAnimationFrame(this.raf);
    this.cleanups.forEach((fn) => fn());
    const gl = this.engine?.ctx.gl;
    this.engine?.dispose();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.engine = null;
    if (this.ownCanvas) this.canvas.remove();
  }
}

export function createGradient(target: HTMLElement, options: GradientOptions = {}, pointerTarget?: HTMLElement): GradientController {
  return new Gradient(target, options, pointerTarget);
}
