import { paletteFromColors } from './color';
import { MAX_POINTS, type Generator, type Layer, type Palette, type ParamSchema, type ParamValues, type Vec2 } from './types';

export function defaultParams(schema: ParamSchema): ParamValues {
  const out: ParamValues = {};
  for (const [name, def] of Object.entries(schema)) {
    out[name] = def.type === 'points' ? def.default.map((p) => [p[0], p[1]] as Vec2) : def.type === 'point' ? [def.default[0], def.default[1]] : def.default;
  }
  return out;
}

export function defaultPalette(gen: Generator): Palette | null {
  return gen.palette ? paletteFromColors(gen.palette.default) : null;
}

const resolved = new WeakMap<ParamValues, { gen: Generator; values: ParamValues }>();

/**
 * The values a renderer receives: schema defaults overlaid with the layer's own values.
 * Cached on the identity of `layer.params` (the store never mutates it in place).
 * Keyframes and modulators are applied here from Phase 4.
 */
export function resolveParams(layer: Layer, gen: Generator): ParamValues {
  const hit = resolved.get(layer.params);
  if (hit && hit.gen === gen) return hit.values;
  const values = { ...defaultParams(gen.params), ...layer.params };
  resolved.set(layer.params, { gen, values });
  return values;
}

/** Clamp a value to its definition, so stored or imported projects cannot break a renderer. */
export function sanitizeParams(schema: ParamSchema, values: ParamValues): ParamValues {
  const out: ParamValues = {};
  for (const [name, def] of Object.entries(schema)) {
    const v = values[name];
    if (v === undefined) continue;
    switch (def.type) {
      case 'float':
        if (typeof v === 'number' && Number.isFinite(v)) out[name] = Math.min(def.max, Math.max(def.min, v));
        break;
      case 'int':
        if (typeof v === 'number' && Number.isFinite(v)) out[name] = Math.round(Math.min(def.max, Math.max(def.min, v)));
        break;
      case 'angle':
        if (typeof v === 'number' && Number.isFinite(v)) out[name] = v;
        break;
      case 'bool':
        if (typeof v === 'boolean') out[name] = v;
        break;
      case 'select':
        if (typeof v === 'string' && def.options.some((o) => o.value === v)) out[name] = v;
        break;
      case 'color':
        if (typeof v === 'string') out[name] = v;
        break;
      case 'text':
        if (typeof v === 'string') out[name] = v.slice(0, def.maxLength ?? 200);
        break;
      case 'point':
        if (Array.isArray(v) && typeof v[0] === 'number') out[name] = [v[0], v[1] as number];
        break;
      case 'points':
        if (Array.isArray(v) && Array.isArray(v[0])) out[name] = (v as Vec2[]).slice(0, Math.min(def.max, MAX_POINTS)).map((p) => [p[0], p[1]] as Vec2);
        break;
    }
  }
  return out;
}
