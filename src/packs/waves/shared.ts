/** Small helpers shared by the vector renderers in this pack. */

export const TAU = Math.PI * 2;

/**
 * Whole cycles per loop for a rate in cycles per second, so motion loops exactly.
 * A rate of 0 stays 0, which gives a still picture.
 */
export function cycles(rate: number, duration: number): number {
  return rate <= 0 ? 0 : Math.max(1, Math.round(rate * duration));
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Two decimals are plenty for artwork pixels and keep SVG files small. */
export const num = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '0');
