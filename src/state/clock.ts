/**
 * The playhead. Deliberately outside React and the document store: time changes 60 times a
 * second, so only the things that draw it (canvas, timeline) listen, by direct callback.
 */
export interface ClockSnapshot {
  playing: boolean;
  speed: number;
}

const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

class Clock {
  /** Seconds into the animation. */
  time = 0;
  private snapshot: ClockSnapshot = { playing: !reducedMotion, speed: 1 };
  private stateListeners = new Set<() => void>();
  private timeListeners = new Set<(time: number) => void>();
  /** Set whenever the time changed without playing (seek, step), so the canvas redraws. */
  dirty = true;

  get playing() {
    return this.snapshot.playing;
  }
  get speed() {
    return this.snapshot.speed;
  }

  /** For `useSyncExternalStore`: play state and speed only. */
  subscribe = (fn: () => void) => {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  };
  getSnapshot = () => this.snapshot;

  /** Called every time the playhead moves. Use it to write to the DOM directly. */
  onTime(fn: (time: number) => void) {
    this.timeListeners.add(fn);
    fn(this.time);
    return () => {
      this.timeListeners.delete(fn);
    };
  }

  private setState(patch: Partial<ClockSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.stateListeners.forEach((fn) => fn());
  }
  private emitTime() {
    this.timeListeners.forEach((fn) => fn(this.time));
  }

  play() {
    if (!this.playing) this.setState({ playing: true });
  }
  pause() {
    if (this.playing) this.setState({ playing: false });
  }
  toggle() {
    this.setState({ playing: !this.playing });
  }
  setSpeed(speed: number) {
    this.setState({ speed });
  }

  seek(time: number, duration: number) {
    this.time = Math.max(0, Math.min(duration, time));
    this.dirty = true;
    this.emitTime();
  }

  /** Move by whole frames and pause, for frame-by-frame review. */
  step(frames: number, fps: number, duration: number) {
    this.pause();
    const frame = Math.round(this.time * fps) + frames;
    const total = Math.max(1, Math.round(duration * fps));
    this.seek((((frame % total) + total) % total) / fps, duration);
  }

  /** Advance by real elapsed seconds. Returns true if the time changed. */
  advance(dt: number, duration: number, loop: boolean): boolean {
    if (!this.playing) return false;
    // A frame timestamp can be a little earlier than the last one seen, so never step backwards.
    let t = Math.max(0, this.time + Math.max(0, dt) * this.speed);
    if (t >= duration) {
      if (loop) t %= duration;
      else {
        t = duration;
        this.setState({ playing: false });
      }
    }
    this.time = t;
    this.emitTime();
    return true;
  }
}

export const clock = new Clock();

export function formatTime(seconds: number, fps: number): string {
  const s = Math.floor(seconds);
  const f = Math.floor((seconds - s) * fps + 1e-6);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(f).padStart(2, '0')}`;
}
