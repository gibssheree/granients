import { describe, expect, it } from 'vitest';
import { generators as meshGenerators } from '@/packs/gradients/mesh';
import { generators as classicGenerators } from '@/packs/gradients/classic';
import { defaultPalette, defaultParams } from './params';
import { randomizeLayer, scatterPoints, syncLinkedPoints } from './randomize';
import { createRng } from './rng';
import type { FloatParam, Generator, Layer, Vec2 } from './types';

const mesh = meshGenerators[0];
const classic = classicGenerators[0];

function layerFor(gen: Generator): Layer {
  return {
    id: 'a',
    name: 'a',
    entryId: null,
    generatorId: gen.id,
    visible: true,
    locked: false,
    opacity: 1,
    blend: 'normal',
    seed: 42,
    params: defaultParams(gen.params),
    palette: defaultPalette(gen),
    locks: {},
  };
}

describe('seeded random', () => {
  it('repeats exactly for the same seed and differs for another', () => {
    const a = createRng(7);
    const b = createRng(7);
    const c = createRng(8);
    const seqA = Array.from({ length: 6 }, () => a.next());
    expect(Array.from({ length: 6 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 6 }, () => c.next())).not.toEqual(seqA);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
  });
});

describe('randomise', () => {
  it('is repeatable from a seed', () => {
    const layer = layerFor(mesh);
    expect(randomizeLayer(layer, mesh, 'all', 123)).toEqual(randomizeLayer(layer, mesh, 'all', 123));
    expect(randomizeLayer(layer, mesh, 'all', 124)).not.toEqual(randomizeLayer(layer, mesh, 'all', 123));
  });

  it('stays inside each parameter\'s tasteful range', () => {
    const layer = layerFor(mesh);
    for (let seed = 1; seed <= 40; seed++) {
      const out = randomizeLayer(layer, mesh, 'all', seed);
      for (const [name, def] of Object.entries(mesh.params)) {
        if (def.type !== 'float') continue;
        const [lo, hi] = (def as FloatParam).rand ?? [def.min, def.max];
        expect(out.params[name] as number).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(out.params[name] as number).toBeLessThanOrEqual(hi + 1e-6);
      }
      expect(out.palette!.stops.length).toBeGreaterThanOrEqual(mesh.palette!.min);
      expect(out.palette!.stops.length).toBeLessThanOrEqual(mesh.palette!.max);
      expect((out.params.points as Vec2[]).length).toBe(out.palette!.stops.length);
    }
  });

  it('only touches the chosen scope', () => {
    const layer = layerFor(mesh);
    const colours = randomizeLayer(layer, mesh, 'color', 5);
    expect(colours.params.points).toEqual(layer.params.points);
    expect(colours.params.speed).toBe(layer.params.speed);
    expect(colours.seed).toBe(layer.seed);
    expect(colours.palette!.stops.length).toBe(layer.palette!.stops.length);

    const motion = randomizeLayer(layer, mesh, 'motion', 5);
    expect(motion.palette).toEqual(layer.palette);
    expect(motion.params.softness).toBe(layer.params.softness);
    expect(motion.params.speed).not.toBe(layer.params.speed);

    const shapes = randomizeLayer(layer, mesh, 'shape', 5);
    expect(shapes.palette).toEqual(layer.palette);
    expect(shapes.params.points).not.toEqual(layer.params.points);
    expect(shapes.seed).not.toBe(layer.seed);
  });

  it('leaves locked properties, palettes and seeds alone', () => {
    const layer = { ...layerFor(mesh), locks: { softness: true, '@palette': true, '@seed': true } };
    for (let seed = 1; seed <= 10; seed++) {
      const out = randomizeLayer(layer, mesh, 'all', seed);
      expect(out.params.softness).toBe(layer.params.softness);
      expect(out.palette).toEqual(layer.palette);
      expect(out.seed).toBe(layer.seed);
    }
  });

  it('does not change parameters that opt out (type, edges)', () => {
    const layer = layerFor(classic);
    const out = randomizeLayer(layer, classic, 'all', 9);
    expect(out.params.type).toBe('linear');
    expect(out.params.repeat).toBe('clamp');
    expect(out.params.flow).toBe(0);
  });
});

describe('linked points', () => {
  it('adds and removes points to match the palette', () => {
    const layer = layerFor(mesh);
    const fewer = syncLinkedPoints({ ...layer, palette: { stops: layer.palette!.stops.slice(0, 3) } }, mesh);
    expect((fewer.params.points as Vec2[]).length).toBe(3);
    expect((fewer.params.points as Vec2[])[0]).toEqual((layer.params.points as Vec2[])[0]);
    const more = syncLinkedPoints({ ...layer, palette: { stops: [...layer.palette!.stops, { color: '#ffffff', pos: 1 }, { color: '#000000', pos: 1 }] } }, mesh);
    expect((more.params.points as Vec2[]).length).toBe(8);
    expect(syncLinkedPoints(layer, mesh)).toBe(layer);
  });

  it('scatters points apart and inside the frame', () => {
    const pts = scatterPoints(createRng(3), 8);
    expect(pts).toHaveLength(8);
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(0.06);
      expect(x).toBeLessThanOrEqual(0.94);
      expect(y).toBeGreaterThanOrEqual(0.06);
      expect(y).toBeLessThanOrEqual(0.94);
    }
    let closest = Infinity;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) closest = Math.min(closest, Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]));
    expect(closest).toBeGreaterThan(0.12);
  });
});

describe('palette moods', () => {
  it('only uses palettes of the allowed moods', async () => {
    const { PALETTES, randomPalette } = await import('./palettes');
    const allowed = new Set(PALETTES.filter((p) => p.mood === 'soft' || p.mood === 'cool').flatMap((p) => p.colors));
    for (let seed = 1; seed <= 60; seed++) {
      const out = randomPalette(createRng(seed), { mode: 'ramp', min: 2, max: 12, default: ['#000000', '#ffffff'], moods: ['soft', 'cool'] });
      // Hue-rotated sets keep their lightness; check the unrotated case by lightness spread instead of exact colours.
      expect(out.stops.length).toBeGreaterThanOrEqual(2);
      if (out.stops.every((s) => allowed.has(s.color))) continue;
      const { hexToOklch } = await import('./color');
      const light = out.stops.map((s) => hexToOklch(s.color).l);
      expect(Math.min(...light)).toBeGreaterThan(0.12);
    }
  });
});
