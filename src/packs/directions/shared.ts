/** Helpers shared by the art-direction renderers. This file registers nothing itself. */
import { loopArea, textOutlines, type TextSpec } from '@/engine/text';
import type { Surface, TextStyle } from '@/engine/vector';
import { fmt } from '../retro/shared';

export { loopArea };

export {
  Local,
  TAU,
  at,
  byChroma,
  byLightness,
  circlePath,
  cleanText,
  clamp01,
  cycles,
  disc,
  ellipsePath,
  fitSize,
  fmt,
  fract,
  ground,
  hash,
  inkOn,
  lerp,
  lightness,
  mix,
  polyPath,
  readable,
  shade,
  smoothstep,
  spin,
  starPoints,
  taperPath,
  wavePoints,
} from '../retro/shared';

/** Path data for the whole artwork (with one extra corner, so tiles anti-alias alike) minus rectangular holes. */
export function groundWithHoles(W: number, H: number, holes: [number, number, number, number][]): string {
  let d = `M-2 -2L${fmt(W + 2)} -2L${fmt(W + 2)} ${fmt(H + 2)}L-2 ${fmt(H + 2)}L-4 ${fmt(H / 2)}Z`;
  // Holes run the other way round, so the non-zero rule cuts them out.
  for (const [x, y, w, h] of holes) d += `M${fmt(x)} ${fmt(y)}L${fmt(x)} ${fmt(y + h)}L${fmt(x + w)} ${fmt(y + h)}L${fmt(x + w)} ${fmt(y)}Z`;
  return d;
}

/** Path data for a rectangle, clockwise. */
export function rectPath(x: number, y: number, w: number, h: number): string {
  return `M${fmt(x)} ${fmt(y)}L${fmt(x + w)} ${fmt(y)}L${fmt(x + w)} ${fmt(y + h)}L${fmt(x)} ${fmt(y + h)}Z`;
}

/** Points of a closed loop with its direction set: clockwise (positive area, y down) or the reverse. */
function oriented(pts: number[], clockwise: boolean): number[] {
  const cw = loopArea(pts) > 0;
  if (cw === clockwise) return pts.slice();
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
}

export interface Outline {
  /** Each loop in artwork pixels (fresh copies), outer edges clockwise, holes anticlockwise (non-zero fill works). */
  loops: number[][];
  /** Bounding box in artwork pixels. */
  box: [number, number, number, number];
}

/** The letters of `spec` as loops in artwork pixels, ready for paths and clips. */
export function outline(spec: TextSpec, W: number, H: number, detail = 600): Outline {
  const loops = textOutlines(spec, W / H, detail).map((l) => {
    const pts = oriented(l.points, !l.hole);
    for (let i = 0; i < pts.length; i += 2) pts[i] *= W;
    for (let i = 1; i < pts.length; i += 2) pts[i] *= H;
    return pts;
  });
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const l of loops) {
    for (let i = 0; i < l.length; i += 2) {
      x0 = Math.min(x0, l[i]);
      x1 = Math.max(x1, l[i]);
      y0 = Math.min(y0, l[i + 1]);
      y1 = Math.max(y1, l[i + 1]);
    }
  }
  if (!loops.length) return { loops, box: [W / 2, H / 2, 0, 0] };
  return { loops, box: [x0, y0, x1 - x0, y1 - y0] };
}

/** Path data for a set of loops, each moved by `map` (default: unchanged). */
export function loopsPath(loops: number[][], map?: (x: number, y: number) => [number, number]): string {
  let d = '';
  for (const l of loops) {
    if (l.length < 6) continue;
    for (let i = 0; i < l.length; i += 2) {
      const [x, y] = map ? map(l[i], l[i + 1]) : [l[i], l[i + 1]];
      d += `${i === 0 ? 'M' : 'L'}${fmt(x)} ${fmt(y)}`;
    }
    d += 'Z';
  }
  return d;
}

/** Plausible running text for columns of body copy. */
export const COPY_EN =
  'Design is the arrangement of parts into a whole that serves a purpose. The grid brings order to the page and lets the reader move with ease from one idea to the next. Type is set flush left and ragged right, with generous space between columns. Every element has a reason to be where it is, and nothing is added for decoration alone. Contrast of size and weight gives the page a clear voice, while white space lets it breathe. The image and the word work together, each making the other stronger.';
export const COPY_DE =
  'Die Gestaltung ordnet Text und Bild auf einem klaren Raster. Die Schrift steht linksbündig im Flattersatz, die Spalten sind durch grosszügige Abstände getrennt. Jedes Element hat seinen Platz und seine Aufgabe, nichts dient allein der Dekoration. Kontraste von Grösse und Gewicht geben der Seite eine deutliche Stimme, der weisse Raum lässt sie atmen. Bild und Wort wirken zusammen und stärken einander.';

/**
 * Set running text as `lines` flush-left, ragged-right lines inside a column, starting at baseline
 * `y` and at word `offset`. The last line is left short, like the end of a paragraph. Returns the
 * baseline after the last line.
 */
export function setColumn(
  s: Surface,
  text: string,
  x: number,
  y: number,
  width: number,
  lead: number,
  style: TextStyle,
  lines: number,
  offset = 0,
  /** `wrap: false` stops at the end of the text instead of starting it again; `state.k` receives the next word. */
  opts: { wrap?: boolean; state?: { k: number } } = {},
): number {
  const words = text.split(' ');
  const wrap = opts.wrap ?? true;
  const space = s.measure(' ', style);
  let k = Math.abs(Math.round(offset)) % words.length;
  let used = 0;
  for (let n = 0; n < lines; n++) {
    let line = '';
    let w = 0;
    const limit = wrap && n === lines - 1 ? width * 0.55 : width;
    for (let guard = 0; guard < 40; guard++) {
      if (!wrap && used >= words.length) break;
      const word = words[k];
      const ww = s.measure(word, style);
      if (line && w + space + ww > limit) break;
      line = line ? `${line} ${word}` : word;
      w = line === word ? ww : w + space + ww;
      k = (k + 1) % words.length;
      used++;
    }
    if (!line) break;
    s.text(line, x, y, style);
    y += lead;
  }
  if (opts.state) opts.state.k = k;
  return y;
}
