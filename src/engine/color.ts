import { parse, converter, formatHsl } from 'culori';
import type { Palette } from './types';

export type RGB = [number, number, number];
export interface Oklch {
  /** 0..1 */
  l: number;
  /** 0..~0.4 */
  c: number;
  /** degrees */
  h: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/* ---------------------------------------------------------- hex <-> sRGB */

export function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  const to = (v: number) =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

/* ------------------------------------------------------- sRGB <-> OKLab */

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toGamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

export function rgbToOklab([r, g, b]: RGB): RGB {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** OKLab to sRGB, not clamped (values outside 0..1 mean out of gamut). */
export function oklabToRgbRaw([L, a, b]: RGB): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

export function oklabToRgb(lab: RGB): RGB {
  const [r, g, b] = oklabToRgbRaw(lab);
  return [clamp01(r), clamp01(g), clamp01(b)];
}

/* ---------------------------------------------------------------- OKLCH */

export function hexToOklch(hex: string): Oklch {
  const [l, a, b] = rgbToOklab(hexToRgb(hex));
  const c = Math.hypot(a, b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l, c, h: c < 1e-4 ? 0 : h };
}

function inGamut([r, g, b]: RGB) {
  const e = 0.0005;
  return r >= -e && r <= 1 + e && g >= -e && g <= 1 + e && b >= -e && b <= 1 + e;
}

/** OKLCH to hex. Out-of-gamut colours keep their lightness and hue and lose chroma. */
export function oklchToHex({ l, c, h }: Oklch): string {
  const rad = (h * Math.PI) / 180;
  const at = (chroma: number): RGB => oklabToRgbRaw([l, chroma * Math.cos(rad), chroma * Math.sin(rad)]);
  let rgb = at(c);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(at(mid))) lo = mid;
      else hi = mid;
    }
    rgb = at(lo);
  }
  return rgbToHex([clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2])]);
}

/** Largest chroma that stays in sRGB for a lightness and hue. */
export function maxChroma(l: number, h: number): number {
  const rad = (h * Math.PI) / 180;
  let lo = 0;
  let hi = 0.4;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklabToRgbRaw([l, mid * Math.cos(rad), mid * Math.sin(rad)]))) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function mixOklab(a: string, b: string, t: number): string {
  const x = rgbToOklab(hexToRgb(a));
  const y = rgbToOklab(hexToRgb(b));
  return rgbToHex(oklabToRgb([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]));
}

/* ------------------------------------------------------ parse and format */

export type ColorFormat = 'hex' | 'rgb' | 'hsl' | 'oklch';

const toRgb = converter('rgb');

/** Accepts hex, rgb(), hsl(), oklch() and CSS names. Returns `#rrggbb`, or null if unreadable. */
export function parseColor(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const bare = /^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(text) ? `#${text}` : text;
  const parsed = parse(bare);
  if (!parsed) return null;
  if (parsed.mode === 'oklch') {
    return oklchToHex({ l: parsed.l, c: parsed.c, h: parsed.h ?? 0 });
  }
  const rgb = toRgb(parsed);
  if (!rgb) return null;
  return rgbToHex([rgb.r, rgb.g, rgb.b]);
}

export function formatColor(hex: string, format: ColorFormat): string {
  switch (format) {
    case 'hex':
      return hex.toLowerCase();
    case 'rgb': {
      const [r, g, b] = hexToRgb(hex).map((v) => Math.round(v * 255));
      return `rgb(${r} ${g} ${b})`;
    }
    case 'hsl': {
      const [r, g, b] = hexToRgb(hex);
      return formatHsl({ mode: 'rgb', r, g, b }).replace(/,\s*/g, ' ');
    }
    case 'oklch': {
      const { l, c, h } = hexToOklch(hex);
      return `oklch(${(l * 100).toFixed(1)}% ${c.toFixed(3)} ${h.toFixed(1)})`;
    }
  }
}

/** Relative luminance, 0..1. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/* ---------------------------------------------------------------- palettes */

export function paletteFromColors(colors: string[]): Palette {
  const n = colors.length;
  return { stops: colors.map((color, i) => ({ color, pos: n > 1 ? i / (n - 1) : 0 })) };
}

export function paletteKey(p: Palette): string {
  let key = '';
  for (const s of p.stops) key += `${s.color}@${s.pos.toFixed(4)};`;
  return key;
}

export function sortedStops(p: Palette) {
  return [...p.stops].sort((a, b) => a.pos - b.pos);
}

/** 256 RGBA pixels, interpolated in OKLab between the stops. */
export function bakeRamp(palette: Palette, size = 256): Uint8Array {
  const out = new Uint8Array(size * 4);
  const stops = sortedStops(palette);
  if (stops.length === 0) {
    out.fill(255);
    return out;
  }
  const labs = stops.map((s) => rgbToOklab(hexToRgb(s.color)));
  let k = 0;
  for (let i = 0; i < size; i++) {
    const t = i / (size - 1);
    while (k < stops.length - 2 && t > stops[k + 1].pos) k++;
    let rgb: RGB;
    if (stops.length === 1 || t <= stops[0].pos) rgb = oklabToRgb(labs[0]);
    else if (t >= stops[stops.length - 1].pos) rgb = oklabToRgb(labs[labs.length - 1]);
    else {
      const a = stops[k];
      const b = stops[k + 1];
      const span = b.pos - a.pos;
      const f = span > 1e-6 ? (t - a.pos) / span : 0;
      const x = labs[k];
      const y = labs[k + 1];
      rgb = oklabToRgb([x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f]);
    }
    out[i * 4] = Math.round(rgb[0] * 255);
    out[i * 4 + 1] = Math.round(rgb[1] * 255);
    out[i * 4 + 2] = Math.round(rgb[2] * 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** Colour at position `t` of a palette, as hex. */
export function sampleRamp(palette: Palette, t: number): string {
  const px = bakeRamp(palette, 64);
  const i = Math.round(clamp01(t) * 63) * 4;
  return rgbToHex([px[i] / 255, px[i + 1] / 255, px[i + 2] / 255]);
}
