import { hexToRgb, oklabToRgb, rgbToHex, rgbToOklab } from './color';
import { createNoise, type Noise } from './noise';
import { hashString } from './rng';
import type { Generator, Layer, ParamDef, ParamSchema, ParamValue, ParamValues, Vec2 } from './types';

/* ===================================================================== data */

export type Ease = 'linear' | 'in' | 'out' | 'inOut' | 'hold' | 'back' | 'elastic' | 'bounce';

export const EASES: { value: Ease; label: string }[] = [
  { value: 'inOut', label: 'Smooth' },
  { value: 'linear', label: 'Linear' },
  { value: 'in', label: 'Ease in' },
  { value: 'out', label: 'Ease out' },
  { value: 'back', label: 'Overshoot' },
  { value: 'elastic', label: 'Elastic' },
  { value: 'bounce', label: 'Bounce' },
  { value: 'hold', label: 'Hold' },
];

export interface Keyframe {
  /** Seconds into the animation. */
  t: number;
  value: ParamValue;
  /** How the value travels from this keyframe to the next. */
  ease: Ease;
}

export type ModSource =
  | 'lfo'
  | 'random'
  | 'pointerX'
  | 'pointerY'
  | 'proximity'
  | 'pointerSpeed'
  | 'magnetX'
  | 'magnetY'
  | 'scroll'
  | 'audio'
  | 'click'
  | 'dragX'
  | 'dragY';

export const MOD_SOURCES: { value: ModSource; label: string; hint: string; loops: boolean }[] = [
  { value: 'lfo', label: 'Wave', hint: 'Swings back and forth a whole number of times per loop.', loops: true },
  { value: 'random', label: 'Random drift', hint: 'Wanders smoothly and comes back to where it started at the loop point.', loops: true },
  { value: 'pointerX', label: 'Pointer left–right', hint: 'Follows the pointer across the canvas.', loops: false },
  { value: 'pointerY', label: 'Pointer up–down', hint: 'Follows the pointer up and down the canvas.', loops: false },
  { value: 'proximity', label: 'Pointer closeness', hint: 'Grows as the pointer comes near the middle.', loops: false },
  { value: 'pointerSpeed', label: 'Pointer speed', hint: 'Grows while the pointer moves fast.', loops: false },
  { value: 'magnetX', label: 'Magnet left–right', hint: 'Pulled toward the pointer only when it comes close.', loops: false },
  { value: 'magnetY', label: 'Magnet up–down', hint: 'Pulled toward the pointer only when it comes close.', loops: false },
  { value: 'scroll', label: 'Scroll', hint: 'Follows how far the page is scrolled.', loops: false },
  { value: 'audio', label: 'Audio', hint: 'Follows the loudness of the music or microphone.', loops: false },
  { value: 'click', label: 'Click pulse', hint: 'Jumps on every click and settles again.', loops: false },
  { value: 'dragX', label: 'Drag left–right', hint: 'Moves with dragging on the canvas.', loops: false },
  { value: 'dragY', label: 'Drag up–down', hint: 'Moves with dragging on the canvas.', loops: false },
];

export interface Modulator {
  source: ModSource;
  /** How far the signal moves the value, as a fraction of the control's range (−1..1). */
  amount: number;
  /** Wave and drift: whole cycles per loop, so the loop stays seamless. */
  cycles?: number;
  /** Wave: shape. */
  shape?: 'sine' | 'triangle' | 'square' | 'saw';
  /** Wave: where in its cycle it starts, 0..1. */
  offset?: number;
  /** Audio: which part of the sound. */
  band?: 'level' | 'bass' | 'mid' | 'treble';
  /** 0 follows instantly; higher values follow softly, like a spring. */
  smoothing?: number;
  /** 0..1: how much the spring overshoots and wobbles. */
  bounce?: number;
}

export interface ParamMotion {
  keyframes?: Keyframe[];
  modulators?: Modulator[];
}

/** Keyed by parameter name, or `tf:<name>` for the shared layer controls. */
export type LayerMotion = Record<string, ParamMotion>;

/* ============================================================ layer controls */

/**
 * Controls every layer has, applied when the layer is composited. They let one behaviour (follow
 * the pointer, parallax, ripple on click…) work on any style.
 */
export const TRANSFORM_PARAMS: ParamSchema = {
  x: { type: 'float', label: 'Move across', group: 'shape', hint: 'Fraction of the width.', default: 0, min: -1, max: 1, step: 0.005 },
  y: { type: 'float', label: 'Move down', group: 'shape', hint: 'Fraction of the height.', default: 0, min: -1, max: 1, step: 0.005 },
  scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.1, max: 4, step: 0.01 },
  rotate: { type: 'angle', label: 'Rotate', group: 'shape', default: 0 },
  tiltX: { type: 'float', label: 'Tilt sideways', group: 'shape', hint: 'Turns the layer in 3D, like a card.', default: 0, min: -1, max: 1, step: 0.005 },
  tiltY: { type: 'float', label: 'Tilt forward', group: 'shape', hint: 'Turns the layer in 3D, like a card.', default: 0, min: -1, max: 1, step: 0.005 },
  hue: { type: 'angle', label: 'Hue shift', group: 'color', default: 0 },
  warp: { type: 'float', label: 'Warp', group: 'distort', hint: 'Bends the layer with flowing noise.', default: 0, min: 0, max: 1, step: 0.005 },
  push: { type: 'float', label: 'Push from pointer', group: 'distort', hint: 'Positive pushes the picture away from the pointer, negative pulls it in.', default: 0, min: -1, max: 1, step: 0.005 },
  reach: { type: 'float', label: 'Pointer reach', group: 'distort', hint: 'How far around the pointer the push reaches.', default: 0.25, min: 0.05, max: 1, step: 0.005 },
  ripple: { type: 'float', label: 'Ripple', group: 'distort', hint: 'Rings spreading from the last click (or the pointer).', default: 0, min: 0, max: 1, step: 0.005 },
};

export const TRANSFORM_KEYS = Object.keys(TRANSFORM_PARAMS);
export const tfKey = (name: string) => `tf:${name}`;

export interface LayerTransform {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  tiltX: number;
  tiltY: number;
  hue: number;
  warp: number;
  push: number;
  reach: number;
  ripple: number;
}

export const IDENTITY: LayerTransform = { x: 0, y: 0, scale: 1, rotate: 0, tiltX: 0, tiltY: 0, hue: 0, warp: 0, push: 0, reach: 0.25, ripple: 0 };

export function isIdentity(t: LayerTransform): boolean {
  return t.x === 0 && t.y === 0 && t.scale === 1 && t.rotate % 360 === 0 && t.tiltX === 0 && t.tiltY === 0 && t.hue % 360 === 0 && t.warp === 0 && t.push === 0 && t.ripple === 0;
}

/** True when the layer moves or distorts as a whole, so it cannot be exported in tiles. */
export function hasLayerTransform(layer: Layer): boolean {
  const t = layer.transform ?? {};
  for (const k of TRANSFORM_KEYS) if (t[k] !== undefined && t[k] !== (TRANSFORM_PARAMS[k].default as number)) return true;
  return Object.keys(layer.motion ?? {}).some((k) => k.startsWith('tf:') && hasMotion(layer.motion![k]));
}

export const hasMotion = (m: ParamMotion | undefined) => !!m && ((m.keyframes?.length ?? 0) > 0 || (m.modulators?.length ?? 0) > 0);

/* =================================================================== inputs */

export interface Signals {
  /** 0..1 from the top-left. */
  pointer: Vec2;
  /** 0..1: how fast the pointer is moving. */
  pointerSpeed: number;
  /** Pointer movement per second, in canvas fractions. */
  pointerVelocity: Vec2;
  /** 0..1 */
  scroll: number;
  audio: { level: number; bass: number; mid: number; treble: number };
  /** The most recent click: artwork time and position. */
  click: { time: number; pos: Vec2 } | null;
  /** Accumulated drag offset, −1..1 per axis (fraction of the canvas). */
  drag: Vec2;
}

export interface InputProvider {
  /** Signals at artwork time `t` (seconds). */
  at(t: number): Signals;
  /**
   * Live inputs come from a person and cannot be replayed, so smoothing keeps state from frame to
   * frame. Simulated inputs are replayed exactly, so smoothing is recomputed and stays repeatable.
   */
  live: boolean;
}

const fract = (v: number) => v - Math.floor(v);

/**
 * Inputs that act out a person using the piece: the pointer wanders in a loop, the page scrolls down
 * and back, music beats, and the canvas is clicked and dragged a few times. Every signal repeats
 * with the loop. Thumbnails, QA and exports use this so they are repeatable.
 */
export function simulatedInputs(duration: number): InputProvider {
  const d = Math.max(0.001, duration);
  const pointerAt = (t: number): Vec2 => {
    const a = (Math.PI * 2 * t) / d;
    return [0.5 + 0.32 * Math.sin(a + 0.4) + 0.06 * Math.sin(3 * a), 0.5 + 0.26 * Math.sin(2 * a) + 0.05 * Math.cos(5 * a)];
  };
  const beats = Math.max(1, Math.round(2 * d));
  const clicks = Math.max(1, Math.round(d / 2.5));
  return {
    live: false,
    at(t) {
      const p = pointerAt(t);
      const q = pointerAt(t - 1 / 30);
      const speed = Math.min(1, Math.hypot(p[0] - q[0], p[1] - q[1]) * 30 * 1.2);
      const ph = fract(t / d);
      const beat = fract(ph * beats);
      const bass = Math.exp(-beat * 9);
      const hat = Math.exp(-fract(beat * 2) * 18) * 0.6;
      const mid = 0.35 + 0.25 * Math.sin(Math.PI * 2 * ph * 3);
      const lastClick = Math.floor(ph * clicks) / clicks;
      const clickPos: Vec2 = pointerAt(lastClick * d);
      const da = Math.PI * 2 * ph;
      return {
        pointer: p,
        pointerSpeed: speed,
        pointerVelocity: [(p[0] - q[0]) * 30, (p[1] - q[1]) * 30],
        scroll: ph < 0.5 ? ph * 2 : 2 - ph * 2,
        audio: { level: Math.min(1, 0.55 * bass + 0.25 * mid + 0.2 * hat), bass, mid, treble: hat },
        click: { time: t - (ph - lastClick) * d, pos: clickPos },
        drag: [0.35 * Math.sin(da), 0.25 * Math.sin(2 * da)],
      };
    },
  };
}

/* ================================================================= keyframes */

export function ease(kind: Ease, x: number): number {
  const t = Math.min(1, Math.max(0, x));
  switch (kind) {
    case 'linear':
      return t;
    case 'in':
      return t * t * t;
    case 'out':
      return 1 - (1 - t) ** 3;
    case 'inOut':
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case 'hold':
      return t < 1 ? 0 : 1;
    case 'back': {
      const c = 1.70158 * 1.2;
      return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
    }
    case 'elastic':
      return t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    case 'bounce': {
      const n = 7.5625;
      const d = 2.75;
      let u = t;
      if (u < 1 / d) return n * u * u;
      if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
      if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
      return n * (u -= 2.625 / d) * u + 0.984375;
    }
  }
}

function mixValue(def: ParamDef, a: ParamValue, b: ParamValue, f: number): ParamValue {
  switch (def.type) {
    case 'float':
    case 'angle':
      return (a as number) + ((b as number) - (a as number)) * f;
    case 'int':
      return Math.round((a as number) + ((b as number) - (a as number)) * f);
    case 'color': {
      const x = rgbToOklab(hexToRgb(a as string));
      const y = rgbToOklab(hexToRgb(b as string));
      return rgbToHex(oklabToRgb([x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f]));
    }
    case 'point': {
      const p = a as Vec2;
      const q = b as Vec2;
      return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
    }
    case 'points': {
      const p = a as Vec2[];
      const q = b as Vec2[];
      if (p.length !== q.length) return f < 0.5 ? p : q;
      return p.map((v, i) => [v[0] + (q[i][0] - v[0]) * f, v[1] + (q[i][1] - v[1]) * f] as Vec2);
    }
    default:
      // Choices and switches change at the keyframe.
      return f < 1 ? a : b;
  }
}

/** The keyframed value at time `t`, or `undefined` if there are no keyframes. */
export function keyframeValue(def: ParamDef, keyframes: Keyframe[] | undefined, t: number): ParamValue | undefined {
  if (!keyframes?.length) return undefined;
  const ks = [...keyframes].sort((a, b) => a.t - b.t);
  if (t <= ks[0].t) return ks[0].value;
  const last = ks[ks.length - 1];
  if (t >= last.t) return last.value;
  let i = 0;
  while (i < ks.length - 2 && t >= ks[i + 1].t) i++;
  const a = ks[i];
  const b = ks[i + 1];
  const span = b.t - a.t;
  return mixValue(def, a.value, b.value, ease(a.ease, span > 1e-6 ? (t - a.t) / span : 1));
}

/* ================================================================= modulators */

function wave(shape: Modulator['shape'], x: number): number {
  const f = fract(x);
  switch (shape) {
    case 'triangle':
      return 1 - 4 * Math.abs(f - 0.5);
    case 'square':
      return f < 0.5 ? 1 : -1;
    case 'saw':
      return 2 * f - 1;
    default:
      return Math.sin(Math.PI * 2 * f);
  }
}

/** The raw signal of a modulator at time `t`: −1..1 for wave, drift and positions; 0..1 for the rest. */
export function rawSignal(mod: Modulator, s: Signals, t: number, duration: number, noise: Noise, salt: number): number {
  const phase = t / Math.max(0.001, duration);
  const cycles = Math.max(1, Math.round(mod.cycles ?? 1));
  switch (mod.source) {
    case 'lfo':
      return wave(mod.shape, cycles * phase + (mod.offset ?? 0));
    case 'random':
      return Math.max(-1, Math.min(1, 1.6 * noise.loop2(salt * 0.731, 0.37, phase, cycles * 1.5)));
    case 'pointerX':
      return (s.pointer[0] - 0.5) * 2;
    case 'pointerY':
      return (s.pointer[1] - 0.5) * 2;
    case 'proximity':
      return Math.max(0, 1 - Math.hypot(s.pointer[0] - 0.5, s.pointer[1] - 0.5) * 2.4);
    case 'pointerSpeed':
      return s.pointerSpeed;
    case 'magnetX':
    case 'magnetY': {
      const dx = s.pointer[0] - 0.5;
      const dy = s.pointer[1] - 0.5;
      const near = Math.max(0, 1 - Math.hypot(dx, dy) / 0.35);
      return (mod.source === 'magnetX' ? dx : dy) * 2 * near * near;
    }
    case 'scroll':
      return s.scroll;
    case 'audio':
      return s.audio[mod.band ?? 'level'];
    case 'click':
      return s.click && t >= s.click.time ? Math.exp(-(t - s.click.time) * 3.5) : 0;
    case 'dragX':
      return s.drag[0];
    case 'dragY':
      return s.drag[1];
  }
}

interface Spring {
  value: number;
  velocity: number;
  t: number;
}

function springParams(mod: Modulator) {
  const smooth = Math.min(1, Math.max(0, mod.smoothing ?? 0));
  const omega = 30 * (1 - smooth) ** 2 + 2.2;
  const zeta = 1 - 0.85 * Math.min(1, Math.max(0, mod.bounce ?? 0));
  return { omega, zeta };
}

function springStep(s: Spring, target: number, dt: number, omega: number, zeta: number) {
  // Semi-implicit Euler for a damped spring pulled toward `target`.
  const acc = omega * omega * (target - s.value) - 2 * zeta * omega * s.velocity;
  s.velocity += acc * dt;
  s.value += s.velocity * dt;
}

const SPRING_DT = 1 / 120;
const SPRING_WINDOW = 4;

/** State kept between frames for live, smoothed modulators. One per engine. */
export class MotionState {
  springs = new Map<string, Spring>();
  clear() {
    this.springs.clear();
  }
}

/* ================================================================== resolve */

export interface MotionContext {
  time: number;
  duration: number;
  inputs: InputProvider;
  /** Needed for live smoothing; offline smoothing is recomputed from the inputs. */
  state?: MotionState;
  /** Wall-clock seconds, for live smoothing: springs keep settling while playback is paused. */
  wall?: number;
}

function applyModulators(def: ParamDef, base: number, mods: Modulator[], ctx: MotionContext, noise: Noise, key: string, signalsNow: Signals): number {
  const range = def.type === 'angle' ? 360 : def.type === 'float' || def.type === 'int' ? def.max - def.min : 1;
  let value = base;
  mods.forEach((mod, i) => {
    const salt = hashString(`${key}:${i}`) % 997;
    let signal: number;
    if (!mod.smoothing && !mod.bounce) {
      signal = rawSignal(mod, signalsNow, ctx.time, ctx.duration, noise, salt);
    } else {
      const { omega, zeta } = springParams(mod);
      if (ctx.inputs.live && ctx.state) {
        const id = `${key}:${i}`;
        const now = ctx.wall ?? ctx.time;
        const target = rawSignal(mod, signalsNow, ctx.time, ctx.duration, noise, salt);
        let s = ctx.state.springs.get(id);
        if (!s || now < s.t || now - s.t > 1) {
          s = { value: target, velocity: 0, t: now };
          ctx.state.springs.set(id, s);
        }
        const steps = Math.min(240, Math.floor((now - s.t) / SPRING_DT));
        for (let k = 0; k < steps; k++) springStep(s, target, SPRING_DT, omega, zeta);
        s.t += steps * SPRING_DT;
        signal = s.value;
      } else {
        // Replay the recent past from rest, so the same time always gives the same value. Offline
        // inputs repeat with the loop and are defined before 0, so the window may start before the
        // loop does: the start of the loop then carries the motion leading into it, and joins up
        // with the end.
        const t0 = ctx.time - SPRING_WINDOW;
        const s: Spring = { value: rawSignal(mod, ctx.inputs.at(t0), t0, ctx.duration, noise, salt), velocity: 0, t: t0 };
        const steps = Math.round((ctx.time - t0) / SPRING_DT);
        for (let k = 1; k <= steps; k++) {
          const tk = t0 + k * SPRING_DT;
          springStep(s, rawSignal(mod, ctx.inputs.at(tk), tk, ctx.duration, noise, salt), SPRING_DT, omega, zeta);
        }
        signal = s.value;
      }
    }
    value += mod.amount * signal * range;
  });
  if (def.type === 'float' || def.type === 'int') value = Math.min(def.max, Math.max(def.min, value));
  if (def.type === 'int') value = Math.round(value);
  return value;
}

const noiseCache = new Map<number, Noise>();
function noiseFor(seed: number): Noise {
  let n = noiseCache.get(seed);
  if (!n) {
    if (noiseCache.size > 64) noiseCache.clear();
    n = createNoise(seed || 1);
    noiseCache.set(seed, n);
  }
  return n;
}

/** Apply keyframes and modulators to one value. */
export function animateValue(def: ParamDef, base: ParamValue, motion: ParamMotion | undefined, ctx: MotionContext, seed: number, key: string, signals: Signals): ParamValue {
  if (!motion) return base;
  // Past the end of the loop (a crossfaded video export renders a little beyond it) keyframes repeat.
  const kt = ctx.time > ctx.duration ? ctx.time % ctx.duration : ctx.time;
  let value = keyframeValue(def, motion.keyframes, kt) ?? base;
  if (motion.modulators?.length && (def.type === 'float' || def.type === 'int' || def.type === 'angle')) {
    value = applyModulators(def, value as number, motion.modulators, ctx, noiseFor(seed), key, signals);
  }
  return value;
}

/** A layer's parameters at a moment in time, with keyframes and modulators applied. */
export function animateParams(layer: Layer, gen: Generator, base: ParamValues, ctx: MotionContext, signals: Signals): ParamValues {
  if (!layer.motion) return base;
  let out: ParamValues | null = null;
  for (const [name, def] of Object.entries(gen.params)) {
    const m = layer.motion[name];
    if (!hasMotion(m) || def.animatable === false) continue;
    const v = animateValue(def, base[name] ?? def.default, m, ctx, layer.seed, `${layer.id}:${name}`, signals);
    if (v !== base[name]) (out ??= { ...base })[name] = v;
  }
  return out ?? base;
}

/** A layer's shared controls at a moment in time. */
export function animateTransform(layer: Layer, ctx: MotionContext, signals: Signals): LayerTransform {
  const out = { ...IDENTITY } as unknown as Record<string, number>;
  for (const key of TRANSFORM_KEYS) {
    const def = TRANSFORM_PARAMS[key];
    const base = (layer.transform?.[key] as number | undefined) ?? (def.default as number);
    out[key] = animateValue(def, base, layer.motion?.[tfKey(key)], ctx, layer.seed, `${layer.id}:tf:${key}`, signals) as number;
  }
  return out as unknown as LayerTransform;
}

/**
 * Whether every motion on the layer repeats with the loop (so the exported loop is seamless).
 * With `simulated`, input-driven motion counts as looping: the simulated pointer, scroll, sound,
 * clicks and drags all repeat with the loop, and offline springs replay a fixed window of them.
 */
export function motionLoops(layer: Layer, duration: number, opts: { simulated?: boolean } = {}): boolean {
  for (const m of Object.values(layer.motion ?? {})) {
    if (!opts.simulated) {
      for (const mod of m.modulators ?? []) if (!MOD_SOURCES.find((s) => s.value === mod.source)?.loops || mod.smoothing || mod.bounce) return false;
    }
    const ks = m.keyframes ?? [];
    if (ks.length > 1) {
      // Keyframes hold their first value before the first and their last after the last, so the
      // loop joins up when those match and none lies outside the loop.
      const sorted = [...ks].sort((a, b) => a.t - b.t);
      if (sorted[0].t < -1e-3 || sorted[sorted.length - 1].t > duration + 1e-3) return false;
      if (JSON.stringify(sorted[0].value) !== JSON.stringify(sorted[sorted.length - 1].value)) return false;
    }
  }
  return true;
}
