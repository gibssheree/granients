import { beforeAll, describe, expect, it } from 'vitest';
import { sanitizeParams } from '@/engine/params';
import type { Entry, Layer, ParamDef, ParamValues } from '@/engine/types';
import { allEntries, getEntry, getGenerator, loadAllRenderers } from '@/registry';
import { buildLayers, shareParams } from './layers';

const entry = (id: string): Entry => {
  const e = getEntry(id);
  if (!e) throw new Error(`no style ${id}`);
  return e;
};
const build = (id: string, params?: ParamValues, effects: string[] = []) => buildLayers(entry(id), effects.map(entry), { prefix: 't:', seed: 7, colors: [], params });
const paramsOf = (layers: Layer[]) => layers.map((l) => l.params);

beforeAll(() => loadAllRenderers(), 60_000);

describe('shareParams', () => {
  const float = (d: number): ParamDef => ({ type: 'float', label: '', group: 'shape', default: d, min: 0, max: 1 });

  it('gives each name to the first layer that has it, clamped there', () => {
    const out = shareParams([{ a: float(0), b: float(0) }, undefined, { b: float(0), c: float(0) }], { a: 0.5, b: 2, c: -1, z: 1 });
    expect(out).toEqual([{ a: 0.5, b: 1 }, {}, { c: 0 }]);
  });

  it('claims a name even when its value is not valid for that layer', () => {
    const out = shareParams([{ a: float(0) }, { a: float(0) }], { a: 'nope' });
    expect(out).toEqual([{}, {}]);
  });
});

describe('buildLayers', () => {
  it('lets params reach the grain layer of grainy-gradient', () => {
    const before = build('gradients/grainy-gradient');
    const after = build('gradients/grainy-gradient', { amount: 0.2 });
    expect(after[1].generatorId).toBe('texture.grain');
    expect(before[1].params.amount).toBe(0.55);
    expect(after[1].params.amount).toBe(0.2);
    expect(after[0].params).toEqual(before[0].params);
  });

  it('keeps a shared name on the first layer: softness goes to the mesh, not the grain', () => {
    const before = build('gradients/grainy-gradient');
    const after = build('gradients/grainy-gradient', { softness: 0.9, warp: 0.1, amount: 0.3 });
    expect(after[0].params).toMatchObject({ softness: 0.9, warp: 0.1 });
    expect(after[1].params).toEqual({ ...before[1].params, amount: 0.3 });
  });

  it('clamps each value to the range of the layer it reaches', () => {
    const { min, max } = getGenerator('texture.grain')!.params.amount as { min: number; max: number };
    expect(build('gradients/grainy-gradient', { amount: 99 })[1].params.amount).toBe(max);
    expect(build('gradients/grainy-gradient', { amount: -99 })[1].params.amount).toBe(min);
  });

  it('leaves effects alone', () => {
    const before = build('gradients/mesh-gradient', undefined, ['textures/film-grain']);
    const after = build('gradients/mesh-gradient', { amount: 0.05, softness: 0.2 }, ['textures/film-grain']);
    expect(after.length).toBe(before.length);
    expect(paramsOf(after.slice(1))).toEqual(paramsOf(before.slice(1)));
  });

  it('gives the first layer of every style exactly what it got before, and changes nothing else that worked', () => {
    // Before, params went to the first layer only.
    const oldRule = (layers: Layer[], params: ParamValues) =>
      layers.map((l, i) => (i === 0 ? { ...l.params, ...sanitizeParams(getGenerator(l.generatorId)!.params, params) } : l.params));
    const params: ParamValues = { speed: 0.3, scale: 1.7, size: 0.4, softness: 0.6, amount: 0.25, intensity: 0.8, angle: 30, background: '#123456', bogus: 3 };
    const styles = allEntries().filter((e) => e.role !== 'behaviour' && e.role !== 'effect');
    expect(styles.length).toBeGreaterThan(250);
    for (const style of styles) {
      const plain = build(style.id);
      const now = paramsOf(build(style.id, params));
      const old = oldRule(plain, params);
      expect(now[0], style.id).toEqual(old[0]);
      if (plain.length === 1) expect(now, style.id).toEqual(old);
      // Later layers change only in names that no earlier layer has.
      for (let i = 1; i < plain.length; i++) {
        const earlier = new Set(plain.slice(0, i).flatMap((l) => Object.keys(getGenerator(l.generatorId)!.params)));
        for (const name of Object.keys(now[i])) if (earlier.has(name)) expect(now[i][name], `${style.id} layer ${i} ${name}`).toEqual(plain[i].params[name]);
      }
    }
  });
});
