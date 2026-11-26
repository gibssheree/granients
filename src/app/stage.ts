import { Engine } from '@/engine/engine';
import { onRenderersLoaded } from '@/registry';
import type { Vec2 } from '@/engine/types';
import { inputs } from './inputs';
import { clock } from '@/state/clock';
import { QUALITY, renderScale, usePrefs } from '@/state/prefs';
import { useStudio } from '@/state/store';
import { useView } from '@/state/view';

const MAX_PREVIEW_SIDE = 4096;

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
  private meter = { frames: 0, seconds: 0, fast: 0, renderedLast: false };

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
    if (!moved && !this.dirty && !clock.dirty && !interacting) {
      this.meter.renderedLast = false;
      return;
    }
    if (this.canvas.clientWidth === 0 || this.canvas.clientHeight === 0) return;
    if (moved) this.measure(dt);

    const { width, height } = this.resize();
    // A simulation that is far behind (after a seek or on first show) catches up over a few frames.
    const pending = this.engine.render(project, {
      width,
      height,
      time: clock.time,
      inputs,
      quality: this.qualityHint(),
      catchUpMs: 12,
    });
    this.dirty = pending;
    clock.dirty = false;
  };

  private qualityHint(): number {
    const q = usePrefs.getState().quality;
    return q === 'auto' && this.autoScale < 0.6 ? 0.5 : QUALITY[q].hint;
  }

  private setAutoScale(v: number) {
    if (Math.abs(v - this.autoScale) < 0.001) return;
    this.autoScale = v;
    this.dirty = true;
    this.notify();
  }

  /**
   * Auto quality: over each stretch of 30 played frames, step the resolution down if frames came
   * slower than about 38 a second, and back up after three stretches faster than about 54.
   */
  private measure(dt: number) {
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
    if (average > 1 / 38 && this.autoScale > 0.36) {
      m.fast = 0;
      this.setAutoScale(Math.max(0.35, this.autoScale * 0.82));
    } else if (average < 1 / 54 && this.autoScale < 1) {
      if (++m.fast >= 3) {
        m.fast = 0;
        this.setAutoScale(Math.min(1, this.autoScale * 1.12));
      }
    } else m.fast = 0;
  }
}

export const stage = new Stage();
