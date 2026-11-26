import { describe, expect, it } from 'vitest';
import {
  IDENTITY,
  animateTransform,
  animateValue,
  ease,
  isIdentity,
  keyframeValue,
  motionLoops,
  rawSignal,
  simulatedInputs,
  type MotionContext,
} from './motion';
import { createNoise } from './noise';
import type { FloatParam, Layer } from './types';

const float: FloatParam = { type: 'float', label: 'x', group: 'shape', default: 0, min: 0, max: 10 };
const layer = (patch: Partial<Layer> = {}): Layer => ({
  id: 'l',
  name: 'l',
  entryId: null,
  generatorId: 'g',
  visible: true,
  locked: false,
  opacity: 1,
  blend: 'normal',
  seed: 7,
  params: {},
  palette: null,
  locks: {},
  ...patch,
});

describe('easing', () => {
  it('starts at 0 and ends at 1 for every curve', () => {
    for (const kind of ['linear', 'in', 'out', 'inOut', 'back', 'elastic', 'bounce'] as const) {
      expect(ease(kind, 0)).toBeCloseTo(0, 6);
      expect(ease(kind, 1)).toBeCloseTo(1, 6);
    }
    expect(ease('hold', 0.99)).toBe(0);
    expect(ease('back', 0.8)).toBeGreaterThan(1);
  });
});

describe('keyframes', () => {
  it('holds before the first and after the last, and eases between', () => {
    const ks = [
      { t: 2, value: 10, ease: 'linear' as const },
      { t: 1, value: 0, ease: 'linear' as const },
    ];
    expect(keyframeValue(float, ks, 0)).toBe(0);
    expect(keyframeValue(float, ks, 1.5)).toBeCloseTo(5);
    expect(keyframeValue(float, ks, 9)).toBe(10);
    expect(keyframeValue(float, undefined, 1)).toBeUndefined();
  });

  it('blends colours through OKLab and points component-wise', () => {
    const color = { type: 'color' as const, label: 'c', group: 'color' as const, default: '#000000' };
    expect(keyframeValue(color, [{ t: 0, value: '#ff0000', ease: 'linear' }, { t: 1, value: '#0000ff', ease: 'linear' }], 0.5)).toMatch(/^#[0-9a-f]{6}$/);
    const point = { type: 'point' as const, label: 'p', group: 'shape' as const, default: [0, 0] as [number, number] };
    expect(keyframeValue(point, [{ t: 0, value: [0, 0], ease: 'linear' }, { t: 2, value: [1, 0.5], ease: 'linear' }], 1)).toEqual([0.5, 0.25]);
  });
});

describe('motion sources', () => {
  const noise = createNoise(3);
  const sim = simulatedInputs(10);

  it('waves and drift return to their start at the loop point', () => {
    for (const mod of [{ source: 'lfo' as const, amount: 1, cycles: 3, shape: 'triangle' as const }, { source: 'random' as const, amount: 1, cycles: 2 }]) {
      expect(rawSignal(mod, sim.at(0), 0, 10, noise, 5)).toBeCloseTo(rawSignal(mod, sim.at(10), 10, 10, noise, 5), 6);
      expect(Math.abs(rawSignal(mod, sim.at(3), 3, 10, noise, 5))).toBeLessThanOrEqual(1);
    }
  });

  it('simulated inputs repeat with the loop and stay in range', () => {
    const a = sim.at(1.3);
    const b = sim.at(11.3);
    expect(b.pointer[0]).toBeCloseTo(a.pointer[0], 6);
    expect(b.scroll).toBeCloseTo(a.scroll, 6);
    for (let t = 0; t < 10; t += 0.37) {
      const s = sim.at(t);
      expect(s.scroll).toBeGreaterThanOrEqual(0);
      expect(s.scroll).toBeLessThanOrEqual(1);
      expect(s.audio.level).toBeLessThanOrEqual(1);
      expect(s.click!.time).toBeLessThanOrEqual(t + 1e-9);
    }
  });
});

describe('layer controls', () => {
  const ctx = (time: number): MotionContext => ({ time, duration: 10, inputs: simulatedInputs(10) });

  it('stay at identity without motion', () => {
    const t = animateTransform(layer(), ctx(2), simulatedInputs(10).at(2));
    expect(t).toEqual(IDENTITY);
    expect(isIdentity(t)).toBe(true);
  });

  it('apply waves within range, and smoothed motion is repeatable', () => {
    const l = layer({
      transform: { scale: 1.2 },
      motion: {
        'tf:x': { modulators: [{ source: 'lfo', amount: 0.1, cycles: 1 }] },
        'tf:y': { modulators: [{ source: 'pointerY', amount: 0.2, smoothing: 0.7, bounce: 0.4 }] },
      },
    });
    const s = simulatedInputs(10).at(2.5);
    const a = animateTransform(l, ctx(2.5), s);
    const b = animateTransform(l, ctx(2.5), s);
    expect(a.scale).toBe(1.2);
    expect(Math.abs(a.x)).toBeLessThanOrEqual(0.2 + 1e-9);
    expect(a.y).toBe(b.y);
    expect(isIdentity(a)).toBe(false);
  });

  it('know which motion loops seamlessly', () => {
    expect(motionLoops(layer({ motion: { 'tf:x': { modulators: [{ source: 'lfo', amount: 0.1 }] } } }), 10)).toBe(true);
    expect(motionLoops(layer({ motion: { 'tf:x': { modulators: [{ source: 'pointerX', amount: 0.1 }] } } }), 10)).toBe(false);
    expect(motionLoops(layer({ motion: { x: { keyframes: [{ t: 0, value: 1, ease: 'linear' }, { t: 10, value: 1, ease: 'linear' }] } } }), 10)).toBe(true);
    expect(motionLoops(layer({ motion: { x: { keyframes: [{ t: 0, value: 1, ease: 'linear' }, { t: 5, value: 2, ease: 'linear' }] } } }), 10)).toBe(false);
    // Keyframes inside the loop that start and end on the same value join up.
    expect(motionLoops(layer({ motion: { x: { keyframes: [{ t: 2, value: 1, ease: 'linear' }, { t: 5, value: 2, ease: 'linear' }, { t: 8, value: 1, ease: 'linear' }] } } }), 10)).toBe(true);
    expect(motionLoops(layer({ motion: { x: { keyframes: [{ t: 0, value: 1, ease: 'linear' }, { t: 12, value: 1, ease: 'linear' }] } } }), 10)).toBe(false);
    // With the simulated inputs used by exports, input-driven motion repeats with the loop.
    expect(motionLoops(layer({ motion: { 'tf:x': { modulators: [{ source: 'pointerX', amount: 0.1, smoothing: 0.6 }] } } }), 10, { simulated: true })).toBe(true);
  });

  it('repeat keyframes past the end of the loop', () => {
    const motion = { keyframes: [{ t: 0, value: 0, ease: 'linear' as const }, { t: 10, value: 10, ease: 'linear' as const }] };
    const inputs = simulatedInputs(10);
    const at = (time: number) => animateValue(float, 0, motion, { time, duration: 10, inputs }, 1, 'k', inputs.at(time));
    expect(at(3)).toBeCloseTo(3);
    expect(at(13)).toBeCloseTo(3);
  });

  it('smoothed input-driven motion joins up at the loop point in exports', () => {
    const inputs = simulatedInputs(10);
    const motion = { modulators: [{ source: 'pointerX' as const, amount: 0.2, smoothing: 0.6, bounce: 0.3 }] };
    const at = (time: number) => animateValue(float, 5, motion, { time, duration: 10, inputs }, 1, 'k', inputs.at(time)) as number;
    expect(at(10)).toBeCloseTo(at(0), 6);
    expect(at(13.3)).toBeCloseTo(at(3.3), 6);
  });
});
