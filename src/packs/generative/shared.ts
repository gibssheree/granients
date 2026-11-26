/** Small helpers shared by the renderers in the generative pack. */
import { hexToRgb, mixOklab, rgbToHex } from '@/engine/color';
import type { Style, Surface } from '@/engine/vector';

export const TAU = Math.PI * 2;

/**
 * Whole cycles per loop for a rate in cycles per second, so motion loops exactly.
 * A rate of 0 stays 0, which gives a still picture.
 */
export function cycles(rate: number, duration: number): number {
  return rate <= 0 ? 0 : Math.max(1, Math.round(rate * duration));
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Smooth 0..1 ease in and out. */
export const ease = (t: number) => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** Two decimals are plenty for artwork pixels and keep SVG files small. */
export const fmt = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '0');

/** Colour between two hex colours, mixed in a perceptual space. */
export const mix = (a: string, b: string, t: number) => mixOklab(a, b, clamp01(t));

/** Darken (k < 0) towards black or lighten (k > 0) towards white, in plain sRGB. */
export function shade(hex: string, k: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (k >= 0) return rgbToHex([r + (1 - r) * k, g + (1 - g) * k, b + (1 - b) * k]);
  const m = 1 + k;
  return rgbToHex([r * m, g * m, b * m]);
}

/** Relative brightness of a hex colour, 0..1. */
export function lightness(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** A gradient through the colours sorted from dark to light, whatever order the palette is in. */
export function darkToLight(colors: string[]): (t: number) => string {
  const c = [...colors].sort((a, b) => lightness(a) - lightness(b));
  return (t: number) => {
    if (c.length === 1) return c[0];
    const x = clamp01(t) * (c.length - 1);
    const i = Math.min(c.length - 2, Math.floor(x));
    return mix(c[i], c[i + 1], x - i);
  };
}

/** Path data for a polygon through `pts` (x0, y0, x1, y1, …). */
export function polyPath(pts: ArrayLike<number>, closed = true): string {
  if (pts.length < 4) return '';
  let d = `M${fmt(pts[0])} ${fmt(pts[1])}`;
  for (let i = 2; i < pts.length; i += 2) d += `L${fmt(pts[i])} ${fmt(pts[i + 1])}`;
  return closed ? `${d}Z` : d;
}

/** Path data for a circle (two arcs), so many circles can share one path. */
export function circlePath(cx: number, cy: number, r: number): string {
  if (r <= 0) return '';
  return `M${fmt(cx - r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}Z`;
}

/** A filled or stroked circle drawn as a path (see `Local.circle` for why not `surface.circle`). */
export function disc(s: Surface, cx: number, cy: number, r: number, style: Style) {
  if (r > 0) s.path(circlePath(cx, cy, r), style);
}

/** A tiny deterministic hash of integers to 0..1, for per-item variation that does not consume the rng. */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A small cache for expensive layouts (packings, relaxed point sets) that depend only on the
 * seed, the parameters and the size. Results are deterministic, so caching never changes the picture.
 */
export function memo<T>(limit = 8) {
  const store = new Map<string, T>();
  return (key: string, build: () => T): T => {
    const hit = store.get(key);
    if (hit !== undefined) {
      store.delete(key);
      store.set(key, hit);
      return hit;
    }
    const value = build();
    store.set(key, value);
    if (store.size > limit) store.delete(store.keys().next().value as string);
    return value;
  };
}

/**
 * Draws in a local frame (moved, turned and scaled) by transforming the coordinates itself, so the
 * canvas never draws under a rotated transform: the browser rasterises rotated fills slightly
 * differently in a tile than in the whole picture, which would show in tiled exports.
 */
export class Local {
  private c: number;
  private sn: number;
  constructor(
    private s: Surface,
    private x: number,
    private y: number,
    angle = 0,
    private k = 1,
  ) {
    this.c = Math.cos(angle) * k;
    this.sn = Math.sin(angle) * k;
  }
  X(px: number, py: number) {
    return this.x + px * this.c - py * this.sn;
  }
  Y(px: number, py: number) {
    return this.y + px * this.sn + py * this.c;
  }
  pt(px: number, py: number) {
    return `${fmt(this.X(px, py))} ${fmt(this.Y(px, py))}`;
  }
  /**
   * Path data from commands in local coordinates: `M x y`, `L x y`, `A r large sweep x y`, `Z`.
   * Arcs are circular, so a turn and an even scale keep them exact.
   */
  d(cmds: (string | number)[]): string {
    let out = '';
    let i = 0;
    while (i < cmds.length) {
      const op = cmds[i++];
      if (op === 'M' || op === 'L') {
        out += `${op}${this.pt(cmds[i] as number, cmds[i + 1] as number)}`;
        i += 2;
      } else if (op === 'A') {
        const r = fmt(Math.abs(cmds[i] as number) * this.k);
        out += `A${r} ${r} 0 ${cmds[i + 1]} ${cmds[i + 2]} ${this.pt(cmds[i + 3] as number, cmds[i + 4] as number)}`;
        i += 5;
      } else if (op === 'Z') out += 'Z';
    }
    return out;
  }
  path(cmds: (string | number)[], style: Style) {
    this.s.path(this.d(cmds), style);
  }
  /** Circles are drawn as two arcs of a path, which the browser rasterises the same way in every tile. */
  circle(cx: number, cy: number, r: number, style: Style) {
    this.s.path(circlePath(this.X(cx, cy), this.Y(cx, cy), r * this.k), style);
  }
  poly(pts: number[], style: Style, closed = true) {
    const out: number[] = [];
    for (let i = 0; i < pts.length; i += 2) out.push(this.X(pts[i], pts[i + 1]), this.Y(pts[i], pts[i + 1]));
    this.s.path(polyPath(out, closed), style);
  }
  rect(x: number, y: number, w: number, h: number, style: Style) {
    this.poly([x, y, x + w, y, x + w, y + h, x, y + h], style);
  }
  line(x1: number, y1: number, x2: number, y2: number, style: Style) {
    this.poly([x1, y1, x2, y2], style, false);
  }
}

/**
 * Fill the whole artwork with a colour. Drawn as a path with one extra corner just outside the
 * picture rather than as a rectangle: the browser switches how it anti-aliases once a non-rectangular
 * shape has been drawn, and starting every tile of a tiled export with one keeps all tiles alike.
 */
export function ground(s: Surface, color: string) {
  const W = s.width;
  const H = s.height;
  s.path(`M-2 -2L${fmt(W + 2)} -2L${fmt(W + 2)} ${fmt(H + 2)}L-2 ${fmt(H + 2)}L-4 ${fmt(H / 2)}Z`, { fill: color });
}

/** Palette moods that read well as solid inks on light paper. */
export const PAPER_MOODS: ('vivid' | 'warm' | 'cool' | 'dark' | 'mono')[] = ['vivid', 'warm', 'cool', 'dark'];
