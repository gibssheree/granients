import { createRng } from './rng';

export interface Noise {
  /** Gradient noise, roughly -1..1. */
  n2(x: number, y: number): number;
  n3(x: number, y: number, z: number): number;
  /** Fractal noise, roughly -1..1. */
  fbm2(x: number, y: number, octaves?: number): number;
  fbm3(x: number, y: number, z: number, octaves?: number): number;
  /**
   * Noise that evolves over a loop and returns exactly to its start.
   * `phase` is time / duration; `travel` is how far it moves through the noise per loop.
   */
  loop2(x: number, y: number, phase: number, travel: number): number;
  /** A divergence-free flow direction (swirls without sources or sinks). */
  curl(x: number, y: number, z: number, out: [number, number]): [number, number];
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function grad(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

/** Seeded classic gradient noise for use in JavaScript renderers (particles, vector drawing). */
export function createNoise(seed: number): Noise {
  const rng = createRng(seed);
  const perm = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];

  const n3 = (x: number, y: number, z: number): number => {
    const xf = Math.floor(x);
    const yf = Math.floor(y);
    const zf = Math.floor(z);
    const X = xf & 255;
    const Y = yf & 255;
    const Z = zf & 255;
    x -= xf;
    y -= yf;
    z -= zf;
    const u = fade(x);
    const v = fade(y);
    const w = fade(z);
    const A = perm[X] + Y;
    const AA = perm[A] + Z;
    const AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y;
    const BA = perm[B] + Z;
    const BB = perm[B + 1] + Z;
    return lerp(
      lerp(lerp(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u), lerp(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
      lerp(
        lerp(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u),
        lerp(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u),
        v,
      ),
      w,
    );
  };

  const n2 = (x: number, y: number) => n3(x, y, 0.37);

  const fbm3 = (x: number, y: number, z: number, octaves = 4) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * n3(x, y, z);
      norm += amp;
      x = x * 2.03 + 17.13;
      y = y * 2.03 + 3.71;
      z = z * 2.03 + 9.37;
      amp *= 0.5;
    }
    return sum / norm;
  };

  const loop2 = (x: number, y: number, phase: number, travel: number) => {
    const f = phase - Math.floor(phase);
    if (travel <= 0) return n3(x, y, 0);
    const z = f * travel;
    return lerp(n3(x, y, z), n3(x, y, z - travel), f) / Math.sqrt(f * f + (1 - f) * (1 - f));
  };

  const curl = (x: number, y: number, z: number, out: [number, number]): [number, number] => {
    const e = 0.01;
    const dx = (n3(x + e, y, z) - n3(x - e, y, z)) / (2 * e);
    const dy = (n3(x, y + e, z) - n3(x, y - e, z)) / (2 * e);
    out[0] = dy;
    out[1] = -dx;
    return out;
  };

  return { n2, n3, fbm2: (x, y, octaves) => fbm3(x, y, 0.37, octaves), fbm3, loop2, curl };
}
