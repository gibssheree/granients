import { bakeRamp, rgbToHex } from './color';
import { createNoise, type Noise } from './noise';
import { createRng, type Rng } from './rng';
import type { EngineContext, Frame, Generator, GeneratorCaps, PaletteSpec, ParamSchema } from './types';

export interface Style {
  fill?: string | null;
  stroke?: string | null;
  /** Stroke width in artwork pixels. Multiply by `surface.unit` to stay resolution-independent. */
  width?: number;
  opacity?: number;
  cap?: 'butt' | 'round' | 'square';
  join?: 'miter' | 'round' | 'bevel';
  dash?: number[];
}

export interface TextStyle {
  /** Font size in artwork pixels. Multiply by `surface.unit` to stay resolution-independent. */
  size: number;
  font?: 'sans' | 'serif' | 'mono' | 'condensed';
  /** 100 (thin) to 900 (black). The sans font is variable, so any value in between works. */
  weight?: number;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  baseline?: 'alphabetic' | 'middle' | 'top' | 'bottom';
  /** Extra space between letters, in artwork pixels. */
  letterSpacing?: number;
  fill?: string | null;
  stroke?: string | null;
  width?: number;
  opacity?: number;
}

export const FONT_FAMILIES: Record<NonNullable<TextStyle['font']>, string> = {
  sans: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  condensed: '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif',
};

export function cssFont(style: TextStyle): string {
  return `${style.italic ? 'italic ' : ''}${Math.round(style.weight ?? 400)} ${Math.max(0.5, style.size)}px ${FONT_FAMILIES[style.font ?? 'sans']}`;
}

let measurer: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;

/** Width of a line of text in artwork pixels, the same on every surface. */
export function measureText(text: string, style: TextStyle): number {
  if (!measurer) {
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : typeof document !== 'undefined' ? document.createElement('canvas') : null;
    measurer = (c?.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null) ?? null;
  }
  if (!measurer) return text.length * style.size * 0.55 + Math.max(0, text.length - 1) * (style.letterSpacing ?? 0);
  measurer.font = cssFont(style);
  return measurer.measureText(text).width + Math.max(0, text.length - 1) * (style.letterSpacing ?? 0);
}

/**
 * Bumped when web fonts finish loading, so cached drawings that used a fallback font are redrawn.
 * Text drawn before a font has loaded uses the next family in the list.
 */
export let fontsVersion = 0;
if (typeof document !== 'undefined' && document.fonts) {
  document.fonts.addEventListener('loadingdone', () => fontsVersion++);
}

export interface GroupOptions {
  opacity?: number;
  translate?: [number, number];
  /** Radians, clockwise. Applied after `translate`. */
  rotate?: number;
  scale?: number | [number, number];
  /**
   * Clip everything in the group to a rectangle `[x, y, w, h]` or to any shape given as SVG path
   * data (`'M… Z'`), in the group's own coordinates. Holes follow the non-zero rule.
   */
  clip?: [number, number, number, number] | string;
}

const n = (v: number) => (Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '0');


/**
 * Drawing calls shared by the Canvas and SVG backends, so one `draw` function renders the preview
 * and exports as real vector SVG. Coordinates are artwork pixels with the origin at the top-left.
 */
export abstract class Surface {
  /** min(width, height) / 1000: multiply sizes by this so they scale with the artwork. */
  readonly unit: number;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.unit = Math.min(width, height) / 1000;
  }

  /** SVG path data, for example `M0 0L10 10Z`. */
  abstract path(d: string, style: Style): void;
  abstract rect(x: number, y: number, w: number, h: number, style: Style, radius?: number): void;
  abstract circle(cx: number, cy: number, r: number, style: Style): void;
  abstract group(opts: GroupOptions, draw: () => void): void;
  /** One line of text. `x`, `y` is the anchor set by `align` and `baseline`. */
  abstract text(text: string, x: number, y: number, style: TextStyle): void;

  /** Width of a line of text in artwork pixels. */
  measure(text: string, style: TextStyle): number {
    return measureText(text, style);
  }

  /** Fill the whole artwork. */
  background(color: string) {
    this.rect(0, 0, this.width, this.height, { fill: color });
  }

  line(x1: number, y1: number, x2: number, y2: number, style: Style) {
    this.path(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, style);
  }

  /** Straight segments through `points` (x0, y0, x1, y1, …). */
  poly(points: ArrayLike<number>, style: Style, closed = false) {
    if (points.length < 4) return;
    let d = `M${n(points[0])} ${n(points[1])}`;
    for (let i = 2; i < points.length; i += 2) d += `L${n(points[i])} ${n(points[i + 1])}`;
    this.path(closed ? `${d}Z` : d, style);
  }

  /** A smooth curve through `points` (x0, y0, x1, y1, …). `tension` 0 is straight, 1 is loose. */
  curve(points: ArrayLike<number>, style: Style, closed = false, tension = 0.5) {
    this.path(smoothPath(points, closed, tension), style);
  }
}

/** Path data for a smooth (Catmull-Rom) curve through the points. */
export function smoothPath(points: ArrayLike<number>, closed = false, tension = 0.5): string {
  const count = points.length >> 1;
  if (count < 2) return '';
  if (count === 2) return `M${n(points[0])} ${n(points[1])}L${n(points[2])} ${n(points[3])}`;
  const at = (i: number) => {
    const k = closed ? ((i % count) + count) % count : Math.max(0, Math.min(count - 1, i));
    return [points[k * 2], points[k * 2 + 1]];
  };
  const t = tension / 3;
  let d = `M${n(points[0])} ${n(points[1])}`;
  const segments = closed ? count : count - 1;
  for (let i = 0; i < segments; i++) {
    const [x0, y0] = at(i - 1);
    const [x1, y1] = at(i);
    const [x2, y2] = at(i + 1);
    const [x3, y3] = at(i + 2);
    d += `C${n(x1 + (x2 - x0) * t)} ${n(y1 + (y2 - y0) * t)} ${n(x2 - (x3 - x1) * t)} ${n(y2 - (y3 - y1) * t)} ${n(x2)} ${n(y2)}`;
  }
  return closed ? `${d}Z` : d;
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export class CanvasSurface extends Surface {
  constructor(
    private ctx: Ctx2D,
    width: number,
    height: number,
  ) {
    super(width, height);
  }

  private paint(style: Style, fill: () => void, stroke: () => void) {
    const ctx = this.ctx;
    const dim = style.opacity !== undefined && style.opacity < 1;
    if (dim) {
      ctx.save();
      ctx.globalAlpha *= Math.max(0, style.opacity!);
    }
    if (style.fill) {
      ctx.fillStyle = style.fill;
      fill();
    }
    if (style.stroke && (style.width ?? 1) > 0) {
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = style.width ?? 1;
      ctx.lineCap = style.cap ?? 'butt';
      ctx.lineJoin = style.join ?? 'miter';
      ctx.setLineDash(style.dash ?? []);
      stroke();
    }
    if (dim) ctx.restore();
  }

  path(d: string, style: Style) {
    if (!d) return;
    const p = new Path2D(d);
    this.paint(
      style,
      () => this.ctx.fill(p),
      () => this.ctx.stroke(p),
    );
  }

  rect(x: number, y: number, w: number, h: number, style: Style, radius = 0) {
    if (radius > 0) {
      const p = new Path2D();
      p.roundRect(x, y, w, h, radius);
      this.paint(
        style,
        () => this.ctx.fill(p),
        () => this.ctx.stroke(p),
      );
    } else {
      this.paint(
        style,
        () => this.ctx.fillRect(x, y, w, h),
        () => this.ctx.strokeRect(x, y, w, h),
      );
    }
  }

  circle(cx: number, cy: number, r: number, style: Style) {
    if (r <= 0) return;
    const p = new Path2D();
    p.arc(cx, cy, r, 0, Math.PI * 2);
    this.paint(
      style,
      () => this.ctx.fill(p),
      () => this.ctx.stroke(p),
    );
  }

  text(text: string, x: number, y: number, style: TextStyle) {
    if (!text) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.font = cssFont(style);
    ctx.textAlign = style.align ?? 'left';
    ctx.textBaseline = style.baseline ?? 'alphabetic';
    const spacing = style.letterSpacing ?? 0;
    if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
    if (style.opacity !== undefined) ctx.globalAlpha *= Math.max(0, style.opacity);
    if (style.fill) {
      ctx.fillStyle = style.fill;
      ctx.fillText(text, x, y);
    }
    if (style.stroke && (style.width ?? 1) > 0) {
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = style.width ?? 1;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
    }
    ctx.restore();
  }

  group(opts: GroupOptions, draw: () => void) {
    const ctx = this.ctx;
    ctx.save();
    if (opts.opacity !== undefined) ctx.globalAlpha *= Math.max(0, opts.opacity);
    if (opts.translate) ctx.translate(opts.translate[0], opts.translate[1]);
    if (opts.rotate) ctx.rotate(opts.rotate);
    if (opts.scale !== undefined) {
      const [sx, sy] = typeof opts.scale === 'number' ? [opts.scale, opts.scale] : opts.scale;
      ctx.scale(sx, sy);
    }
    if (typeof opts.clip === 'string') {
      if (opts.clip) ctx.clip(new Path2D(opts.clip));
    } else if (opts.clip) {
      ctx.beginPath();
      ctx.rect(...opts.clip);
      ctx.clip();
    }
    draw();
    ctx.restore();
  }
}

export class SvgSurface extends Surface {
  private out: string[] = [];
  private defs: string[] = [];
  private clips = 0;
  /** `idPrefix` keeps clip-path ids unique when several layers share one SVG file. */
  constructor(
    width: number,
    height: number,
    private idPrefix = 'l',
  ) {
    super(width, height);
  }

  private attrs(style: Style): string {
    let a = ` fill="${style.fill ?? 'none'}"`;
    if (style.stroke && (style.width ?? 1) > 0) {
      a += ` stroke="${style.stroke}" stroke-width="${n(style.width ?? 1)}"`;
      if (style.cap && style.cap !== 'butt') a += ` stroke-linecap="${style.cap}"`;
      if (style.join && style.join !== 'miter') a += ` stroke-linejoin="${style.join}"`;
      if (style.dash?.length) a += ` stroke-dasharray="${style.dash.map(n).join(' ')}"`;
    }
    if (style.opacity !== undefined && style.opacity < 1) a += ` opacity="${n(Math.max(0, style.opacity))}"`;
    return a;
  }

  path(d: string, style: Style) {
    if (d) this.out.push(`<path d="${d}"${this.attrs(style)}/>`);
  }
  rect(x: number, y: number, w: number, h: number, style: Style, radius = 0) {
    this.out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${radius > 0 ? ` rx="${n(radius)}"` : ''}${this.attrs(style)}/>`);
  }
  circle(cx: number, cy: number, r: number, style: Style) {
    if (r > 0) this.out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"${this.attrs(style)}/>`);
  }
  text(text: string, x: number, y: number, style: TextStyle) {
    if (!text) return;
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const anchor = style.align === 'center' ? 'middle' : style.align === 'right' ? 'end' : 'start';
    const base = { alphabetic: 'alphabetic', middle: 'central', top: 'hanging', bottom: 'text-after-edge' }[style.baseline ?? 'alphabetic'];
    let a = ` x="${n(x)}" y="${n(y)}" font-family='${FONT_FAMILIES[style.font ?? 'sans']}' font-size="${n(style.size)}" font-weight="${Math.round(style.weight ?? 400)}"`;
    if (style.italic) a += ' font-style="italic"';
    if (anchor !== 'start') a += ` text-anchor="${anchor}"`;
    if (base !== 'alphabetic') a += ` dominant-baseline="${base}"`;
    if (style.letterSpacing) a += ` letter-spacing="${n(style.letterSpacing)}"`;
    a += ` fill="${style.fill ?? 'none'}"`;
    if (style.stroke && (style.width ?? 1) > 0) a += ` stroke="${style.stroke}" stroke-width="${n(style.width ?? 1)}" stroke-linejoin="round"`;
    if (style.opacity !== undefined && style.opacity < 1) a += ` opacity="${n(Math.max(0, style.opacity))}"`;
    this.out.push(`<text${a}>${escaped}</text>`);
  }

  group(opts: GroupOptions, draw: () => void) {
    const transform: string[] = [];
    if (opts.translate) transform.push(`translate(${n(opts.translate[0])} ${n(opts.translate[1])})`);
    if (opts.rotate) transform.push(`rotate(${n((opts.rotate * 180) / Math.PI)})`);
    if (opts.scale !== undefined) {
      const [sx, sy] = typeof opts.scale === 'number' ? [opts.scale, opts.scale] : opts.scale;
      transform.push(`scale(${n(sx)} ${n(sy)})`);
    }
    let a = '';
    if (transform.length) a += ` transform="${transform.join(' ')}"`;
    if (opts.opacity !== undefined && opts.opacity < 1) a += ` opacity="${n(Math.max(0, opts.opacity))}"`;
    if (opts.clip) {
      const id = `${this.idPrefix}-clip${this.clips++}`;
      if (typeof opts.clip === 'string') {
        this.defs.push(`<clipPath id="${id}"><path d="${opts.clip}"/></clipPath>`);
      } else {
        const [x, y, w, h] = opts.clip;
        this.defs.push(`<clipPath id="${id}"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/></clipPath>`);
      }
      a += ` clip-path="url(#${id})"`;
    }
    this.out.push(`<g${a}>`);
    draw();
    this.out.push('</g>');
  }

  /** The drawing as SVG markup, without the outer `<svg>` element. */
  markup(): string {
    return (this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '') + this.out.join('');
  }
}

/* ---------------------------------------------------------------- renderer */

/** What a vector `draw` function receives besides the surface. */
export interface VectorFrame extends Frame {
  /** Seeded, and restarted for every draw, so the same frame always draws the same thing. */
  rng: Rng;
  noise: Noise;
  /** The palette's colours as hex strings. */
  colors: string[];
  /** Colour along the palette gradient, 0..1, as hex. */
  ramp(t: number): string;
  /** An angle in radians that makes `cycles` whole turns per loop: use it for motion that loops exactly. */
  turn(cycles?: number, offset?: number): number;
}

export interface VectorDef {
  id: string;
  name: string;
  params: ParamSchema;
  palette?: PaletteSpec;
  caps?: Partial<GeneratorCaps>;
  /** False if the drawing never changes over time; it is then drawn once and cached. Default true. */
  animated?: boolean;
  /**
   * Draw the layer. Must depend only on the frame (use `f.rng`, never `Math.random`), and animate
   * through `f.phase` / `f.turn()` / `f.noise.loop2()` so it loops exactly.
   */
  draw(s: Surface, f: VectorFrame): void;
}

export function vectorFrame(frame: Frame): VectorFrame {
  const stops = frame.palette?.stops ?? [];
  let baked: Uint8Array | null = null;
  return {
    ...frame,
    rng: createRng(frame.seed || 1),
    noise: createNoise(frame.seed || 1),
    colors: stops.length ? stops.map((s) => s.color) : ['#ffffff'],
    ramp(t) {
      if (!frame.palette || stops.length === 0) return '#ffffff';
      baked ??= bakeRamp(frame.palette);
      const i = Math.round(Math.min(1, Math.max(0, t)) * 255) * 4;
      return rgbToHex([baked[i] / 255, baked[i + 1] / 255, baked[i + 2] / 255]);
    },
    turn: (cycles = 1, offset = 0) => Math.PI * 2 * (Math.round(cycles) * frame.phase) + offset,
  };
}

const BLIT_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_tex;
out vec4 fragColor;
void main() { fragColor = texelFetch(u_tex, ivec2(gl_FragCoord.xy), 0); }`;

/**
 * Build a renderer that draws with paths and shapes. The preview rasterises it on a 2D canvas;
 * the same `draw` function produces the SVG export.
 */
export function defineVector(def: VectorDef): Generator {
  const animated = def.animated ?? true;
  return {
    id: def.id,
    name: def.name,
    kind: 'vector',
    params: def.params,
    palette: def.palette,
    caps: { loop: 'exact', tile: 'free', vector: true, exports: ['svg'], ...def.caps },
    source: def.draw.toString(),
    svg(frame, idPrefix) {
      const surface = new SvgSurface(frame.width, frame.height, idPrefix);
      def.draw(surface, vectorFrame(frame));
      return surface.markup();
    },
    create(ctx: EngineContext) {
      const gl = ctx.gl;
      const blit = ctx.program(BLIT_FRAG);
      let canvas: OffscreenCanvas | HTMLCanvasElement | null = null;
      let c2d: Ctx2D | null = null;
      let texture: WebGLTexture | null = null;
      let last: unknown[] = [];
      /** The whole artwork, drawn once for the tiles of a large export. */
      let full: { canvas: OffscreenCanvas | HTMLCanvasElement; key: unknown[] } | null = null;

      const makeCanvas = (w: number, h: number) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
      const drawInto = (target: Ctx2D, w: number, h: number, x: number, y: number, frame: Frame) => {
        target.setTransform(1, 0, 0, 1, 0, 0);
        target.globalAlpha = 1;
        target.clearRect(0, 0, w, h);
        target.translate(-x, -y);
        def.draw(new CanvasSurface(target, frame.width, frame.height), vectorFrame(frame));
      };
      const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);

      return {
        render(frame, target) {
          const { x, y, w, h } = frame.tile;
          const key = [frame.params, frame.palette, frame.seed, x, y, w, h, frame.width, frame.height, animated ? frame.time : 0, frame.duration, fontsVersion];
          if (!same(key, last) || !texture) {
            if (!canvas || canvas.width !== w || canvas.height !== h) {
              canvas = makeCanvas(w, h);
              c2d = canvas.getContext('2d') as Ctx2D | null;
            }
            if (!c2d) throw new Error('This browser cannot create a 2D drawing surface.');
            const whole = x === 0 && y === 0 && w === frame.width && h === frame.height;
            if (whole) {
              full = null;
              drawInto(c2d, w, h, 0, 0, frame);
            } else {
              // A tile of a large export. Browsers anti-alias a small canvas differently from a big one
              // (Safari even switches between GPU and CPU drawing by size), so draw the whole artwork
              // once and copy this tile out of it: the tiles then match the single picture exactly.
              const fullKey = [frame.params, frame.palette, frame.seed, frame.width, frame.height, animated ? frame.time : 0, frame.duration, fontsVersion];
              if (!full || !same(full.key, fullKey)) {
                full = null;
                const big = makeCanvas(frame.width, frame.height);
                const bigCtx = big.getContext('2d') as Ctx2D | null;
                if (bigCtx) {
                  drawInto(bigCtx, frame.width, frame.height, 0, 0, frame);
                  full = { canvas: big, key: fullKey };
                }
              }
              if (full) {
                c2d.setTransform(1, 0, 0, 1, 0, 0);
                c2d.globalAlpha = 1;
                c2d.imageSmoothingEnabled = false;
                c2d.clearRect(0, 0, w, h);
                c2d.drawImage(full.canvas as CanvasImageSource, x, y, w, h, 0, 0, w, h);
              } else {
                // Too big for one canvas in this browser: draw just the tile.
                drawInto(c2d, w, h, x, y, frame);
              }
            }

            texture ??= ctx.createTexture(1, 1, null, { filter: 'nearest' });
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas as TexImageSource);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            last = key;
          }
          ctx.bind(target);
          blit.use();
          blit.tex('u_tex', 0, texture);
          ctx.drawFullscreen();
        },
        dispose() {
          ctx.deleteTexture(texture);
          texture = null;
          canvas = null;
          c2d = null;
          full = null;
        },
      };
    },
  };
}
