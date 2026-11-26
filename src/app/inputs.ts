import { simulatedInputs, type InputProvider, type Signals } from '@/engine/motion';
import type { Vec2 } from '@/engine/types';

export type InputMode = 'auto' | 'live' | 'simulated';

/** How long a channel stays "live" after the person last used it, in auto mode. */
const LIVE_HOLD_MS = 4000;

interface AudioBands {
  level: number;
  bass: number;
  mid: number;
  treble: number;
}

/**
 * Pointer, scroll, audio, clicks and drags from the person using the app.
 *
 * In auto mode each channel follows the person once they use it, and otherwise plays the simulated
 * version, so interactive styles stay alive in the preview without anyone touching them.
 */
class LiveInputs implements InputProvider {
  readonly live = true;
  mode: InputMode = 'auto';
  duration = 10;

  pointer: Vec2 = [0.5, 0.5];
  private velocity: Vec2 = [0, 0];
  private lastMove = { t: 0, at: 0, pos: [0.5, 0.5] as Vec2 };
  private pointerAt = -Infinity;

  scroll = 0;
  private scrollAt = -Infinity;

  private click: { time: number; pos: Vec2 } | null = null;
  private clickAt = -Infinity;

  drag: Vec2 = [0, 0];
  private dragAt = -Infinity;

  /** Live audio analysis, when a microphone or music file is playing. */
  audio: AudioBands | null = null;
  private analyser: AnalyserNode | null = null;
  private audioContext: AudioContext | null = null;
  private source: AudioNode | null = null;
  private stream: MediaStream | null = null;
  private bins: Uint8Array<ArrayBuffer> | null = null;
  audioLabel: string | null = null;
  /** The decoded music file, when one is playing, so exports can analyse it and include it. */
  music: AudioBuffer | null = null;

  /** Last time anything was touched; the preview keeps redrawing for a while so springs settle. */
  lastEvent = -Infinity;
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private version = 0;
  getVersion = () => this.version;
  private changed() {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }

  setMode(mode: InputMode) {
    this.mode = mode;
    this.lastEvent = performance.now();
    this.changed();
  }

  /** Pointer over the artwork, 0..1 from the top-left. */
  movePointer(pos: Vec2) {
    const now = performance.now();
    const dt = Math.max(1, now - this.lastMove.at) / 1000;
    if (now - this.lastMove.at < 200) {
      const vx = (pos[0] - this.lastMove.pos[0]) / dt;
      const vy = (pos[1] - this.lastMove.pos[1]) / dt;
      this.velocity = [this.velocity[0] * 0.6 + vx * 0.4, this.velocity[1] * 0.6 + vy * 0.4];
    }
    this.lastMove = { t: 0, at: now, pos };
    this.pointer = pos;
    this.pointerAt = now;
    this.lastEvent = now;
  }

  scrollBy(delta: number) {
    this.setScroll(this.scroll + delta);
  }
  setScroll(value: number) {
    this.scroll = Math.min(1, Math.max(0, value));
    this.scrollAt = performance.now();
    this.lastEvent = this.scrollAt;
    this.changed();
  }

  clickAtTime(time: number, pos: Vec2) {
    this.click = { time, pos };
    this.clickAt = performance.now();
    this.lastEvent = this.clickAt;
  }

  dragBy(dx: number, dy: number) {
    this.drag = [Math.min(1, Math.max(-1, this.drag[0] + dx)), Math.min(1, Math.max(-1, this.drag[1] + dy))];
    this.dragAt = performance.now();
    this.lastEvent = this.dragAt;
  }

  private isLive(at: number) {
    if (this.mode === 'live') return true;
    if (this.mode === 'simulated') return false;
    return performance.now() - at < LIVE_HOLD_MS;
  }

  at(t: number): Signals {
    const sim = simulatedInputs(this.duration).at(t);
    const now = performance.now();
    // The pointer is still once it stops moving.
    const moving = now - this.lastMove.at < 120;
    const velocity: Vec2 = moving ? this.velocity : [0, 0];
    const pointerLive = this.isLive(this.pointerAt);
    return {
      pointer: pointerLive ? this.pointer : sim.pointer,
      pointerVelocity: pointerLive ? velocity : sim.pointerVelocity,
      pointerSpeed: pointerLive ? Math.min(1, Math.hypot(velocity[0], velocity[1]) * 1.2) : sim.pointerSpeed,
      scroll: this.isLive(this.scrollAt) || this.mode === 'live' ? this.scroll : sim.scroll,
      audio: this.audio ?? (this.mode === 'live' ? { level: 0, bass: 0, mid: 0, treble: 0 } : sim.audio),
      click: this.isLive(this.clickAt) ? this.click : this.mode === 'live' ? this.click : sim.click,
      drag: this.isLive(this.dragAt) || this.mode === 'live' ? this.drag : sim.drag,
    };
  }

  /** Read the analyser once per frame. */
  tick() {
    if (!this.analyser || !this.bins) return;
    this.analyser.getByteFrequencyData(this.bins);
    const rate = this.audioContext!.sampleRate;
    const hz = rate / 2 / this.bins.length;
    const band = (lo: number, hi: number) => {
      let sum = 0;
      let n = 0;
      for (let i = Math.max(1, Math.floor(lo / hz)); i <= Math.min(this.bins!.length - 1, Math.ceil(hi / hz)); i++) {
        sum += this.bins![i];
        n++;
      }
      return n ? Math.min(1, sum / n / 200) : 0;
    };
    const bass = band(30, 160);
    const mid = band(160, 2000);
    const treble = band(2000, 9000);
    const prev = this.audio ?? { level: 0, bass: 0, mid: 0, treble: 0 };
    // Fast attack, slower release, like a level meter.
    const follow = (a: number, b: number) => (b > a ? b : a * 0.86 + b * 0.14);
    this.audio = {
      bass: follow(prev.bass, bass),
      mid: follow(prev.mid, mid),
      treble: follow(prev.treble, treble),
      level: follow(prev.level, Math.min(1, bass * 0.5 + mid * 0.35 + treble * 0.25)),
    };
    this.lastEvent = performance.now();
  }

  private ensureContext() {
    this.audioContext ??= new AudioContext();
    if (!this.analyser) {
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.55;
      this.bins = new Uint8Array(this.analyser.frequencyBinCount);
    }
    return this.audioContext;
  }

  async useMicrophone() {
    this.stopAudio();
    const ctx = this.ensureContext();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
    this.source = ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.analyser!);
    await ctx.resume();
    this.audioLabel = 'Microphone';
    this.changed();
  }

  async useFile(file: File) {
    this.stopAudio();
    const ctx = this.ensureContext();
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.connect(this.analyser!);
    this.analyser!.connect(ctx.destination);
    node.start();
    this.source = node;
    await ctx.resume();
    this.audioLabel = file.name;
    this.music = buffer;
    this.changed();
  }

  stopAudio() {
    if (this.source instanceof AudioBufferSourceNode) this.source.stop();
    this.source?.disconnect();
    this.source = null;
    this.analyser?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.audio = null;
    this.audioLabel = null;
    this.music = null;
    this.changed();
  }
}

export const inputs = new LiveInputs();
