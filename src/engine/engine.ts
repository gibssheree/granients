import { GL, ShaderError } from './gl/gl';
import { BLEND_FRAG, BLEND_INDEX, BLEND_TRANSFORM_FRAG, FINAL_FRAG } from './gl/passes';
import { MotionState, animateParams, animateTransform, isIdentity, simulatedInputs, type InputProvider, type LayerTransform } from './motion';
import { hexToRgb } from './color';
import { resolveParams } from './params';
import { runContextRestored } from './gl/restore';
import { ensureRenderers, getGenerator, rendererFolder } from '@/registry';
import { STEP_RATE, type Adjustments, type Frame, type Generator, type Instance, type Layer, type Rect, type Target } from './types';

/** The part of a project the renderer needs. */
export interface Scene {
  canvas: { background: string; transparent: boolean };
  timeline: { duration: number };
  adjust: Adjustments;
  layers: Layer[];
}

export interface RenderOptions {
  /** Full artwork size in pixels for this render. */
  width: number;
  height: number;
  /** Seconds. */
  time: number;
  /** Render only this part of the artwork (for large exports). */
  tile?: Rect;
  /** Pointer, scroll, audio, clicks and drags. Default: the simulated inputs, so renders are repeatable. */
  inputs?: InputProvider;
  quality?: number;
  /** Write straight (un-premultiplied) colour. Used for transparent export. */
  straightAlpha?: boolean;
  /**
   * Live preview only: the most time, in milliseconds, to spend running simulation steps in this
   * call. A stateful layer that is further behind catches up over the next frames instead of
   * freezing the interface. Exports and thumbnails leave it unset and always reach the exact time.
   */
  catchUpMs?: number;
}

interface TargetSet {
  a: Target;
  b: Target;
  layer: Target;
}

interface Live {
  generatorId: string;
  instance: Instance;
  /** Steps taken since the last reset, or -1 when a reset is due. */
  steps: number;
  seed: number;
}

const MAX_TARGET_SETS = 3;

function describe(e: unknown): string {
  if (e instanceof ShaderError) return `${e.message}\n${e.log}`;
  return e instanceof Error ? e.message : String(e);
}

/**
 * Renders a stack of layers into one image.
 * Each layer draws into its own texture, is blended over the image so far, and a final pass
 * applies global adjustments. Preview, thumbnails and export all go through `render`.
 */
export class Engine {
  readonly ctx: GL;
  /** Last error per layer id (shader compile failures and the like). */
  readonly errors = new Map<string, string>();
  onErrorsChanged?: () => void;

  private instances = new Map<string, Live>();
  private sets = new Map<string, TargetSet>();
  /** Spring state for smoothed motion driven by live input. */
  readonly motion = new MotionState();

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas, opts: { powerPreference?: WebGLPowerPreference } = {}) {
    this.ctx = new GL(canvas, opts);
  }

  private targets(w: number, h: number): TargetSet {
    const key = `${w}x${h}`;
    const hit = this.sets.get(key);
    if (hit) {
      this.sets.delete(key);
      this.sets.set(key, hit);
      return hit;
    }
    while (this.sets.size >= MAX_TARGET_SETS) {
      const oldest = this.sets.keys().next().value as string;
      this.freeSet(oldest);
    }
    const set: TargetSet = {
      a: this.ctx.createTarget(w, h),
      b: this.ctx.createTarget(w, h),
      layer: this.ctx.createTarget(w, h),
    };
    this.sets.set(key, set);
    return set;
  }

  private freeSet(key: string) {
    const set = this.sets.get(key);
    if (!set) return;
    this.ctx.deleteTarget(set.a);
    this.ctx.deleteTarget(set.b);
    this.ctx.deleteTarget(set.layer);
    this.sets.delete(key);
  }

  private setError(id: string, message: string | null) {
    const had = this.errors.get(id);
    if (message === null) {
      if (had === undefined) return;
      this.errors.delete(id);
    } else {
      if (had === message) return;
      this.errors.set(id, message);
    }
    this.onErrorsChanged?.();
  }

  private liveFor(layer: Layer): Live | null {
    const cached = this.instances.get(layer.id);
    if (cached && cached.generatorId === layer.generatorId) return cached;
    if (cached) {
      cached.instance.dispose();
      this.instances.delete(layer.id);
    }
    const gen = getGenerator(layer.generatorId);
    if (!gen) {
      // Its code may still be downloading: skip it this frame; the stage redraws once it arrives.
      if (rendererFolder(layer.generatorId)) {
        void ensureRenderers([layer.generatorId]).then(() => {
          if (!getGenerator(layer.generatorId)) this.setError(layer.id, `Unknown renderer "${layer.generatorId}".`);
        });
      } else this.setError(layer.id, `Unknown renderer "${layer.generatorId}".`);
      return null;
    }
    try {
      const live: Live = { generatorId: layer.generatorId, instance: gen.create(this.ctx), steps: -1, seed: layer.seed };
      this.instances.set(layer.id, live);
      this.setError(layer.id, null);
      return live;
    } catch (e) {
      this.setError(layer.id, describe(e));
      return null;
    }
  }

  /**
   * Bring a stateful instance to the frame's time. Returns true if it is still behind.
   * Each step sees the inputs and animated parameters of its own moment, so the result does not
   * depend on how many steps happen per frame.
   */
  private advance(live: Live, frame: Frame, seed: number, deadline: number | undefined, frameAt: (t: number) => Frame): boolean {
    const { instance } = live;
    if (!instance.step) return false;
    const wanted = Math.round(frame.time * STEP_RATE);
    if (live.steps < 0 || wanted < live.steps || live.seed !== seed || instance.stale?.(frame)) {
      instance.reset?.(frameAt(0));
      live.steps = 0;
      live.seed = seed;
    }
    const stepOnce = () => {
      instance.step!(1, frameAt((live.steps + 1) / STEP_RATE));
      live.steps++;
    };
    if (deadline === undefined) {
      while (live.steps < wanted) stepOnce();
      return false;
    }
    // Always take at least one step so a slow layer still moves, then stop at the deadline.
    do {
      for (let k = 0; k < 4 && live.steps < wanted; k++) stepOnce();
    } while (live.steps < wanted && performance.now() < deadline);
    return live.steps < wanted;
  }

  /** Uniforms for compositing a moved or distorted layer. */
  private bindTransform(p: ReturnType<GL['program']>, t: LayerTransform, frame: Frame, tile: Rect, target: Target) {
    const aspect = frame.width / frame.height;
    const a = (t.rotate * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = 1 / Math.max(0.01, t.scale);
    const tx = t.x * aspect;
    const ty = t.y;
    // Inverse of: rotate, then scale, then move (column-major).
    const inv = new Float32Array([c * k, -s * k, 0, s * k, c * k, 0, -(c * tx + s * ty) * k, -(-s * tx + c * ty) * k, 1]);
    const loc = this.ctx.gl.getUniformLocation(p.handle, 'u_inv');
    if (loc) this.ctx.gl.uniformMatrix3fv(loc, false, inv);
    p.i('u_transformed', 1);
    p.v2('u_res', frame.width, frame.height);
    p.v2('u_tileOffset', tile.x, tile.y);
    p.v2('u_targetSize', target.width, target.height);
    p.v2('u_tilt', t.tiltX, t.tiltY);
    p.f('u_hue', (t.hue * Math.PI) / 180);
    p.f('u_warp', t.warp);
    p.f('u_push', t.push);
    p.f('u_reach', t.reach);
    p.f('u_ripple', t.ripple);
    const signals = frame.signals;
    const click = signals?.click;
    p.v2('u_rippleAt', click ? click.pos[0] : frame.pointer[0], click ? click.pos[1] : frame.pointer[1]);
    p.f('u_rippleAge', click ? Math.max(0, frame.time - click.time) : (frame.phase % 1) * 2);
    p.v2('u_pointer', frame.pointer[0], frame.pointer[1]);
    p.f('u_phase', frame.phase);
    p.f('u_seed', (frame.seed % 997) * 0.37);
  }

  /** Composite the scene into the internal buffer and return the target that holds it. */
  private composite(scene: Scene, opts: RenderOptions): { set: TargetSet; result: Target; tile: Rect; pending: boolean } {
    const ctx = this.ctx;
    const tile = opts.tile ?? { x: 0, y: 0, w: opts.width, h: opts.height };
    const set = this.targets(tile.w, tile.h);
    let acc = set.a;
    let spare = set.b;
    let pending = false;

    ctx.bind(acc);
    if (scene.canvas.transparent) ctx.clear(0, 0, 0, 0);
    else {
      const [r, g, b] = hexToRgb(scene.canvas.background);
      ctx.clear(r, g, b, 1);
    }

    const duration = Math.max(0.001, scene.timeline.duration);
    const blend = ctx.program(BLEND_FRAG);
    const blendMoved = ctx.program(BLEND_TRANSFORM_FRAG);
    const deadline = opts.catchUpMs === undefined ? undefined : performance.now() + opts.catchUpMs;
    const inputs = opts.inputs ?? simulatedInputs(duration);
    const signalsNow = inputs.at(opts.time);
    const wall = inputs.live ? performance.now() / 1000 : undefined;

    for (const layer of scene.layers) {
      if (!layer.visible || layer.opacity <= 0) continue;
      const gen = getGenerator(layer.generatorId);
      const live = this.liveFor(layer);
      if (!gen || !live) continue;

      const makeFrame = (time: number, signals = inputs.at(time)): Frame => {
        const motionCtx = { time, duration, inputs, state: this.motion, wall };
        return {
          time,
          phase: time / duration,
          duration,
          width: opts.width,
          height: opts.height,
          tile,
          params: animateParams(layer, gen as Generator, resolveParams(layer, gen as Generator), motionCtx, signals),
          palette: layer.palette,
          seed: layer.seed,
          pointer: signals.pointer,
          signals,
          quality: opts.quality ?? 1,
          backdrop: acc.tex,
          code: layer.code ?? null,
          report: (message) => this.setError(layer.id, message),
        };
      };
      const frame = makeFrame(opts.time, signalsNow);
      const transform = animateTransform(layer, { time: opts.time, duration, inputs, state: this.motion, wall }, signalsNow);

      try {
        if (this.advance(live, frame, layer.seed, deadline, (t) => makeFrame(t))) pending = true;
        ctx.bind(set.layer);
        ctx.clear(0, 0, 0, 0);
        live.instance.render(frame, set.layer);
      } catch (e) {
        this.setError(layer.id, describe(e));
        ctx.gl.disable(ctx.gl.BLEND);
        continue;
      }

      ctx.bind(spare);
      const moved = !isIdentity(transform);
      const b = moved ? blendMoved : blend;
      b.use();
      b.tex('u_dst', 0, acc.tex);
      b.tex('u_src', 1, set.layer.tex);
      b.i('u_mode', BLEND_INDEX[layer.blend] ?? 0);
      b.f('u_opacity', layer.opacity);
      if (moved) this.bindTransform(b, transform, frame, tile, set.layer);
      ctx.drawFullscreen();
      [acc, spare] = [spare, acc];
    }
    return { set, result: acc, tile, pending };
  }

  private finalPass(scene: Scene, source: Target, tile: Rect, out: Target, straight: boolean) {
    const ctx = this.ctx;
    const final = ctx.program(FINAL_FRAG);
    ctx.bind(out);
    final.use();
    final.tex('u_src', 0, source.tex);
    const a = scene.adjust;
    final.v4('u_adjust', a.temperature, a.saturation, a.brightness, a.contrast);
    final.v2('u_tileOffset', tile.x, tile.y);
    final.v2('u_targetSize', out.width, out.height);
    final.i('u_straight', straight ? 1 : 0);
    ctx.drawFullscreen();
  }

  /**
   * Draw the scene to the canvas. The canvas backing store must already be `width` × `height`.
   * Returns true when a simulation is still catching up, so the caller should draw again.
   */
  render(scene: Scene, opts: RenderOptions): boolean {
    if (this.ctx.gl.isContextLost()) return false;
    const { result, tile, pending } = this.composite(scene, opts);
    this.finalPass(scene, result, tile, { fbo: null, tex: null, width: tile.w, height: tile.h }, false);
    return pending;
  }

  /** Render the scene (or one tile of it) and return RGBA bytes, top row first. Simulations are run to the exact time. */
  readPixels(scene: Scene, opts: RenderOptions): Uint8Array {
    const gl = this.ctx.gl;
    const { set, result, tile } = this.composite(scene, { ...opts, catchUpMs: undefined });
    // `layer` is free once compositing is done; `result` is one of a/b.
    this.finalPass(scene, result, tile, set.layer, opts.straightAlpha ?? false);
    const { w, h } = tile;
    const raw = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    // GL rows run bottom to top.
    const out = new Uint8Array(raw.length);
    const row = w * 4;
    for (let y = 0; y < h; y++) out.set(raw.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    return out;
  }

  /** Start a simulation layer again from its initial state. */
  restart(layerId: string) {
    const live = this.instances.get(layerId);
    if (live) live.steps = -1;
  }

  /** Dispose the instances of layers that no longer exist. */
  prune(liveIds: Set<string>) {
    for (const [id, entry] of this.instances) {
      if (liveIds.has(id) || id.startsWith('tmp:')) continue;
      entry.instance.dispose();
      this.instances.delete(id);
      this.setError(id, null);
    }
  }

  /** Dispose specific instances (temporary layers used for thumbnails and QA). */
  release(ids: Iterable<string>) {
    for (const id of ids) {
      const entry = this.instances.get(id);
      if (!entry) continue;
      entry.instance.dispose();
      this.instances.delete(id);
      this.errors.delete(id);
    }
  }

  /** Free every render target. They are recreated on the next render. */
  freeTargets() {
    for (const key of [...this.sets.keys()]) this.freeSet(key);
  }

  /** Call after `webglcontextrestored`: all GL objects are gone, so rebuild from the document. */
  restore() {
    this.instances.clear();
    this.sets.clear();
    runContextRestored(this.ctx.gl);
    this.ctx.restore();
  }

  dispose() {
    for (const entry of this.instances.values()) entry.instance.dispose();
    this.instances.clear();
    this.freeTargets();
    this.ctx.dispose();
  }
}
