/** Helpers shared by the retro renderers. This file registers nothing itself. */
import { hexToOklch, hexToRgb, mixOklab, rgbToHex } from '@/engine/color';
import type { Style, Surface, TextStyle } from '@/engine/vector';

export const TAU = Math.PI * 2;

/** Whole cycles per loop for a rate in cycles per second; a rate of 0 stays 0 (a still picture). */
export function cycles(rate: number, duration: number): number {
  return rate <= 0 ? 0 : Math.max(1, Math.round(rate * duration));
}

/**
 * An angle that makes `k` whole turns per loop, computed from the fractional part of the phase so it
 * is exactly the same at the start and the end of the loop (no rounding drift in long point lists).
 */
export function spin(phase: number, k: number, offset = 0): number {
  return TAU * ((((phase * k) % 1) + 1) % 1) + offset;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const fract = (v: number) => v - Math.floor(v);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Smooth 0..1 ease in and out. */
export const ease = (t: number) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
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

/** Colourfulness of a hex colour (OKLCH chroma). */
export const chroma = (hex: string) => hexToOklch(hex).c;

/** The colours from darkest to lightest. */
export const byLightness = (colors: string[]) => [...colors].sort((a, b) => lightness(a) - lightness(b));

/** The colours from most to least colourful. */
export const byChroma = (colors: string[]) => [...colors].sort((a, b) => chroma(b) - chroma(a));

/** Palette colours that stand out against `bg` (at least `min` apart in brightness), most contrasting first. */
export function readable(colors: string[], bg: string, min = 0.2): string[] {
  const l = lightness(bg);
  const ok = colors.filter((c) => Math.abs(lightness(c) - l) >= min).sort((a, b) => Math.abs(lightness(b) - l) - Math.abs(lightness(a) - l));
  return ok.length ? ok : [l > 0.5 ? '#141414' : '#f4f1ea'];
}

/** Black or white, whichever reads better on `bg`. */
export const inkOn = (bg: string, dark = '#141414', light = '#f6f2ea') => (lightness(bg) > 0.5 ? dark : light);

/** Pick colour `i` of a list, wrapping around. */
export const at = (colors: string[], i: number) => colors[((i % colors.length) + colors.length) % colors.length];

/**
 * Fill the whole artwork with a colour. Drawn as a path with one extra corner just outside the
 * picture rather than as a rectangle, so every tile of a tiled export anti-aliases alike.
 */
export function ground(s: Surface, color: string) {
  const W = s.width;
  const H = s.height;
  s.path(`M-2 -2L${fmt(W + 2)} -2L${fmt(W + 2)} ${fmt(H + 2)}L-2 ${fmt(H + 2)}L-4 ${fmt(H / 2)}Z`, { fill: color });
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

/** A filled or stroked circle drawn as a path, which rasterises the same in every tile. */
export function disc(s: Surface, cx: number, cy: number, r: number, style: Style) {
  if (r > 0) s.path(circlePath(cx, cy, r), style);
}

/** Path data for an ellipse (two arcs). */
export function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  if (rx <= 0 || ry <= 0) return '';
  return `M${fmt(cx - rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx + rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx - rx)} ${fmt(cy)}Z`;
}

/** Points of a star (or a regular polygon when `inner` equals `outer`), as x0, y0, x1, y1, … */
export function starPoints(cx: number, cy: number, outer: number, inner: number, points: number, rot = -Math.PI / 2): number[] {
  const out: number[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / points;
    out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return out;
}

/** A tiny deterministic hash of integers to 0..1, for per-item variation that does not consume the rng. */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Draws in a local frame (moved, turned and scaled) by transforming the coordinates itself, so the
 * canvas never fills under a rotated transform: the browser rasterises rotated fills slightly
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
    readonly k = 1,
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
  /** Transform a list of local points (x0, y0, …) to artwork pixels. */
  map(pts: number[]): number[] {
    const out: number[] = [];
    for (let i = 0; i < pts.length; i += 2) out.push(this.X(pts[i], pts[i + 1]), this.Y(pts[i], pts[i + 1]));
    return out;
  }
  poly(pts: number[], style: Style, closed = true) {
    this.s.path(polyPath(this.map(pts), closed), style);
  }
  rect(x: number, y: number, w: number, h: number, style: Style) {
    this.poly([x, y, x + w, y, x + w, y + h, x, y + h], style);
  }
  line(x1: number, y1: number, x2: number, y2: number, style: Style) {
    this.poly([x1, y1, x2, y2], style, false);
  }
  circle(cx: number, cy: number, r: number, style: Style) {
    this.s.path(circlePath(this.X(cx, cy), this.Y(cx, cy), r * Math.hypot(this.c, this.sn)), style);
  }
  /** A smooth closed or open curve through local points. */
  curve(pts: number[], style: Style, closed = false, tension = 0.5) {
    this.s.curve(this.map(pts), style, closed, tension);
  }
}

/** The text a person typed, tidied: single spaces, trimmed, never empty. */
export function cleanText(v: unknown, fallback: string): string {
  const t = String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return t || fallback;
}

/** Largest font size (artwork pixels) at which `text` fits `maxWidth`, capped at `maxSize`. `spacing` is in ems. */
export function fitSize(s: Surface, text: string, style: Omit<TextStyle, 'size'>, maxWidth: number, maxSize: number, spacing = 0): number {
  const w = s.measure(text, { ...style, size: 100, letterSpacing: spacing * 100 });
  return Math.max(1, Math.min(maxSize, (maxWidth / Math.max(w, 1)) * 100));
}

/** A wavy line (sine) from (x0, y) to (x1, y), as points. */
export function wavePoints(x0: number, x1: number, y: number, amp: number, waves: number, phase = 0, steps = 48): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push(lerp(x0, x1, t), y + Math.sin(t * waves * TAU + phase) * amp);
  }
  return out;
}

/**
 * A filled stroke of varying width along a polyline (x0, y0, …): the outline of a brush or pen
 * stroke that swells and tapers. `width(t)` gives the full width at 0..1 along the line.
 */
export function taperPath(pts: number[], width: (t: number) => number): string {
  const n = pts.length / 2;
  if (n < 2) return '';
  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    let dx = pts[b * 2] - pts[a * 2];
    let dy = pts[b * 2 + 1] - pts[a * 2 + 1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const w = width(i / (n - 1)) / 2;
    left.push(pts[i * 2] - dy * w, pts[i * 2 + 1] + dx * w);
    right.push(pts[i * 2] + dy * w, pts[i * 2 + 1] - dx * w);
  }
  const ring: number[] = [...left];
  for (let i = n - 1; i >= 0; i--) ring.push(right[i * 2], right[i * 2 + 1]);
  return polyPath(ring, true);
}

/* ------------------------------------------------------------------- GLSL */

/** GLSL helpers shared by the retro shaders. */
export const RETRO_GLSL = /* glsl */ `
float seedInt() { return floor(u_seed * 64.0 + 0.5); }
// A stable 2-D offset for noise coordinates. 'k' picks which one.
vec2 seedShift(float k) {
  float s = seedInt() + k * 131.0;
  return vec2(hash11(s), hash11(s + 57.0)) * 61.0;
}
float rnd(float k) { return hash11(seedInt() * 7.0 + k * 13.0 + 101.0); }

float sdBox(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float sdRoundRect(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }

// Coverage of a shape from its signed distance (in the same units as 'px', one pixel).
float fillAA(float d, float px) { return 1.0 - smoothstep(-px, px, d); }

// Keep colour when bright: compress the brightest channel instead of clipping to white.
vec3 rolloff(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.8) {
    float np = 0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) / 0.2));
    vec3 s = c * (np / peak);
    float w = clamp((peak - 0.8) / 3.0, 0.0, 1.0);
    c = mix(s, vec3(np), w * w);
  }
  return c;
}

// The palette sorted from darkest to lightest, so a renderer can ask for "a dark colour" or
// "the brightest colour" whatever order the palette is in. Call sortPalette() once in mainImage.
vec3 sp_cols[12];
int sp_n;
void sortPalette() {
  sp_n = clamp(u_colorCount, 1, 12);
  for (int i = 0; i < 12; i++) { if (i >= sp_n) break; sp_cols[i] = u_colors[i]; }
  for (int i = 0; i < 12; i++) {
    if (i >= sp_n) break;
    for (int j = 0; j < 11; j++) {
      if (j >= sp_n - 1 - i) break;
      if (luma(sp_cols[j]) > luma(sp_cols[j + 1])) { vec3 t = sp_cols[j]; sp_cols[j] = sp_cols[j + 1]; sp_cols[j + 1] = t; }
    }
  }
}
// Dark (0) to light (1) through the sorted palette, mixed in linear light.
vec3 pal(float t) {
  if (sp_n == 1) return sp_cols[0];
  float x = clamp(t, 0.0, 1.0) * float(sp_n - 1);
  int i = int(min(floor(x), float(sp_n - 2)));
  return toSrgb(mix(toLinear(sp_cols[i]), toLinear(sp_cols[i + 1]), x - float(i)));
}
// Sorted colour i (0 = darkest), wrapping.
vec3 palAt(int i) { return sp_cols[((i % sp_n) + sp_n) % sp_n]; }

// 4 x 4 ordered dither threshold, 0..1.
float bayer4(vec2 cell) {
  ivec2 p = ivec2(mod(cell, 4.0));
  int i = p.x + p.y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0;
}
`;
