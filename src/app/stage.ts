import { Engine } from '@/engine/engine';
import { onRenderersLoaded } from '@/registry';
import type { Vec2 } from '@/engine/types';
import { inputs } from './inputs';
import { clock } from '@/state/clock';
import { QUALITY, renderScale, usePrefs } from '@/state/prefs';
import { useStudio } from '@/state/store';
import { useView } from '@/state/view';

const MAX_PREVIEW_SIDE = 4096;
/** Pause playback after this long without input (when the setting is on). */
const IDLE_PAUSE_MS = 5 * 60_000;
/** Auto quality trims resolution when the preview's GPU time passes this share of each frame. */
const GPU_SHARE = 0.6;
/** Even when frames really are dropping, Auto never goes below this fraction of its full resolution. */
const AUTO_MIN = 0.5;

/**
 * Owns the preview canvas and the render loop. Lives outside React so playback never
 * re-renders the interface: it reads the stores directly and draws when something changed.
 */
class Stage {
  engine: Engine | null = null;
  canvas: HTMLCanvasElement | null = null;
  /** Why rendering is unavailable (no WebGL2), or null. */
  unavailable: string | null = null;
  /** Pointer over the artwork, 0..1 from the top-left. Kept for older callers; inputs hold the live state. */
  get pointer(): Vec2 {
    return inputs.pointer;
  }
  set pointer(pos: Vec2) {
    inputs.movePointer(pos);
  }

  /**
   * Auto quality: how much of the display's resolution the preview draws (0.35–1). Lowered while
   * frames come too slowly during playback, raised again when there is room. Exports ignore it.
   */
  autoScale = 1;
  private meter = { frames: 0, seconds: 0, fast: 0, renderedLast: false, retried60: false };
  /** When the preview last drew, for the frame-rate cap. */
  private lastDraw = 0;
  /**
   * The most frames a second the preview draws while playing: 60 (half a 120 Hz screen's rate, and
   * smooth), or 30 when Auto finds a style too heavy for 60.
   */
  fpsCap = 60;
  /** Times a return to 60 fps ended in dropped frames; after two, Auto stays at 30 for the session. */
  private fps60Failures = 0;
  private wasPlaying = false;
  /** Last keyboard, pointer or wheel input anywhere on the page, for pausing when idle. */
  private lastInput = performance.now();
  /** GPU timing, where the browser offers it: the most honest measure of how hard the preview works. */
  private gpu: { ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }; query: WebGLQuery | null; samples: number[]; frame: number } | null = null;

  /** An overlay the size of the preview, used to fade the last picture into the next. Set by CanvasStage. */
  fadeCanvas: HTMLCanvasElement | null = null;

  private raf = 0;
  private last = 0;
  private dirty = true;
  private visible = true;
  private lost = false;
  private cleanups: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private ready: (() => void)[] = [];

  /** For `useSyncExternalStore`: engine availability and per-layer errors. */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private version = 0;
  getVersion = () => this.version;
  private notify() {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }

  /** Resolves once the engine exists (thumbnails and export wait on this), or with null if WebGL2 is unavailable. */
  whenReady(): Promise<Engine | null> {
    if (this.engine || this.unavailable) return Promise.resolve(this.engine);
    return new Promise((resolve) => this.ready.push(() => resolve(this.engine)));
  }

  attach(canvas: HTMLCanvasElement) {
    this.detach();
    this.canvas = canvas;
    try {
      // `?webgl=off` shows what people without WebGL2 see.
      if (new URLSearchParams(location.search).get('webgl') === 'off') throw new Error('WebGL2 is turned off for this page (webgl=off in the address).');
      this.engine = new Engine(canvas);
      this.unavailable = null;
    } catch (e) {
      this.engine = null;
      this.unavailable = e instanceof Error ? e.message : String(e);
      this.ready.splice(0).forEach((fn) => fn());
      this.notify();
      // Keep time moving so vector layers drawn as SVG still animate.
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.fallbackFrame);
      return;
    }
    this.engine.onErrorsChanged = () => this.notify();
    const timer = this.engine.ctx.gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    this.gpu = timer ? { ext: timer, query: null, samples: [], frame: 0 } : null;

    const onLost = (e: Event) => {
      e.preventDefault();
      this.lost = true;
    };
    const onRestored = () => {
      this.lost = false;
      this.engine?.restore();
      this.dirty = true;
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    const unStudio = useStudio.subscribe((s, prev) => {
      if (s.project === prev.project) return;
      this.dirty = true;
      if (s.project.layers !== prev.project.layers) this.engine?.prune(new Set(s.project.layers.map((l) => l.id)));
    });
    const unPrefs = usePrefs.subscribe((s, prev) => {
      if (s.quality === prev.quality) return;
      this.dirty = true;
      if (s.quality === 'auto') this.setAutoScale(1);
      this.fpsCap = 60;
      this.fps60Failures = 0;
    });
    const unView = useView.subscribe((s, prev) => {
      if (s.crossfade !== prev.crossfade) this.crossfade();
    });
    const resize = new ResizeObserver(() => (this.dirty = true));
    resize.observe(canvas);
    const inView = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting && document.visibilityState === 'visible';
      if (this.visible) this.dirty = true;
    });
    inView.observe(canvas);
    const onVisibility = () => {
      this.visible = document.visibilityState === 'visible';
      this.last = performance.now();
      if (this.visible) this.dirty = true;
    };
    document.addEventListener('visibilitychange', onVisibility);
    const onInput = () => (this.lastInput = performance.now());
    const inputEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    inputEvents.forEach((type) => addEventListener(type, onInput, { passive: true, capture: true }));
    const onFonts = () => (this.dirty = true);
    const unRenderers = onRenderersLoaded(() => (this.dirty = true));
    document.fonts?.addEventListener('loadingdone', onFonts);

    this.cleanups = [
      () => canvas.removeEventListener('webglcontextlost', onLost),
      () => canvas.removeEventListener('webglcontextrestored', onRestored),
      unStudio,
      unPrefs,
      unView,
      () => resize.disconnect(),
      () => inView.disconnect(),
      () => document.removeEventListener('visibilitychange', onVisibility),
      () => inputEvents.forEach((type) => removeEventListener(type, onInput, { capture: true })),
      () => document.fonts?.removeEventListener('loadingdone', onFonts),
      unRenderers,
    ];

    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.ready.splice(0).forEach((fn) => fn());
    this.notify();
  }

  detach() {
    cancelAnimationFrame(this.raf);
    this.cleanups.splice(0).forEach((fn) => fn());
    this.engine?.dispose();
    this.engine = null;
    this.canvas = null;
  }

  requestRender() {
    this.dirty = true;
  }

  /**
   * Called just before a big change (a new style, a re-roll): keep the current picture on an
   * overlay and fade it out over the new one. The preview canvas only holds its picture during the
   * frame it was drawn in, so the current state is drawn again here and copied straight away.
   */
  private crossfade() {
    const { canvas, engine, fadeCanvas: fade } = this;
    if (!canvas || !engine || !fade || this.holds > 0 || this.lost || !this.visible || canvas.width < 2) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { project } = useStudio.getState();
    engine.render(project, { width: canvas.width, height: canvas.height, time: clock.time, inputs, quality: this.qualityHint(), catchUpMs: 12 });
    if (fade.width !== canvas.width || fade.height !== canvas.height) {
      fade.width = canvas.width;
      fade.height = canvas.height;
    }
    const ctx = fade.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, fade.width, fade.height);
    ctx.drawImage(canvas, 0, 0);
    fade.style.transition = 'none';
    fade.style.opacity = '1';
    void fade.offsetWidth;
    requestAnimationFrame(() => {
      fade.style.transition = 'opacity 380ms cubic-bezier(0.22, 1, 0.36, 1)';
      fade.style.opacity = '0';
    });
  }

  private holds = 0;

  /**
   * Stop drawing the preview while an export uses the renderer (they share simulation state, so a
   * preview frame in between would rewind an exported simulation). Returns the function that resumes it.
   */
  hold(): () => void {
    this.holds++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.holds--;
      this.last = performance.now();
      this.dirty = true;
    };
  }

  /** Match the backing store to the displayed size and quality. Returns the render size. */
  private resize(): { width: number; height: number } {
    const canvas = this.canvas!;
    const scale = renderScale(usePrefs.getState().quality, devicePixelRatio || 1, this.autoScale);
    const max = Math.min(MAX_PREVIEW_SIDE, this.engine!.ctx.maxTextureSize);
    let width = Math.max(2, Math.round(canvas.clientWidth * scale));
    let height = Math.max(2, Math.round(canvas.clientHeight * scale));
    const over = Math.max(width, height) / max;
    if (over > 1) {
      width = Math.round(width / over);
      height = Math.round(height / over);
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    return { width, height };
  }

  private fallbackFrame = (now: number) => {
    this.raf = requestAnimationFrame(this.fallbackFrame);
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    const { timeline } = useStudio.getState().project;
    if (document.visibilityState === 'visible') clock.advance(dt, timeline.duration, timeline.loop);
  };

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    if (this.holds > 0) return;
    const { project } = useStudio.getState();
    const moved = this.visible ? clock.advance(dt, project.timeline.duration, project.timeline.loop) : false;
    if (!this.engine || !this.canvas || !this.visible || this.lost) return;
    inputs.duration = project.timeline.duration;
    inputs.tick();
    // Keep drawing for a moment after input so interactive motion and its springs can settle.
    const interacting = performance.now() - inputs.lastEvent < 2500;
    // Left playing with nobody at the computer: pause to save power (and say so until it plays again).
    // Starting playback counts as activity, however it was started.
    if (clock.playing && !this.wasPlaying) this.lastInput = now;
    if (clock.playing && useView.getState().idlePaused) useView.getState().set({ idlePaused: false });
    if (clock.playing && usePrefs.getState().idlePause && now - this.lastInput > IDLE_PAUSE_MS && !inputs.audio) {
      clock.pause();
      useView.getState().set({ idlePaused: true });
    }
    this.wasPlaying = clock.playing;
    if (!moved && !this.dirty && !clock.dirty && !interacting) {
      this.meter.renderedLast = false;
      return;
    }
    if (this.canvas.clientWidth === 0 || this.canvas.clientHeight === 0) return;
    // Draw at most 60 times a second (a 120 Hz screen would otherwise draw twice as often for no
    // visible gain), or 30 while Auto judges the style too heavy; edits and interaction always get 60.
    const fps = interacting || this.dirty || clock.dirty ? 60 : this.fpsCap;
    if (now - this.lastDraw < 1000 / fps - 4) return;
    const sinceDraw = this.lastDraw ? (now - this.lastDraw) / 1000 : dt;
    this.lastDraw = now;
    if (moved) this.measure(Math.min(0.1, sinceDraw), fps);

    const { width, height } = this.resize();
    const timing = this.beginGpuTiming();
    // A simulation that is far behind (after a seek or on first show) catches up over a few frames.
    const pending = this.engine.render(project, {
      width,
      height,
      time: clock.time,
      inputs,
      quality: this.qualityHint(),
      catchUpMs: 12,
    });
    if (timing) this.endGpuTiming();
    this.dirty = pending;
    clock.dirty = false;
  };

  /** Time every tenth drawn frame on the GPU (one query in flight at a time). */
  private beginGpuTiming(): boolean {
    const g = this.gpu;
    const gl = this.engine?.ctx.gl;
    if (!g || !gl || usePrefs.getState().quality !== 'auto') return false;
    if (g.query) {
      // Collect the previous measurement when it is ready.
      if (!gl.getQueryParameter(g.query, gl.QUERY_RESULT_AVAILABLE)) return false;
      const disjoint = gl.getParameter(g.ext.GPU_DISJOINT_EXT);
      const ns = gl.getQueryParameter(g.query, gl.QUERY_RESULT) as number;
      gl.deleteQuery(g.query);
      g.query = null;
      if (!disjoint) {
        g.samples.push(ns / 1e6);
        if (g.samples.length > 6) g.samples.shift();
      }
    }
    if (++g.frame % 10 !== 0) return false;
    g.query = gl.createQuery();
    if (!g.query) return false;
    gl.beginQuery(g.ext.TIME_ELAPSED_EXT, g.query);
    return true;
  }

  private endGpuTiming() {
    const g = this.gpu;
    if (g) this.engine?.ctx.gl.endQuery(g.ext.TIME_ELAPSED_EXT);
  }

  private qualityHint(): number {
    return QUALITY[usePrefs.getState().quality].hint;
  }

  /**
   * The lowest Auto may go just to save GPU time: one render pixel per screen point (Auto's full
   * resolution is 1.5 on a Retina display). Only frames that really drop can take it lower.
   */
  private sharpFloor(): number {
    return Math.min(1, 1 / Math.min(Math.max(devicePixelRatio || 1, 1), 1.5));
  }

  private setAutoScale(v: number) {
    if (Math.abs(v - this.autoScale) < 0.001) return;
    this.autoScale = v;
    this.dirty = true;
    this.notify();
  }

  /**
   * Auto quality, sharpness first. Over each stretch of 30 drawn frames, when the preview is too
   * much for this computer (frames dropping, or GPU time over GPU_SHARE of a frame where the
   * browser reports it), playback first drops from 60 to 30 frames a second. Only if that is not
   * enough does resolution go down: to one pixel per screen point (sharpFloor) for GPU load, and
   * as far as AUTO_MIN only when frames are still dropping. Comfortable stretches undo the steps in
   * reverse: resolution first, then 60 fps (tried patiently where there is no GPU timing).
   * Shader detail is never lowered.
   */
  private measure(dt: number, fps: number) {
    const m = this.meter;
    const counted = m.renderedLast;
    m.renderedLast = true;
    if (!counted || usePrefs.getState().quality !== 'auto' || dt <= 0) return;
    m.frames++;
    m.seconds += dt;
    if (m.frames < 30) return;
    const average = m.seconds / m.frames;
    m.frames = 0;
    m.seconds = 0;
    const samples = this.gpu?.samples ?? [];
    const gpuMs = samples.length >= 3 ? samples.reduce((a, b) => a + b, 0) / samples.length : null;
    const budget = (1000 / fps) * GPU_SHARE;
    const dropping = average > 1.35 / fps;
    const heavy = gpuMs !== null && gpuMs > budget;
    const clear = () => {
      m.fast = 0;
      if (this.gpu) this.gpu.samples = [];
    };
    if (dropping || heavy) {
      m.fast = 0;
      // Give up frame rate before sharpness.
      if (this.fpsCap > 30) {
        if (dropping && m.retried60) this.fps60Failures++;
        m.retried60 = false;
        clear();
        this.fpsCap = 30;
        this.notify();
        return;
      }
      const floor = dropping ? AUTO_MIN : this.sharpFloor();
      if (this.autoScale > floor + 0.01) {
        clear();
        this.setAutoScale(Math.max(floor, this.autoScale * 0.88));
      }
      return;
    }
    // Comfortable: this stretch fits easily (and, to go back to 60 fps, would still fit at twice the rate).
    const fitsHere = gpuMs === null ? average < 1.1 / fps : gpuMs < budget * 0.7;
    const fitsAt60 = gpuMs === null ? fitsHere : gpuMs < (1000 / 60) * GPU_SHARE * 0.8;
    if (!fitsHere || (this.autoScale >= 1 && this.fpsCap >= 60)) {
      m.fast = 0;
      return;
    }
    if (++m.fast < 2) return;
    if (this.autoScale < 1) {
      clear();
      this.setAutoScale(Math.min(1, this.autoScale * 1.12));
      return;
    }
    // Without GPU timing the only test of 60 fps is to try it, so wait longer and give up after two failures.
    const patience = gpuMs === null ? 8 : 2;
    if (this.fpsCap < 60 && fitsAt60 && m.fast >= patience && this.fps60Failures < 2) {
      clear();
      m.retried60 = gpuMs === null;
      this.fpsCap = 60;
      this.notify();
    }
  }
}

export const stage = new Stage();
