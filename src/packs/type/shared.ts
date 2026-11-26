/** Helpers shared by the typography renderers. This file registers nothing itself. */
import { hexToRgb, mixOklab } from '@/engine/color';
import { contourLines } from '@/engine/contours';
import { loopArea, textCoverage, type TextLoop, type TextSpec } from '@/engine/text';
import { fontsVersion, smoothPath, type Surface, type TextStyle } from '@/engine/vector';

export const TAU = Math.PI * 2;

/** Whole cycles per loop for a rate in cycles per second; a rate of 0 stays 0 (a still picture). */
export function cycles(rate: number, duration: number): number {
  return rate <= 0 ? 0 : Math.max(1, Math.round(rate * duration));
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const fract = (v: number) => v - Math.floor(v);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
export const easeOutCubic = (t: number) => 1 - (1 - clamp01(t)) ** 3;
export const easeInCubic = (t: number) => clamp01(t) ** 3;
export const easeOutExpo = (t: number) => {
  const x = clamp01(t);
  return x >= 1 ? 1 : 1 - 2 ** (-10 * x);
};
export const easeOutBack = (t: number, s = 1.70158) => {
  const x = clamp01(t) - 1;
  return 1 + (s + 1) * x * x * x + s * x * x;
};
export const easeInBack = (t: number, s = 1.70158) => {
  const x = clamp01(t);
  return (s + 1) * x * x * x - s * x * x;
};
export const easeOutBounce = (t: number) => {
  let x = clamp01(t);
  const n = 7.5625;
  const d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};

/** Two decimals are plenty for artwork pixels and keep SVG files small. */
export const fmt = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '0');

/** Colour between two hex colours, mixed in a perceptual space. */
export const mix = (a: string, b: string, t: number) => mixOklab(a, b, clamp01(t));

/** Relative brightness of a hex colour, 0..1. */
export function lightness(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Palette colours that stand out against `bg`. Falls back to near-black or near-white. */
export function readable(colors: string[], bg: string, min = 0.22): string[] {
  const l = lightness(bg);
  const ok = colors.filter((c) => Math.abs(lightness(c) - l) >= min);
  return ok.length ? ok : [l > 0.5 ? '#141414' : '#f4f1ea'];
}

/** The palette colour that contrasts most with `bg`, or black / white when nothing contrasts enough. */
export function contrast(colors: string[], bg: string): string {
  const l = lightness(bg);
  let best = l > 0.5 ? '#121212' : '#f6f3ec';
  let score = 0.45;
  for (const c of colors) {
    const d = Math.abs(lightness(c) - l);
    if (d > score) {
      score = d;
      best = c;
    }
  }
  return best;
}

/** A gradient through the colours that read on `bg`, ordered from the most to the least contrasting. */
export function inkRamp(colors: string[], bg: string, min = 0.25): (t: number) => string {
  const l = lightness(bg);
  const c = readable(colors, bg, min).sort((a, b) => Math.abs(lightness(b) - l) - Math.abs(lightness(a) - l));
  return (t: number) => {
    if (c.length === 1) return c[0];
    const x = clamp01(t) * (c.length - 1);
    const i = Math.min(c.length - 2, Math.floor(x));
    return mix(c[i], c[i + 1], x - i);
  };
}

/** Fill the artwork with a path (not a rect), so tiled exports anti-alias identically and SVG has a shape. */
export function ground(s: Surface, color: string) {
  s.path(`M0 0H${fmt(s.width)}V${fmt(s.height)}H0Z`, { fill: color });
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

/** Path data for traced letter outlines, in artwork pixels. Outlines wind one way and holes the other, so a plain fill keeps the counters open. */
export function loopsPath(loops: TextLoop[], w: number, h: number, ox = 0, oy = 0): string {
  let d = '';
  for (const loop of loops) {
    const pts = loop.points;
    const n = pts.length / 2;
    if (n < 3) continue;
    const a = loopArea(pts);
    const reverse = loop.hole ? a > 0 : a < 0;
    for (let k = 0; k < n; k++) {
      const i = reverse ? n - 1 - k : k;
      d += `${k === 0 ? 'M' : 'L'}${fmt(pts[i * 2] * w + ox)} ${fmt(pts[i * 2 + 1] * h + oy)}`;
    }
    d += 'Z';
  }
  return d;
}

/* ------------------------------------------------------------ distance field */

/** A signed distance field of some text: one value per grid node, in artwork heights, negative inside the letters. */
export interface Field {
  values: Float32Array;
  /** Nodes across and down. Node (i, j) sits at ((i + 0.5) / w, (j + 0.5) / h) of the artwork. */
  w: number;
  h: number;
}

const INF = 1e20;

function edt1d(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, n: number) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = q - v[k];
    d[q] = r * r + f[v[k]];
  }
}

/** Squared Euclidean distance transform in place (Felzenszwalb & Huttenlocher): 0 marks the seeds. */
function edt2d(grid: Float64Array, w: number, h: number) {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, d, v, z, h);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    edt1d(f, d, v, z, w);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
  }
}

const fieldCache = new Map<string, Field>();

/** Signed distance to the letters' edges on a grid `rows` nodes tall. Cached. */
export function textField(spec: TextSpec, aspect: number, rows: number): Field {
  const h = Math.max(16, Math.round(rows));
  const w = Math.max(16, Math.round(h * aspect));
  const key = `${JSON.stringify(spec)}|${w}x${h}|${fontsVersion}`;
  const hit = fieldCache.get(key);
  if (hit) return hit;
  const { data } = textCoverage(spec, w, h);
  const toInside = new Float64Array(w * h);
  const toOutside = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const inside = data[i * 4 + 3] >= 128;
    toInside[i] = inside ? 0 : INF;
    toOutside[i] = inside ? INF : 0;
  }
  edt2d(toInside, w, h);
  edt2d(toOutside, w, h);
  const values = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255;
    let d: number;
    // Partly covered pixels sit on the edge: their coverage says how far across it they are.
    if (a > 0.02 && a < 0.98) d = 0.5 - a;
    else if (a >= 0.5) d = -(Math.sqrt(toOutside[i]) - 0.5);
    else d = Math.sqrt(toInside[i]) - 0.5;
    values[i] = d / h;
  }
  const field = { values, w, h };
  if (fieldCache.size > 10) fieldCache.delete(fieldCache.keys().next().value as string);
  fieldCache.set(key, field);
  return field;
}

const blurCache = new WeakMap<Field, Map<number, Float32Array>>();

/** A box-blurred copy of a field (three passes each way, close to a Gaussian). Cached per field. */
export function blurredField(f: Field, radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius));
  let byR = blurCache.get(f);
  if (!byR) blurCache.set(f, (byR = new Map()));
  const hit = byR.get(r);
  if (hit) return hit;
  const { w, h } = f;
  const a = Float32Array.from(f.values);
  const b = new Float32Array(w * h);
  const pass = (src: Float32Array, dst: Float32Array, horizontal: boolean) => {
    const n = horizontal ? w : h;
    const lines = horizontal ? h : w;
    const at = (line: number, i: number) => (horizontal ? line * w + i : i * w + line);
    for (let line = 0; line < lines; line++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[at(line, Math.min(n - 1, Math.max(0, i)))];
      for (let i = 0; i < n; i++) {
        dst[at(line, i)] = sum / (2 * r + 1);
        sum += src[at(line, Math.min(n - 1, i + r + 1))] - src[at(line, Math.max(0, i - r))];
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, true);
    pass(b, a, false);
  }
  byR.set(r, a);
  return a;
}

/** Bilinear sample of a field-shaped grid at grid coordinates. */
export function sampleGrid(values: ArrayLike<number>, w: number, h: number, gx: number, gy: number): number {
  const x = Math.min(w - 1.0001, Math.max(0, gx));
  const y = Math.min(h - 1.0001, Math.max(0, gy));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const k = j * w + i;
  return (values[k] * (1 - u) + values[k + 1] * u) * (1 - v) + (values[k + w] * (1 - u) + values[k + w + 1] * u) * v;
}

/** Sample a field at artwork fractions (0..1 from the top-left). */
export function fieldAt(f: Field, x: number, y: number, values: ArrayLike<number> = f.values): number {
  return sampleGrid(values, f.w, f.h, x * f.w - 0.5, y * f.h - 0.5);
}

/** Ramer–Douglas–Peucker on a polyline (x0, y0, …); a closed loop's ends are both kept. */
export function simplify(p: number[], tolerance: number): number[] {
  const n = p.length / 2;
  if (n <= 3) return p;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  const t2 = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = p[a * 2];
    const ay = p[a * 2 + 1];
    const dx = p[b * 2] - ax;
    const dy = p[b * 2 + 1] - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      // Distance to the segment (not the infinite line), so loops and hairpins simplify safely.
      const px = p[i * 2] - ax;
      const py = p[i * 2 + 1] - ay;
      const t = len2 > 1e-12 ? Math.min(1, Math.max(0, (px * dx + py * dy) / len2)) : 0;
      const d2 = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d2 > worst) {
        worst = d2;
        at = i;
      }
    }
    if (at >= 0 && worst > t2) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
  return out;
}

export interface Line {
  /** x0, y0, x1, y1… in artwork pixels. */
  points: number[];
  closed: boolean;
}

/**
 * Where a field crosses `level`, as lines in artwork pixels (`W` × `H`), simplified.
 * Closed loops are turned so the side below `level` (inside) is always on the same hand,
 * so a plain fill of all loops together keeps holes open.
 */
export function fieldLines(f: Field, values: Float32Array, level: number, W: number, H: number, tolerance = 0.3): Line[] {
  const out: Line[] = [];
  for (const c of contourLines(values, f.w - 1, f.h - 1, level)) {
    let pts = c.points;
    if (pts.length < 6) continue;
    if (c.closed) {
      // The longest segment's normal tells which side is inside.
      let best = 0;
      let at = 0;
      const n = pts.length / 2;
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n;
        const l = (pts[j * 2] - pts[k * 2]) ** 2 + (pts[j * 2 + 1] - pts[k * 2 + 1]) ** 2;
        if (l > best) {
          best = l;
          at = k;
        }
      }
      const j = (at + 1) % n;
      const dx = pts[j * 2] - pts[at * 2];
      const dy = pts[j * 2 + 1] - pts[at * 2 + 1];
      const len = Math.sqrt(best) || 1;
      const mx = (pts[j * 2] + pts[at * 2]) / 2 - (dy / len) * 0.6;
      const my = (pts[j * 2 + 1] + pts[at * 2 + 1]) / 2 + (dx / len) * 0.6;
      if (sampleGrid(values, f.w, f.h, mx, my) > level) {
        const r: number[] = [];
        for (let k = n - 1; k >= 0; k--) r.push(pts[k * 2], pts[k * 2 + 1]);
        pts = r;
      }
    }
    pts = simplify(pts, tolerance);
    const sx = W / f.w;
    const sy = H / f.h;
    const mapped = pts.map((v, k) => (k % 2 === 0 ? (v + 0.5) * sx : (v + 0.5) * sy));
    if (c.closed && mapped.length >= 4) {
      // simplify keeps both ends of a closed loop; drop the duplicate.
      const L = mapped.length;
      if (Math.abs(mapped[0] - mapped[L - 2]) < 1e-6 && Math.abs(mapped[1] - mapped[L - 1]) < 1e-6) mapped.length = L - 2;
    }
    out.push({ points: mapped, closed: c.closed });
  }
  return out;
}

/** Path data for contour lines: smooth curves for closed loops (good for fills), straight runs for open ones. */
export function linesPath(lines: Line[], smooth = true): string {
  let d = '';
  for (const l of lines) {
    if (l.points.length < 6) continue;
    if (smooth && l.closed) d += smoothPath(l.points, true, 0.5);
    else {
      d += `M${fmt(l.points[0])} ${fmt(l.points[1])}`;
      for (let i = 2; i < l.points.length; i += 2) d += `L${fmt(l.points[i])} ${fmt(l.points[i + 1])}`;
      if (l.closed) d += 'Z';
    }
  }
  return d;
}

/** Path data for a circle drawn as two arcs (circles as paths tile identically). */
export function circlePath(x: number, y: number, r: number): string {
  return `M${fmt(x + r)} ${fmt(y)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x - r)} ${fmt(y)}A${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x + r)} ${fmt(y)}Z`;
}

/** Path data for an axis-aligned rectangle. */
export function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${fmt(x)} ${fmt(y)}h${fmt(w)}v${fmt(h)}h${fmt(-w)}Z`;
}

/** Coverage of text on a coarse grid (0..1 per cell), averaged from a finer rendering. Cached by textCoverage. */
export function cellCoverage(spec: TextSpec, cols: number, rows: number, sub = 4): Float32Array {
  const w = cols * sub;
  const h = rows * sub;
  const { data } = textCoverage(spec, w, h);
  const out = new Float32Array(cols * rows);
  const norm = 1 / (sub * sub * 255);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      let sum = 0;
      for (let y = 0; y < sub; y++) {
        const row = (j * sub + y) * w + i * sub;
        for (let x = 0; x < sub; x++) sum += data[(row + x) * 4 + 3];
      }
      out[j * cols + i] = sum * norm;
    }
  }
  return out;
}
