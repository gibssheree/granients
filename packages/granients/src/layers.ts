import { paletteFromColors } from '@/engine/color';
import { sanitizeParams } from '@/engine/params';
import type { Entry, Layer, ParamSchema, ParamValues } from '@/engine/types';
import { getGenerator } from '@/registry';
import { layersFromEntry } from '@/state/project';

export interface BuildOptions {
  /** Layer ids are `${prefix}${index}`. */
  prefix: string;
  /** Layer i gets seed + i. */
  seed: number;
  /** Hex colours (already checked) that recolour every layer of the style that has a palette. */
  colors: string[];
  /** The `params` option. */
  params?: ParamValues;
}

/**
 * Share `params` out among a style's layers. Each name goes to the first layer whose renderer has a
 * setting by that name, clamped to that setting's range. Later layers with the same name keep their
 * own value, so a name that already reached the first layer still reaches only that one. Names no
 * layer has are ignored. Returns one set of values per layer (empty for a layer that gets none).
 */
export function shareParams(schemas: (ParamSchema | undefined)[], params: ParamValues): ParamValues[] {
  const left: ParamValues = { ...params };
  return schemas.map((schema) => {
    if (!schema) return {};
    const mine = sanitizeParams(schema, left);
    for (const name of Object.keys(schema)) delete left[name];
    return mine;
  });
}

/**
 * The layers for a style and the effects drawn on top of it. The renderers must be loaded (`ensureEntry`).
 * `colors` and `params` change the style's own layers; effects keep their own settings and colours.
 */
export function buildLayers(base: Entry, effects: Entry[], o: BuildOptions): Layer[] {
  const layers: Layer[] = [];
  const add = (entry: Entry, picture: boolean) => {
    const own = layersFromEntry(entry);
    const shared = picture && o.params ? shareParams(own.map((l) => getGenerator(l.generatorId)?.params), o.params) : [];
    own.forEach((layer, k) => {
      const i = layers.length;
      const gen = getGenerator(layer.generatorId);
      let next: Layer = { ...layer, id: `${o.prefix}${i}`, seed: o.seed + i };
      if (picture && gen?.palette && o.colors.length) {
        const { min, max } = gen.palette;
        const list = Array.from({ length: Math.min(max, Math.max(min, o.colors.length)) }, (_, j) => o.colors[j % o.colors.length]);
        next = { ...next, palette: paletteFromColors(list) };
      }
      if (shared[k] && Object.keys(shared[k]).length) next = { ...next, params: { ...next.params, ...shared[k] } };
      layers.push(next);
    });
  };
  add(base, true);
  for (const e of effects) add(e, false);
  return layers;
}
