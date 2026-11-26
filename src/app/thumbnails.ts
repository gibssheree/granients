import type { Scene } from '@/engine/engine';
import { hashString } from '@/engine/rng';
import type { Entry, Layer } from '@/engine/types';
import { ensureEntry, getEntry, getGenerator } from '@/registry';
import { getThumb, putThumb } from '@/state/persistence';
import { withBehaviour } from '@/state/actions';
import { layersFromEntry } from '@/state/project';
import { stage } from './stage';
import { svgThumbnail } from './vectorFallback';

export const THUMB_W = 320;
export const THUMB_H = 200;

const urls = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

/** Layers for an entry with fixed ids and seeds, so thumbnails and QA renders are repeatable. */
/**
 * Effects are previewed over a picture with crisp edges and fine detail, so blurs, distortions and
 * colour fringes are visible; a smooth gradient would hide them.
 */
export const EFFECT_PREVIEW_BASE = 'waves/radial-waves';

/** Behaviours are previewed moving a picture with clear shapes, so motion and distortion show. */
export const BEHAVIOUR_PREVIEW_BASE = 'generative/generative-geometry';

/** The picture an effect or behaviour is previewed over, without the entry itself. */
export function previewBaseLayers(entry: Entry, prefix = 'tmp:thumb', baseEntryId?: string): Layer[] {
  const id = baseEntryId ?? entry.previewBase ?? (entry.role === 'behaviour' ? BEHAVIOUR_PREVIEW_BASE : EFFECT_PREVIEW_BASE);
  const base = getEntry(id) ?? getEntry('gradients/mesh-gradient');
  return base ? layersFromEntry(base).map((l, i) => ({ ...l, id: `${prefix}:${entry.id}:base${i}`, seed: 1234 + i })) : [];
}

export function previewLayers(entry: Entry, prefix = 'tmp:thumb', baseEntryId?: string): Layer[] {
  const seed = hashString(entry.id) % 0x7fffffff;
  const own = layersFromEntry(entry).map((l, i) => ({ ...l, id: `${prefix}:${entry.id}:${i}`, seed: seed + i }));
  if (entry.role === 'generator' || entry.role === 'direction') return own;
  // Effects and behaviours need a picture to act on.
  const under = previewBaseLayers(entry, prefix, baseEntryId);
  if (entry.role === 'behaviour' && under.length) {
    const top = under.length - 1;
    under[top] = withBehaviour(under[top], entry);
  }
  return [...under, ...own];
}

export function previewScene(layers: Layer[], look?: Entry['look']): Scene {
  return {
    canvas: { background: look?.background ?? '#0b0b0d', transparent: false },
    timeline: { duration: 10 },
    adjust: { temperature: 0, saturation: 0, brightness: 0, contrast: 0, ...look?.adjust },
    layers,
  };
}

/** Changes whenever the entry's recipe or any shader it uses changes, so stale thumbnails are never shown. */
function cacheKey(entry: Entry): string {
  // Effects are drawn over a base picture, so the base is part of what the thumbnail shows.
  const baseId = entry.previewBase ?? (entry.role === 'behaviour' ? BEHAVIOUR_PREVIEW_BASE : EFFECT_PREVIEW_BASE);
  const base = entry.role === 'generator' || entry.role === 'direction' ? [] : (getEntry(baseId)?.layers ?? []);
  const sources = [...base, ...entry.layers].map((l) => getGenerator(l.generator)?.source ?? l.generator).join('|');
  return `${entry.id}@${hashString(JSON.stringify(entry) + JSON.stringify(base) + sources).toString(36)}`;
}

async function pixelsToBlob(pixels: Uint8Array, width: number, height: number): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer, pixels.byteOffset, pixels.byteLength), width, height), 0, 0);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/webp', 0.86));
}

async function build(entry: Entry): Promise<string | null> {
  const key = cacheKey(entry);
  const stored = await getThumb(key);
  if (stored) return URL.createObjectURL(stored);

  const engine = await stage.whenReady();
  // Text must be drawn with the real font before the result is cached.
  await document.fonts?.load('400 16px "Inter Variable"').catch(() => undefined);
  // The style's code (and its preview picture's, for effects and behaviours) may not be loaded yet.
  const baseId = entry.previewBase ?? (entry.role === 'behaviour' ? BEHAVIOUR_PREVIEW_BASE : EFFECT_PREVIEW_BASE);
  const base = entry.role === 'generator' || entry.role === 'direction' ? [] : (getEntry(baseId)?.layers ?? []).map((l) => l.generator);
  await ensureEntry(entry, base);
  const layers = previewLayers(entry);
  if (!engine) {
    // No WebGL2: vector styles can still show themselves as SVG (not cached: drawing is cheap).
    const svg = svgThumbnail(layers, previewScene(layers, entry.look), THUMB_W, THUMB_H, entry.previewTime ?? 3.3);
    return svg ? URL.createObjectURL(svg) : null;
  }
  let pixels: Uint8Array;
  try {
    // Simulations are run from the start to reach a frame, so use an early one to keep thumbnails quick.
    const stateful = layers.some((l) => getGenerator(l.generatorId)?.caps.stateful);
    pixels = engine.readPixels(previewScene(layers, entry.look), { width: THUMB_W, height: THUMB_H, time: entry.previewTime ?? (stateful ? 1.6 : 3.3), quality: 1 });
  } finally {
    engine.release(layers.map((l) => l.id));
  }
  const blob = await pixelsToBlob(pixels, THUMB_W, THUMB_H);
  if (!blob) return null;
  void putThumb(key, blob);
  return URL.createObjectURL(blob);
}

/** A thumbnail of any layers (for user presets), rendered with temporary copies so the document is untouched. */
export async function renderLayersThumbnail(source: Layer[], look: { background?: string; adjust?: Scene['adjust']; duration?: number } = {}): Promise<Blob | null> {
  const engine = await stage.whenReady();
  await document.fonts?.load('400 16px "Inter Variable"').catch(() => undefined);
  const layers = source.map((l, i) => ({ ...l, id: `tmp:preset:${i}` }));
  const base = previewScene(layers);
  const scene: Scene = { ...base, canvas: { ...base.canvas, background: look.background ?? base.canvas.background }, adjust: look.adjust ?? base.adjust, timeline: { duration: look.duration ?? 10 } };
  if (!engine) return svgThumbnail(layers, scene, THUMB_W, THUMB_H, 3.3);
  let pixels: Uint8Array;
  try {
    const stateful = layers.some((l) => getGenerator(l.generatorId)?.caps.stateful);
    pixels = engine.readPixels(scene, { width: THUMB_W, height: THUMB_H, time: stateful ? 1.6 : 3.3, quality: 1 });
  } finally {
    engine.release(layers.map((l) => l.id));
  }
  return pixelsToBlob(pixels, THUMB_W, THUMB_H);
}

/** A real render of the entry, as an image URL. Rendered once, then cached in memory and IndexedDB. */
export function thumbnail(entryId: string): Promise<string | null> {
  const hit = urls.get(entryId);
  if (hit) return Promise.resolve(hit);
  let job = pending.get(entryId);
  if (!job) {
    const entry = getEntry(entryId);
    if (!entry) return Promise.resolve(null);
    // One at a time, yielding between renders, so the interface stays responsive.
    const run = queue.then(() => new Promise((r) => setTimeout(r, 0))).then(() => build(entry));
    queue = run.catch(() => null);
    job = run
      .then((url) => {
        if (url) urls.set(entryId, url);
        return url;
      })
      .catch(() => null)
      .finally(() => pending.delete(entryId));
    pending.set(entryId, job);
  }
  return job;
}

export const cachedThumbnail = (entryId: string) => urls.get(entryId) ?? null;
