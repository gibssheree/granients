import { randomPalette } from './palettes';
import { createRng, type Rng } from './rng';
import type { Generator, Layer, ParamGroup, ParamValues, Vec2 } from './types';

export type RandomScope = 'all' | 'color' | 'shape' | 'motion' | 'texture';

export const RANDOM_SCOPES: { value: RandomScope; label: string; hint: string }[] = [
  { value: 'all', label: 'Everything', hint: 'Colours, shapes, motion and textures' },
  { value: 'color', label: 'Colours only', hint: 'New palette, same composition' },
  { value: 'shape', label: 'Shapes only', hint: 'New arrangement, same colours' },
  { value: 'motion', label: 'Motion only', hint: 'New speeds and movement' },
  { value: 'texture', label: 'Textures only', hint: 'New grain, detail and lighting' },
];

/** Which parameter groups each scope is allowed to change. */
const SCOPE_GROUPS: Record<RandomScope, ParamGroup[] | null> = {
  all: null,
  color: ['color'],
  shape: ['shape', 'distort'],
  motion: ['motion'],
  texture: ['texture', 'light', 'render'],
};

const round = (v: number, step: number) => Math.round(v / step) * step;

/** Well-spread points: each new point is the candidate farthest from the ones already placed. */
export function scatterPoints(rng: Rng, count: number): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    let best: Vec2 = [rng.range(0.06, 0.94), rng.range(0.06, 0.94)];
    let bestDist = -1;
    for (let k = 0; k < 14; k++) {
      const c: Vec2 = [rng.range(0.06, 0.94), rng.range(0.06, 0.94)];
      let d = Infinity;
      for (const p of pts) d = Math.min(d, Math.hypot(p[0] - c[0], p[1] - c[1]));
      if (d > bestDist) {
        bestDist = d;
        best = c;
      }
    }
    pts.push([round(best[0], 0.001), round(best[1], 0.001)]);
  }
  return pts;
}

/**
 * A new version of the layer with the parameters in `scope` re-rolled from `seed`.
 * Uses each parameter's tasteful range, curated palettes, and skips anything locked.
 */
export function randomizeLayer(layer: Layer, gen: Generator, scope: RandomScope, seed: number): Layer {
  const rng = createRng(seed);
  const groups = SCOPE_GROUPS[scope];
  const allowed = (g: ParamGroup) => groups === null || groups.includes(g);
  const params: ParamValues = { ...layer.params };
  let palette = layer.palette;

  if (gen.palette && allowed('color') && !layer.locks['@palette']) {
    const linked = Object.values(gen.params).some((d) => d.type === 'points' && d.linkPalette);
    // Linked palettes keep their colour count unless shapes are being re-rolled too.
    const keep = linked && scope !== 'all' ? (layer.palette?.stops.length ?? gen.palette.default.length) : undefined;
    palette = randomPalette(rng, gen.palette, keep);
  }

  for (const [name, def] of Object.entries(gen.params)) {
    if (layer.locks[name] || !allowed(def.group)) continue;
    switch (def.type) {
      case 'float': {
        const [lo, hi] = def.rand ?? [def.min, def.max];
        if (lo === hi) params[name] = lo;
        else params[name] = Number(round(rng.range(lo, hi), def.step ?? 0.01).toFixed(4));
        break;
      }
      case 'int': {
        const [lo, hi] = def.rand ?? [def.min, def.max];
        params[name] = rng.int(lo, hi);
        break;
      }
      case 'angle':
        if (def.rand) params[name] = Math.round(rng.range(def.rand[0], def.rand[1]));
        break;
      case 'bool':
        if (def.rand !== undefined) params[name] = rng.chance(def.rand);
        break;
      case 'select':
      case 'text':
        if (def.rand?.length) params[name] = rng.pick(def.rand);
        break;
      case 'point':
        if (def.rand) params[name] = [round(rng.range(...def.rand.x), 0.001), round(rng.range(...def.rand.y), 0.001)];
        break;
      case 'points': {
        const count = def.linkPalette && palette ? palette.stops.length : (layer.params[name] as Vec2[] | undefined)?.length ?? def.default.length;
        params[name] = scatterPoints(rng, Math.min(def.max, Math.max(def.min, count)));
        break;
      }
      case 'color':
        break;
    }
  }

  const reseed = (scope === 'all' || scope === 'shape') && !layer.locks['@seed'];
  return syncLinkedPoints({ ...layer, params, palette, seed: reseed ? rng.int(1, 0x7ffffffe) : layer.seed }, gen);
}

/** Keep one point per palette colour for renderers that link the two (the mesh gradient). */
export function syncLinkedPoints(layer: Layer, gen: Generator): Layer {
  if (!layer.palette) return layer;
  let params = layer.params;
  for (const [name, def] of Object.entries(gen.params)) {
    if (def.type !== 'points' || !def.linkPalette) continue;
    const want = Math.min(def.max, Math.max(def.min, layer.palette.stops.length));
    const have = ((params[name] as Vec2[] | undefined) ?? def.default).map((p) => [p[0], p[1]] as Vec2);
    if (have.length === want) continue;
    const rng = createRng(layer.seed + want * 7919);
    while (have.length > want) have.pop();
    while (have.length < want) {
      // Put the new point where it is farthest from the existing ones.
      let best: Vec2 = [0.5, 0.5];
      let bestDist = -1;
      for (let k = 0; k < 24; k++) {
        const c: Vec2 = [rng.range(0.08, 0.92), rng.range(0.08, 0.92)];
        let d = Infinity;
        for (const p of have) d = Math.min(d, Math.hypot(p[0] - c[0], p[1] - c[1]));
        if (d > bestDist) {
          bestDist = d;
          best = c;
        }
      }
      have.push([round(best[0], 0.001), round(best[1], 0.001)]);
    }
    params = { ...params, [name]: have };
  }
  return params === layer.params ? layer : { ...layer, params };
}
