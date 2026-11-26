import type { InputProvider } from './motion';

/**
 * Offline sound analysis for exports. Reproduces what the live preview measures with a Web Audio
 * AnalyserNode (2048-point FFT, Blackman window, 0.55 smoothing, −100…−30 dB, read 60 times a second)
 * and the same bass / mid / treble bands and level-meter envelope, so an exported video reacts to
 * the music the way the preview does, and identically on every run.
 */

export interface AudioBands {
  level: number;
  bass: number;
  mid: number;
  treble: number;
}

/** Analysis frames per second (the preview reads its analyser once per display frame). */
export const ANALYSIS_RATE = 60;
const N = 2048;
const SMOOTHING = 0.55;
const MIN_DB = -100;
const MAX_DB = -30;

const BLACKMAN = (() => {
  const w = new Float32Array(N);
  for (let i = 0; i < N; i++) w[i] = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / N) + 0.08 * Math.cos((4 * Math.PI * i) / N);
  return w;
})();

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    const wr = Math.cos(a);
    const wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k;
        const q = p + len / 2;
        const tr = re[q] * cr - im[q] * ci;
        const ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** Average the channels into one. */
export function mixDown(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  for (const c of channels) for (let i = 0; i < out.length; i++) out[i] += c[i] / channels.length;
  return out;
}

/**
 * Bands for the whole recording, `ANALYSIS_RATE` frames per second, packed as
 * [level, bass, mid, treble] per frame. The recording is treated as a loop, as the preview plays it.
 */
export function analyseAudio(samples: Float32Array, sampleRate: number): Float32Array {
  const run = analysis(samples, sampleRate);
  let r = run.next();
  while (!r.done) r = run.next();
  return r.value;
}

/** The same, yielding to the browser now and then so long recordings do not freeze the page. */
export async function analyseAudioAsync(samples: Float32Array, sampleRate: number, onProgress?: (done: number) => void, signal?: AbortSignal): Promise<Float32Array> {
  const run = analysis(samples, sampleRate);
  let r = run.next();
  while (!r.done) {
    if (signal?.aborted) throw new DOMException('Cancelled.', 'AbortError');
    onProgress?.(r.value);
    await new Promise((resolve) => setTimeout(resolve, 0));
    r = run.next();
  }
  return r.value;
}

function* analysis(samples: Float32Array, sampleRate: number): Generator<number, Float32Array> {
  const frames = Math.max(1, Math.round((samples.length / sampleRate) * ANALYSIS_RATE));
  const out = new Float32Array(frames * 4);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const smooth = new Float64Array(N / 2);
  const hz = sampleRate / N;
  const ranges = [
    [30, 160],
    [160, 2000],
    [2000, 9000],
  ].map(([lo, hi]) => [Math.max(1, Math.floor(lo / hz)), Math.min(N / 2 - 1, Math.ceil(hi / hz))]);
  const prev: AudioBands = { level: 0, bass: 0, mid: 0, treble: 0 };
  const follow = (a: number, b: number) => (b > a ? b : a * 0.86 + b * 0.14);
  const len = samples.length;

  // Run one extra pass over the start so the smoothing and envelope have settled when the loop begins.
  const warm = Math.min(frames, ANALYSIS_RATE);
  for (let f = -warm; f < frames; f++) {
    const frame = (f + frames) % frames;
    const end = Math.round(((frame + 1) / ANALYSIS_RATE) * sampleRate);
    for (let i = 0; i < N; i++) {
      const s = (((end - N + i) % len) + len) % len;
      re[i] = samples[s] * BLACKMAN[i];
      im[i] = 0;
    }
    fft(re, im);
    const bytes = (k: number) => {
      const db = 20 * Math.log10(smooth[k] || 1e-12);
      return Math.max(0, Math.min(255, (255 * (db - MIN_DB)) / (MAX_DB - MIN_DB)));
    };
    for (let k = 0; k < N / 2; k++) smooth[k] = SMOOTHING * smooth[k] + (1 - SMOOTHING) * (Math.hypot(re[k], im[k]) / N);
    const [bass, mid, treble] = ranges.map(([a, b]) => {
      let sum = 0;
      for (let k = a; k <= b; k++) sum += Math.floor(bytes(k));
      return Math.min(1, sum / (b - a + 1) / 200);
    });
    prev.bass = follow(prev.bass, bass);
    prev.mid = follow(prev.mid, mid);
    prev.treble = follow(prev.treble, treble);
    prev.level = follow(prev.level, Math.min(1, bass * 0.5 + mid * 0.35 + treble * 0.25));
    if (f >= 0) out.set([prev.level, prev.bass, prev.mid, prev.treble], frame * 4);
    if ((f + warm) % 600 === 599) yield (f + warm + 1) / (frames + warm);
  }
  return out;
}

/** The same inputs, with sound taken from an analysed recording (timeline second 0 = recording second 0). */
export function withRecordedAudio(base: InputProvider, bands: Float32Array): InputProvider {
  const frames = bands.length / 4;
  return {
    live: false,
    at(t) {
      const s = base.at(t);
      const i = (((Math.floor(t * ANALYSIS_RATE) % frames) + frames) % frames) * 4;
      return { ...s, audio: { level: bands[i], bass: bands[i + 1], mid: bands[i + 2], treble: bands[i + 3] } };
    },
  };
}
