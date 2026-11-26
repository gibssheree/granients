import type { PaletteSpec } from '@/engine/types';

/** Shared maths for the particle renderers in this pack. Exports no renderers itself. */

export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Palette moods that suit light-emitting particles on a dark ground. */
export const GLOW_MOODS: NonNullable<PaletteSpec['moods']> = ['vivid', 'soft', 'warm', 'cool'];

/** Turn a 0..1 "tail" control into the share of the picture kept each step (0 switches trails off). */
export const keepFor = (tail: number, lo: number, hi: number) => (tail <= 0 ? 0 : lo + (hi - lo) * Math.min(1, tail));

/**
 * Columns and rows of a roughly square lattice of at most `n` points that fills a world of the
 * given aspect. (The particle count cannot depend on the aspect, so the lattice adapts instead.)
 */
export function latticeDims(n: number, aspect: number): { cols: number; rows: number } {
  const cols = Math.max(2, Math.round(Math.sqrt(n * aspect)));
  const rows = Math.max(2, Math.floor(n / cols));
  return { cols, rows };
}

/** Well-spread points in a box: each new point is the candidate farthest from the ones already placed. */
export function spreadPoints(next: () => number, count: number, x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    let best: [number, number] = [x0 + (x1 - x0) * next(), y0 + (y1 - y0) * next()];
    let bestDist = -1;
    for (let k = 0; k < 12; k++) {
      const c: [number, number] = [x0 + (x1 - x0) * next(), y0 + (y1 - y0) * next()];
      let d = Infinity;
      for (const q of pts) d = Math.min(d, Math.hypot(q[0] - c[0], q[1] - c[1]));
      if (d > bestDist) {
        bestDist = d;
        best = c;
      }
    }
    pts.push(best);
  }
  return pts;
}

/**
 * A uniform grid of buckets for neighbour searches, rebuilt in one pass (counting sort).
 * After `build`, the items of cell `c` are `items[start[c] .. start[c + 1])`.
 */
export class SpatialGrid {
  readonly cols: number;
  readonly rows: number;
  readonly start: Int32Array;
  readonly items: Int32Array;
  private cellOf: Int32Array;
  private fill: Int32Array;
  private inv: number;

  constructor(
    private x0: number,
    private y0: number,
    width: number,
    height: number,
    cell: number,
    capacity: number,
  ) {
    this.inv = 1 / cell;
    this.cols = Math.max(1, Math.ceil(width * this.inv));
    this.rows = Math.max(1, Math.ceil(height * this.inv));
    this.start = new Int32Array(this.cols * this.rows + 1);
    this.fill = new Int32Array(this.cols * this.rows);
    this.items = new Int32Array(capacity);
    this.cellOf = new Int32Array(capacity);
  }

  cx(x: number): number {
    const c = Math.floor((x - this.x0) * this.inv);
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  cy(y: number): number {
    const c = Math.floor((y - this.y0) * this.inv);
    return c < 0 ? 0 : c >= this.rows ? this.rows - 1 : c;
  }

  build(x: Float32Array, y: Float32Array, n: number) {
    const { start, fill, items, cellOf, cols } = this;
    start.fill(0);
    for (let i = 0; i < n; i++) {
      const c = this.cy(y[i]) * cols + this.cx(x[i]);
      cellOf[i] = c;
      start[c + 1]++;
    }
    for (let c = 0; c < start.length - 1; c++) start[c + 1] += start[c];
    fill.set(start.subarray(0, fill.length));
    for (let i = 0; i < n; i++) items[fill[cellOf[i]]++] = i;
  }
}
