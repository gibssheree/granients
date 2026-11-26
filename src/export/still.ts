import type { Engine, Scene } from '@/engine/engine';
import { hasLayerTransform } from '@/engine/motion';
import { getGenerator } from '@/registry';
import { encodePng } from './png';

export type StillFormat = 'png' | 'jpeg' | 'webp';

export interface StillOptions {
  width: number;
  height: number;
  format: StillFormat;
  /** 0..1, for JPEG and WebP. */
  quality: number;
  /** Keep the background transparent (PNG and WebP only). */
  transparent: boolean;
  /** Seconds into the animation. */
  time: number;
}

const TILE = 2048;
/** Largest image rendered in one pass: three working buffers of this size must fit in GPU memory. */
const SINGLE_PASS_PIXELS = 4096 * 4096;
/** Largest image overall: the finished pixels are held in memory before encoding. */
const TILED_PIXELS = 8192 * 8192;
const TILED_SIDE = 16384;

export interface StillLimits {
  /** True when every visible layer can be rendered in tiles. */
  tileable: boolean;
  maxPixels: number;
  maxSide: number;
  /** Names of layers that prevent tiling. */
  blockers: string[];
}

export function stillLimits(engine: Engine, scene: Scene): StillLimits {
  const blockers = scene.layers
    .filter((l) => l.visible && (getGenerator(l.generatorId)?.caps.tile !== 'free' || hasLayerTransform(l)))
    .map((l) => l.name);
  const tileable = blockers.length === 0;
  return {
    tileable,
    blockers,
    maxPixels: tileable ? TILED_PIXELS : SINGLE_PASS_PIXELS,
    maxSide: tileable ? TILED_SIDE : Math.min(engine.ctx.maxTextureSize, 8192),
  };
}

export function checkStillSize(limits: StillLimits, width: number, height: number): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return 'Enter a width and height.';
  if (width > limits.maxSide || height > limits.maxSide) return `The longest side can be at most ${limits.maxSide.toLocaleString()} px.`;
  if (width * height > limits.maxPixels) {
    const mp = Math.round(limits.maxPixels / 1e6);
    return limits.tileable
      ? `That is more than ${mp} megapixels, the most this browser can hold in memory.`
      : `That is more than ${mp} megapixels. ${limits.blockers.join(', ')} cannot be rendered in tiles, so this composition is limited to one pass.`;
  }
  return null;
}

/** Render the scene at any size and return straight-alpha RGBA pixels, top row first. */
export function renderPixels(engine: Engine, scene: Scene, opts: { width: number; height: number; time: number; transparent: boolean }): Uint8Array {
  const { width, height } = opts;
  const target: Scene = { ...scene, canvas: { ...scene.canvas, transparent: opts.transparent } };
  const base = { width, height, time: opts.time, quality: 2, straightAlpha: true };
  const limits = stillLimits(engine, scene);
  try {
    if (!limits.tileable || (width <= TILE && height <= TILE)) return engine.readPixels(target, base);

    const out = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y += TILE) {
      for (let x = 0; x < width; x += TILE) {
        const w = Math.min(TILE, width - x);
        const h = Math.min(TILE, height - y);
        const tile = engine.readPixels(target, { ...base, tile: { x, y, w, h } });
        for (let row = 0; row < h; row++) {
          out.set(tile.subarray(row * w * 4, (row + 1) * w * 4), ((y + row) * width + x) * 4);
        }
        if (engine.ctx.gl.isContextLost()) throw new Error('The graphics context was lost during export. Try a smaller size.');
      }
    }
    return out;
  } finally {
    // Release the export-sized buffers; the preview recreates its own on the next frame.
    engine.freeTargets();
  }
}

let webpSupport: boolean | null = null;

/** Whether this browser can encode WebP (Safari cannot: it silently returns PNG). */
export async function canEncodeWebp(): Promise<boolean> {
  if (webpSupport !== null) return webpSupport;
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  webpSupport = await new Promise<boolean>((resolve) => c.toBlob((b) => resolve(b?.type === 'image/webp'), 'image/webp', 0.8));
  return webpSupport;
}

function canvasEncode(pixels: Uint8Array, width: number, height: number, type: string, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This size is too large for the browser to encode. Use PNG or a smaller size.');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer, pixels.byteOffset, pixels.byteLength), width, height), 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('The browser could not encode this image. Try PNG or a smaller size.'));
        else if (blob.type !== type) reject(new Error(`This browser cannot encode ${type.replace('image/', '').toUpperCase()}.`));
        else resolve(blob);
      },
      type,
      quality,
    ),
  );
}

export async function renderStill(engine: Engine, scene: Scene, opts: StillOptions): Promise<Blob> {
  const problem = checkStillSize(stillLimits(engine, scene), opts.width, opts.height);
  if (problem) throw new Error(problem);
  const transparent = opts.transparent && opts.format !== 'jpeg';
  const pixels = renderPixels(engine, scene, { width: opts.width, height: opts.height, time: opts.time, transparent });
  if (opts.format === 'png') return encodePng(pixels, opts.width, opts.height);
  return canvasEncode(pixels, opts.width, opts.height, opts.format === 'jpeg' ? 'image/jpeg' : 'image/webp', opts.quality);
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileSlug = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'artwork';
