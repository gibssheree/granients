import { contourLines } from './contours';
import type { Rng } from './rng';
import { FONT_FAMILIES, fontsVersion } from './vector';

/**
 * Text as pictures, points and outlines, for typography styles.
 *
 * Text is laid out in the artwork's own proportions: `size` is the cap height as a fraction of the
 * artwork height, positions are 0..1 from the top-left. Everything is drawn with the browser's
 * fonts (Inter for 'sans'), so what you type is what you get.
 */
export interface TextSpec {
  text: string;
  font?: 'sans' | 'serif' | 'mono' | 'condensed';
  /** 100–900. */
  weight?: number;
  italic?: boolean;
  /** Font size as a fraction of the artwork height. */
  size: number;
  /** Extra space between letters, as a fraction of the font size. */
  letterSpacing?: number;
  /** Line height as a multiple of the font size. */
  lineHeight?: number;
  align?: 'left' | 'center' | 'right';
  /** Where the block of text sits, 0..1 from the top-left. Default: the centre. */
  x?: number;
  y?: number;
  /** Shrink the text so the longest line fits this fraction of the width. */
  fitWidth?: number;
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function makeCanvas(w: number, h: number): { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: Ctx2D } {
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Ctx2D | null;
  if (!ctx) throw new Error('This browser cannot draw text offscreen.');
  return { canvas, ctx };
}

/** Draw the text in white on transparent, filling a canvas of `w` × `h` that stands for the whole artwork. */
export function drawTextMask(spec: TextSpec, w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(w, h);
  const lines = (spec.text || ' ').split('\n');
  const family = FONT_FAMILIES[spec.font ?? 'sans'];
  const font = (px: number) => `${spec.italic ? 'italic ' : ''}${Math.round(spec.weight ?? 700)} ${px}px ${family}`;
  let px = Math.max(1, spec.size * h);
  const spacing = (spec.letterSpacing ?? 0) * px;
  ctx.font = font(px);
  const widthOf = (line: string, size: number) => {
    ctx.font = font(size);
    return ctx.measureText(line).width + Math.max(0, line.length - 1) * (spec.letterSpacing ?? 0) * size;
  };
  if (spec.fitWidth) {
    const widest = Math.max(...lines.map((l) => widthOf(l, px)));
    const limit = spec.fitWidth * w;
    if (widest > limit) px *= limit / widest;
  }
  ctx.font = font(px);
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(spec.letterSpacing ?? 0) * px}px`;
  void spacing;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  const align = spec.align ?? 'center';
  ctx.textAlign = align;
  const lh = px * (spec.lineHeight ?? 1.05);
  const cx = (spec.x ?? 0.5) * w;
  const cy = (spec.y ?? 0.5) * h;
  const top = cy - ((lines.length - 1) * lh) / 2;
  lines.forEach((line, i) => ctx.fillText(line, cx, top + i * lh));
  return canvas;
}

const maskCache = new Map<string, { data: Uint8ClampedArray; w: number; h: number }>();

/** The text's coverage (0..255 alpha) on a grid of `w` × `h` covering the artwork. Cached. */
export function textCoverage(spec: TextSpec, w: number, h: number): { data: Uint8ClampedArray; w: number; h: number } {
  const key = `${JSON.stringify(spec)}|${w}x${h}|${fontsVersion}`;
  let hit = maskCache.get(key);
  if (!hit) {
    const canvas = drawTextMask(spec, w, h);
    const ctx = canvas.getContext('2d') as Ctx2D;
    hit = { data: ctx.getImageData(0, 0, w, h).data, w, h };
    if (maskCache.size > 24) maskCache.delete(maskCache.keys().next().value as string);
    maskCache.set(key, hit);
  }
  return hit;
}

/**
 * `count` points spread evenly over the inside of the letters, in particle world coordinates
 * (x 0..aspect, y 0..1). Deterministic for a given `rng`.
 */
export function textPoints(spec: TextSpec, aspect: number, count: number, rng: Rng): Float32Array {
  const h = 360;
  const w = Math.max(8, Math.round(h * aspect));
  const { data } = textCoverage(spec, w, h);
  const inside: number[] = [];
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 128) inside.push(i);
  const out = new Float32Array(count * 2);
  if (inside.length === 0) {
    for (let i = 0; i < count; i++) {
      out[i * 2] = rng.range(0, aspect);
      out[i * 2 + 1] = rng.range(0, 1);
    }
    return out;
  }
  for (let i = 0; i < count; i++) {
    const k = inside[Math.floor(rng.next() * inside.length)];
    out[i * 2] = (((k % w) + rng.next()) / w) * aspect;
    out[i * 2 + 1] = (Math.floor(k / w) + rng.next()) / h;
  }
  return out;
}

export interface TextLoop {
  /** x0, y0, x1, y1… in artwork fractions (0..1 from the top-left). */
  points: number[];
  /** True for the inside edge of a letter (the hole in an O). */
  hole: boolean;
  /** For holes: the index of the outline they cut. */
  parent: number;
}

function area(p: number[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return a / 2;
}

function contains(poly: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Ramer–Douglas–Peucker: keep only the points needed to stay within `tolerance` of the outline. */
function simplify(p: number[], tolerance: number): number[] {
  const n = p.length / 2;
  if (n <= 4) return p;
  const keep = new Uint8Array(n);
  const stack: [number, number][] = [];
  // Treat the closed loop as two halves split at the point farthest from the first.
  let far = 0;
  let best = -1;
  for (let i = 1; i < n; i++) {
    const d = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2;
    if (d > best) {
      best = d;
      far = i;
    }
  }
  keep[0] = keep[far] = keep[n - 1] = 1;
  stack.push([0, far], [far, n - 1]);
  const t2 = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = p[a * 2];
    const ay = p[a * 2 + 1];
    const dx = p[b * 2] - ax;
    const dy = p[b * 2 + 1] - ay;
    const len2 = dx * dx + dy * dy || 1e-12;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = p[i * 2] - ax;
      const py = p[i * 2 + 1] - ay;
      const cross = px * dy - py * dx;
      const d2 = (cross * cross) / len2;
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

const outlineCache = new Map<string, TextLoop[]>();

/**
 * The letters' outlines, traced from a high-resolution rendering: outer edges and holes, as closed
 * loops in artwork fractions. `detail` is the tracing grid's height in cells.
 */
export function textOutlines(spec: TextSpec, aspect: number, detail = 700): TextLoop[] {
  const key = `${JSON.stringify(spec)}|${aspect.toFixed(4)}|${detail}|${fontsVersion}`;
  const hit = outlineCache.get(key);
  if (hit) return hit;
  const h = detail;
  const w = Math.max(8, Math.round(h * aspect));
  const { data } = textCoverage(spec, w, h);
  // Sample coverage at grid corners (one cell larger, so letters touching the edge still close).
  const cols = w + 1;
  const rows = h + 1;
  const values = new Float32Array((cols + 1) * (rows + 1));
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const x = i - 1;
      const y = j - 1;
      values[j * (cols + 1) + i] = x < 0 || y < 0 || x >= w || y >= h ? 0 : data[(y * w + x) * 4 + 3] / 255;
    }
  }
  const raw = contourLines(values, cols, rows, 0.5)
    .filter((c) => c.closed && c.points.length >= 8)
    .map((c) => {
      const pts = c.points.map((v, k) => (k % 2 === 0 ? (v - 1) / w : (v - 1) / h));
      return simplify(pts, 0.25 / h);
    });
  // Depth of nesting decides outline or hole: an O's inner loop sits inside its outer loop.
  const loops: TextLoop[] = raw.map((points) => ({ points, hole: false, parent: -1 }));
  loops.forEach((loop, i) => {
    let depth = 0;
    let parent = -1;
    let parentArea = Infinity;
    loops.forEach((other, j) => {
      if (i === j) return;
      if (contains(other.points, loop.points[0], loop.points[1])) {
        depth++;
        const a = Math.abs(area(other.points));
        if (a < parentArea) {
          parentArea = a;
          parent = j;
        }
      }
    });
    loop.hole = depth % 2 === 1;
    loop.parent = loop.hole ? parent : -1;
  });
  if (outlineCache.size > 16) outlineCache.delete(outlineCache.keys().next().value as string);
  outlineCache.set(key, loops);
  return loops;
}

/** Signed area of a loop (positive is clockwise on screen, y down). */
export const loopArea = area;
