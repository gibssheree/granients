import { paletteFromColors } from '@/engine/color';
import { defaultPalette, defaultParams, sanitizeParams } from '@/engine/params';
import { TRANSFORM_PARAMS } from '@/engine/motion';
import { syncLinkedPoints } from '@/engine/randomize';
import { randomSeed, uid } from '@/engine/rng';
import type { Entry, Layer, LayerRecipe, Project } from '@/engine/types';
import { CATALOG_BY_ID } from '@/catalog/spec';
import { getEntry, getGenerator } from '@/registry';

export function layerFromRecipe(recipe: LayerRecipe, entryId: string | null, name: string): Layer | null {
  const gen = getGenerator(recipe.generator);
  if (!gen) return null;
  const layer: Layer = {
    id: uid('L'),
    name: recipe.name ?? name,
    entryId,
    generatorId: gen.id,
    visible: true,
    locked: false,
    opacity: recipe.opacity ?? 1,
    blend: recipe.blend ?? 'normal',
    seed: randomSeed(),
    params: { ...defaultParams(gen.params), ...sanitizeParams(gen.params, recipe.params ?? {}) },
    palette: recipe.palette ? paletteFromColors(recipe.palette) : defaultPalette(gen),
    locks: recipe.locks ? { ...recipe.locks } : {},
    code: gen.playground ? (recipe.code ?? gen.playground.template) : null,
    ...(recipe.transform ? { transform: sanitizeParams(TRANSFORM_PARAMS, recipe.transform) } : {}),
    ...(recipe.motion ? { motion: structuredClone(recipe.motion) } : {}),
  };
  return syncLinkedPoints(layer, gen);
}

export function layersFromEntry(entry: Entry): Layer[] {
  const name = CATALOG_BY_ID.get(entry.id)?.name ?? 'Layer';
  return entry.layers
    .map((recipe, i) => layerFromRecipe(recipe, entry.id, i === 0 ? name : (getGenerator(recipe.generator)?.name ?? name)))
    .filter((l): l is Layer => l !== null);
}

export function newProject(name = 'Untitled'): Project {
  const entry = getEntry('gradients/mesh-gradient');
  const now = Date.now();
  return {
    id: uid('P'),
    name,
    createdAt: now,
    updatedAt: now,
    canvas: { width: 1920, height: 1080, background: '#0b0b0d', transparent: false },
    timeline: { duration: 10, fps: 30, loop: true },
    adjust: { temperature: 0, saturation: 0, brightness: 0, contrast: 0 },
    layers: entry ? layersFromEntry(entry) : [],
  };
}

/** Make stored layers safe to use: drop layers whose renderer no longer exists, clamp values, fill in new fields. */
export function reviveLayers(raw: Layer[]): Layer[] {
  return (raw ?? []).flatMap((l) => {
    const gen = getGenerator(l.generatorId);
    if (!gen) return [];
    const layer: Layer = {
      id: l.id ?? uid('L'),
      name: l.name ?? gen.name,
      entryId: l.entryId ?? null,
      generatorId: gen.id,
      visible: l.visible ?? true,
      locked: l.locked ?? false,
      opacity: typeof l.opacity === 'number' ? l.opacity : 1,
      blend: l.blend ?? 'normal',
      seed: typeof l.seed === 'number' ? l.seed : randomSeed(),
      params: { ...defaultParams(gen.params), ...sanitizeParams(gen.params, l.params ?? {}) },
      palette: l.palette?.stops?.length ? l.palette : defaultPalette(gen),
      locks: l.locks ?? {},
      code: gen.playground ? (typeof l.code === 'string' ? l.code : gen.playground.template) : null,
      ...(l.transform ? { transform: sanitizeParams(TRANSFORM_PARAMS, l.transform) } : {}),
      ...(l.motion && typeof l.motion === 'object' ? { motion: l.motion } : {}),
    };
    return [syncLinkedPoints(layer, gen)];
  });
}

/** Make a stored project safe to use: drop layers whose renderer no longer exists, fill in new fields. */
export function reviveProject(raw: Project): Project {
  const base = newProject(raw.name);
  return {
    ...base,
    ...raw,
    canvas: { ...base.canvas, ...raw.canvas },
    timeline: { ...base.timeline, ...raw.timeline },
    adjust: { ...base.adjust, ...raw.adjust },
    layers: reviveLayers(raw.layers),
  };
}

export interface SizePreset {
  label: string;
  group: 'Ratio' | 'Screen' | 'Social' | 'Other';
  width: number;
  height: number;
}

export const SIZE_PRESETS: SizePreset[] = [
  { group: 'Ratio', label: '1:1 Square', width: 1080, height: 1080 },
  { group: 'Ratio', label: '4:5 Portrait', width: 1080, height: 1350 },
  { group: 'Ratio', label: '3:4 Portrait', width: 1080, height: 1440 },
  { group: 'Ratio', label: '9:16 Vertical', width: 1080, height: 1920 },
  { group: 'Ratio', label: '16:9 Landscape', width: 1920, height: 1080 },
  { group: 'Ratio', label: '3:2 Landscape', width: 1800, height: 1200 },
  { group: 'Ratio', label: '2:1 Wide', width: 2000, height: 1000 },
  { group: 'Ratio', label: '21:9 Ultrawide', width: 2520, height: 1080 },
  { group: 'Screen', label: 'Website background', width: 1920, height: 1080 },
  { group: 'Screen', label: 'Website hero', width: 1920, height: 800 },
  { group: 'Screen', label: 'Desktop wallpaper', width: 2560, height: 1440 },
  { group: 'Screen', label: '4K', width: 3840, height: 2160 },
  { group: 'Screen', label: 'Mobile wallpaper', width: 1170, height: 2532 },
  { group: 'Social', label: 'Social post', width: 1080, height: 1080 },
  { group: 'Social', label: 'Social story', width: 1080, height: 1920 },
  { group: 'Social', label: 'Social cover', width: 1500, height: 500 },
  { group: 'Other', label: 'Presentation', width: 1920, height: 1080 },
  { group: 'Other', label: 'Digital poster', width: 2400, height: 3600 },
  { group: 'Other', label: 'Video background', width: 1920, height: 1080 },
];
