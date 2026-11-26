import type { AudioCodec, VideoCodec } from 'mediabunny';
import type { Palette } from 'gifenc';
import type { Engine, Scene } from '@/engine/engine';
import { motionLoops, type InputProvider } from '@/engine/motion';
import { getGenerator } from '@/registry';
import { encodePng } from './png';
import { ZipWriter } from './zip';

/**
 * Animated exports. Every frame is rendered offline at its exact time (simulations step at their
 * fixed rate, pointer and sound follow the simulated inputs), so the result is the same on every
 * run and does not depend on how fast the computer is.
 */

export type MotionFormat = 'mp4' | 'webm' | 'gif' | 'frames';
export type MotionQuality = 'medium' | 'high' | 'very-high';

export interface MotionOptions {
  format: MotionFormat;
  width: number;
  height: number;
  fps: number;
  /** Seconds into the timeline. */
  start: number;
  /** Seconds. */
  length: number;
  quality: MotionQuality;
  /** WebM (when the browser can encode alpha) and PNG frames only. */
  transparent: boolean;
  /** Seconds of crossfade that join the end back to the start, for layers that cannot loop exactly. 0 = none. */
  crossfade: number;
  /** GIF only: ordered dithering, which hides banding in gradients. */
  dither: boolean;
  /** GIF only: one colour table for the whole animation (smaller and steadier) or one per frame (truer colour). */
  gifPalette: 'shared' | 'frame';
  /** Pointer, scroll, sound, clicks and drags. Default: the simulated performance. */
  inputs?: InputProvider;
  /** MP4 and WebM: music to include, played from timeline second 0 (and looped, as in the preview). */
  music?: AudioBuffer | null;
  signal?: AbortSignal;
  onProgress?(done: number, total: number, stage: string): void;
}

export interface MotionSupport {
  mp4: VideoCodec | null;
  webm: VideoCodec | null;
  /** WebM with an alpha channel. */
  webmAlpha: boolean;
}

export const CODEC_NAMES: Record<VideoCodec, string> = { avc: 'H.264', hevc: 'H.265', vp9: 'VP9', av1: 'AV1', vp8: 'VP8', prores: 'ProRes' };
const MP4_CODECS: VideoCodec[] = ['avc', 'hevc', 'av1'];
const WEBM_CODECS: VideoCodec[] = ['vp9', 'av1', 'vp8'];

// The encoders are loaded only when something is exported.
const mediabunny = () => import('mediabunny');
const gifenc = () => import('gifenc');

/** GIF frame delays are whole hundredths of a second, and browsers slow anything under 2 to 10. */
export const GIF_FPS = [10, 20, 25, 50] as const;
export const VIDEO_FPS = [24, 25, 30, 50, 60] as const;
/** Longest export, so a typo cannot start an hour-long render. */
export const MAX_SECONDS = { video: 120, gif: 30, frames: 60 } as const;
export const MAX_SIDE = { video: 4096, gif: 1600, frames: 4096 } as const;
/** Memory kept for the frames a crossfade blends back in. */
const CROSSFADE_BYTES = 512 * 1024 * 1024;

const probeCache = new Map<string, Promise<MotionSupport>>();

/** Which video codecs this browser can actually encode at this size (a real encoder check, not a guess). */
export function probeMotion(width: number, height: number, fps: number): Promise<MotionSupport> {
  const key = `${width}x${height}@${fps}`;
  let hit = probeCache.get(key);
  if (!hit) {
    hit = (async () => {
      if (typeof VideoEncoder === 'undefined') return { mp4: null, webm: null, webmAlpha: false };
      const { Quality, canEncodeVideo } = await mediabunny();
      const opts = { width, height, frameRate: fps, quality: new Quality('high') };
      const first = async (codecs: VideoCodec[], alpha?: 'keep') => {
        for (const c of codecs) if (await canEncodeVideo(c, alpha ? { ...opts, alpha } : opts).catch(() => false)) return c;
        return null;
      };
      const [mp4, webm, alpha] = await Promise.all([first(MP4_CODECS), first(WEBM_CODECS), first(['vp9', 'vp8'], 'keep')]);
      return { mp4, webm, webmAlpha: !!alpha };
    })();
    probeCache.set(key, hit);
  }
  return hit;
}

/** Layers that do not repeat exactly at the loop point in an export (simulations, keyframes that end elsewhere). */
export function loopBlockers(scene: Scene): string[] {
  const d = scene.timeline.duration;
  return scene.layers.filter((l) => l.visible && l.opacity > 0 && (getGenerator(l.generatorId)?.caps.loop !== 'exact' || !motionLoops(l, d, { simulated: true }))).map((l) => l.name);
}

/** Frames rendered for a crossfade of `seconds`, limited by the memory the held frames need. */
export function crossfadeFrames(opts: Pick<MotionOptions, 'crossfade' | 'fps' | 'width' | 'height' | 'length'>): number {
  if (opts.crossfade <= 0) return 0;
  const total = Math.max(1, Math.round(opts.length * opts.fps));
  const byMemory = Math.floor(CROSSFADE_BYTES / (opts.width * opts.height * 4));
  return Math.max(0, Math.min(Math.round(opts.crossfade * opts.fps), total - 1, byMemory));
}

/** Rounds down to an even number: video encoders store colour at half resolution. */
export const evenSize = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

const yieldToBrowser = () => new Promise<void>((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => resolve();
  channel.port2.postMessage(null);
});

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError');
}

/**
 * Render the frames in order. With a crossfade, the first frames are rendered and held, the
 * output starts just after them, and the last frames blend into them so the end leads straight
 * into the start.
 */
export async function renderFrames(engine: Engine, scene: Scene, opts: MotionOptions, consume: (pixels: Uint8Array, index: number, total: number) => Promise<void>) {
  const total = Math.max(1, Math.round(opts.length * opts.fps));
  const dt = 1 / opts.fps;
  const fade = crossfadeFrames(opts);
  const target: Scene = { ...scene, canvas: { ...scene.canvas, transparent: opts.transparent } };
  const render = (t: number) => engine.readPixels(target, { width: opts.width, height: opts.height, time: t, quality: 2, straightAlpha: opts.transparent, inputs: opts.inputs });
  const held: Uint8Array[] = [];
  const work = total + fade;
  try {
    for (let i = 0; i < fade; i++) {
      aborted(opts.signal);
      held.push(render(opts.start + i * dt));
      opts.onProgress?.(i + 1, work, 'Rendering');
      await yieldToBrowser();
    }
    for (let i = 0; i < total; i++) {
      aborted(opts.signal);
      const pixels = render(opts.start + (fade + i) * dt);
      const j = i - (total - fade);
      if (j >= 0) {
        const from = held[j];
        const w = (j + 1) / (fade + 1);
        for (let k = 0; k < pixels.length; k++) pixels[k] = Math.round(pixels[k] + (from[k] - pixels[k]) * w);
      }
      await consume(pixels, i, total);
      opts.onProgress?.(fade + i + 1, work, 'Rendering');
      await yieldToBrowser();
    }
  } finally {
    engine.freeTargets();
  }
}

async function encodeVideo(engine: Engine, scene: Scene, opts: MotionOptions, codec: VideoCodec): Promise<Blob> {
  const { AudioBufferSource, BufferTarget, Mp4OutputFormat, Output, Quality, VideoSample, VideoSampleSource, WebMOutputFormat } = await mediabunny();
  const target = new BufferTarget();
  const webm = opts.format === 'webm';
  const output = new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new VideoSampleSource({ codec, quality: new Quality(opts.quality), keyFrameInterval: 2, alpha: webm && opts.transparent ? 'keep' : 'discard' });
  output.addVideoTrack(source, { frameRate: opts.fps });
  const music = opts.music ?? null;
  const audioCodec = music ? await musicCodec(webm, music) : null;
  if (music && !audioCodec) throw new Error(`This browser cannot encode sound for ${webm ? 'WebM' : 'MP4'}. Turn off “Include the music”.`);
  const audio = music && audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: new Quality('high') }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  try {
    // With a crossfade the video starts a little way in; the music starts at the same moment.
    const first = opts.start + crossfadeFrames(opts) / opts.fps;
    await renderFrames(engine, scene, opts, async (pixels, i) => {
      // Sound for this frame's span goes in alongside it, so neither track runs far ahead.
      // Boundaries come from the frame number, so consecutive slices meet exactly.
      const at = (k: number) => Math.round((first + k / opts.fps) * music!.sampleRate);
      if (audio && music) await audio.add(musicSlice(music, at(i), at(i + 1)));
      const sample = new VideoSample(pixels, { format: 'RGBA', codedWidth: opts.width, codedHeight: opts.height, timestamp: i / opts.fps, duration: 1 / opts.fps });
      try {
        await source.add(sample);
      } finally {
        sample.close();
      }
    });
    opts.onProgress?.(1, 1, 'Finishing');
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  if (!target.buffer) throw new Error('The video encoder produced no data.');
  return new Blob([target.buffer], { type: webm ? 'video/webm' : 'video/mp4' });
}

async function musicCodec(webm: boolean, music: AudioBuffer): Promise<AudioCodec | null> {
  const { Quality, getFirstEncodableAudioCodec } = await mediabunny();
  const opts = { numberOfChannels: music.numberOfChannels, sampleRate: music.sampleRate, quality: new Quality('high') };
  return getFirstEncodableAudioCodec(webm ? ['opus', 'vorbis'] : ['aac', 'opus'], opts).catch(() => null);
}

/** Samples `[from, to)` of the music, looping the recording as the preview does. */
function musicSlice(music: AudioBuffer, from: number, to: number): AudioBuffer {
  const n = Math.max(1, to - from);
  const out = new AudioBuffer({ length: n, numberOfChannels: music.numberOfChannels, sampleRate: music.sampleRate });
  const total = music.length;
  for (let c = 0; c < music.numberOfChannels; c++) {
    const src = music.getChannelData(c);
    const dst = out.getChannelData(c);
    for (let i = 0; i < n; i++) dst[i] = src[(((from + i) % total) + total) % total];
  }
  return out;
}

/** 4 × 4 ordered-dither thresholds, centred on zero. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

function dithered(pixels: Uint8Array, width: number, amount: number): Uint8Array {
  const out = new Uint8Array(pixels.length);
  for (let i = 0, p = 0; p < pixels.length; i++, p += 4) {
    const x = i % width;
    const y = (i / width) | 0;
    const d = BAYER[(y & 3) * 4 + (x & 3)] * amount;
    out[p] = Math.max(0, Math.min(255, pixels[p] + d));
    out[p + 1] = Math.max(0, Math.min(255, pixels[p + 1] + d));
    out[p + 2] = Math.max(0, Math.min(255, pixels[p + 2] + d));
    out[p + 3] = 255;
  }
  return out;
}

/** One colour table for the whole animation, from a sample of frames across it. */
async function sharedPalette(engine: Engine, scene: Scene, opts: MotionOptions): Promise<Palette> {
  const { quantize } = await gifenc();
  const samples = 8;
  const stride = Math.max(1, Math.round(Math.sqrt((opts.width * opts.height) / 40000)));
  const chunks: Uint8Array[] = [];
  const target: Scene = { ...scene, canvas: { ...scene.canvas, transparent: false } };
  try {
    for (let s = 0; s < samples; s++) {
      aborted(opts.signal);
      const pixels = engine.readPixels(target, { width: opts.width, height: opts.height, time: opts.start + (opts.length * s) / samples, quality: 2 });
      const cols = Math.ceil(opts.width / stride);
      const rows = Math.ceil(opts.height / stride);
      const small = new Uint8Array(cols * rows * 4);
      for (let y = 0, k = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++, k += 4) {
          const p = (y * stride * opts.width + x * stride) * 4;
          small.set(pixels.subarray(p, p + 4), k);
        }
      }
      chunks.push(small);
      opts.onProgress?.(s + 1, samples, 'Choosing colours');
      await yieldToBrowser();
    }
  } finally {
    engine.freeTargets();
  }
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return quantize(all, 256);
}

async function encodeGif(engine: Engine, scene: Scene, opts: MotionOptions): Promise<Blob> {
  const { GIFEncoder, applyPalette, quantize } = await gifenc();
  const gif = GIFEncoder();
  const shared = opts.gifPalette === 'shared' ? await sharedPalette(engine, scene, opts) : null;
  const delay = 1000 / opts.fps;
  await renderFrames(engine, scene, { ...opts, transparent: false }, async (pixels, i) => {
    const rgba = opts.dither ? dithered(pixels, opts.width, 10) : pixels;
    const palette = shared ?? quantize(rgba, 256);
    const index = applyPalette(rgba, palette);
    // The shared table is written once, with the first frame; per-frame tables go with each frame.
    gif.writeFrame(index, opts.width, opts.height, { palette: shared && i > 0 ? undefined : palette, delay, repeat: 0 });
  });
  opts.onProgress?.(1, 1, 'Finishing');
  gif.finish();
  return new Blob([gif.bytes() as BlobPart], { type: 'image/gif' });
}

async function encodeFrames(engine: Engine, scene: Scene, opts: MotionOptions, slug: string): Promise<Blob> {
  const zip = new ZipWriter();
  const total = Math.max(1, Math.round(opts.length * opts.fps));
  const digits = Math.max(4, String(total).length);
  await renderFrames(engine, scene, opts, async (pixels, i) => {
    await zip.add(`${slug}/${slug}-${String(i + 1).padStart(digits, '0')}.png`, await encodePng(pixels, opts.width, opts.height));
  });
  opts.onProgress?.(1, 1, 'Finishing');
  return zip.finish();
}

export const MOTION_EXTENSIONS: Record<MotionFormat, string> = { mp4: 'mp4', webm: 'webm', gif: 'gif', frames: 'zip' };

/** Render and encode an animation. Rejects with an AbortError if `opts.signal` fires. */
export async function exportMotion(engine: Engine, scene: Scene, opts: MotionOptions, support: MotionSupport, slug: string): Promise<Blob> {
  switch (opts.format) {
    case 'mp4':
    case 'webm': {
      const codec = opts.format === 'mp4' ? support.mp4 : support.webm;
      if (!codec) throw new Error(`This browser cannot encode ${opts.format.toUpperCase()} video at ${opts.width} × ${opts.height}.`);
      if (opts.width % 2 || opts.height % 2) throw new Error('Video width and height must be even numbers.');
      return encodeVideo(engine, scene, { ...opts, transparent: opts.format === 'webm' && opts.transparent && support.webmAlpha }, codec);
    }
    case 'gif':
      return encodeGif(engine, scene, opts);
    case 'frames':
      return encodeFrames(engine, scene, opts, slug);
  }
}
