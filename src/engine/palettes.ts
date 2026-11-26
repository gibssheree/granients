import { hexToOklch, maxChroma, oklchToHex, paletteFromColors, type Oklch } from './color';
import type { Rng } from './rng';
import type { Palette, PaletteSpec } from './types';

export interface NamedPalette {
  id: string;
  name: string;
  mood: 'vivid' | 'soft' | 'dark' | 'warm' | 'cool' | 'mono';
  colors: string[];
}

/** Hand-picked palettes. Randomise draws from these, so results stay tasteful. */
export const PALETTES: NamedPalette[] = [
  { id: 'aurora', name: 'Aurora', mood: 'vivid', colors: ['#1fd8e8', '#2f5bff', '#7b3bff', '#ff1fa8', '#ff2a6d', '#35e04f'] },
  { id: 'borealis', name: 'Borealis', mood: 'cool', colors: ['#19f5a0', '#22d3ee', '#6d5cff', '#e04fd8'] },
  { id: 'sunset', name: 'Sunset', mood: 'warm', colors: ['#2b1055', '#7a2a8c', '#e0456b', '#ff8a4c', '#ffd27a'] },
  { id: 'peach', name: 'Peach Fuzz', mood: 'warm', colors: ['#fff1dc', '#ffd29a', '#ff9838', '#ff4f1a', '#ff7a59', '#ffc078'] },
  { id: 'pastel', name: 'Soft Pastel', mood: 'soft', colors: ['#b9a7ff', '#7fd4ff', '#ff9ecf', '#ffd27a', '#a7f0c5', '#c9b6ff'] },
  { id: 'sorbet', name: 'Sorbet', mood: 'soft', colors: ['#ffd6e0', '#ffe9c7', '#d4f4dd', '#c7e5ff', '#e2d4ff'] },
  { id: 'deep', name: 'Deep Sea', mood: 'dark', colors: ['#06103a', '#0c3a9a', '#1b54d8', '#3a1a86', '#070b2c', '#1fb9dc'] },
  { id: 'midnight', name: 'Midnight', mood: 'dark', colors: ['#0b1026', '#2b3ea8', '#b455d6', '#ffb37a', '#fff4d6'] },
  { id: 'ultraviolet', name: 'Ultraviolet', mood: 'vivid', colors: ['#12063b', '#5b2bff', '#ff3d9a', '#ffb86b', '#fff1d0'] },
  { id: 'neon', name: 'Electric Neon', mood: 'vivid', colors: ['#05010f', '#3a0ca3', '#f72585', '#4cc9f0', '#b8ff3c'] },
  { id: 'acid', name: 'Acid', mood: 'vivid', colors: ['#0d0221', '#00f5d4', '#d4ff1f', '#ff2e97', '#7a04eb'] },
  { id: 'candy', name: 'Candy', mood: 'vivid', colors: ['#ff5f6d', '#ffc371', '#3ad1c9', '#4b6cff'] },
  { id: 'holo', name: 'Hologram', mood: 'soft', colors: ['#a8edea', '#fed6e3', '#d4c1ff', '#b5fffc', '#ffdde1', '#c2e9fb'] },
  { id: 'chrome', name: 'Chrome', mood: 'mono', colors: ['#0c0d10', '#5c6470', '#e8ecf2', '#8a93a3', '#1b1e24', '#f7f9fc'] },
  { id: 'ink', name: 'Ink', mood: 'mono', colors: ['#0a0a0c', '#2a2b31', '#6f717b', '#c9cad1', '#f4f4f6'] },
  { id: 'bone', name: 'Bone', mood: 'mono', colors: ['#f6f1e7', '#e4dccb', '#b9ae98', '#7a705f', '#2d2a24'] },
  { id: 'forest', name: 'Forest', mood: 'cool', colors: ['#06140f', '#0f3d2e', '#1f7a4d', '#7bc96f', '#e9f5c9'] },
  { id: 'moss', name: 'Moss & Clay', mood: 'warm', colors: ['#2f3e2c', '#6b7f4e', '#c9b27c', '#c96f4a', '#f2e6d0'] },
  { id: 'ember', name: 'Ember', mood: 'warm', colors: ['#0d0503', '#5a0f0a', '#c8321a', '#ff8a1f', '#ffe08a'] },
  { id: 'rose', name: 'Rose Gold', mood: 'warm', colors: ['#2a1420', '#8e3b5c', '#e58a9c', '#f5c9b3', '#fff3ea'] },
  { id: 'glacier', name: 'Glacier', mood: 'cool', colors: ['#03121f', '#0e4d6e', '#38a6c8', '#a6e3ee', '#f3fbff'] },
  { id: 'lagoon', name: 'Lagoon', mood: 'cool', colors: ['#022c43', '#053f5e', '#115173', '#1fb7a6', '#ffd700'] },
  { id: 'orchid', name: 'Orchid', mood: 'vivid', colors: ['#1b0a2a', '#5e1f8f', '#c13fd0', '#ff7ac6', '#ffd9f0'] },
  { id: 'citrus', name: 'Citrus', mood: 'vivid', colors: ['#134611', '#3da35d', '#e8fccf', '#ffd23f', '#ee4266'] },
  { id: 'vapor', name: 'Vapor', mood: 'vivid', colors: ['#2d0b59', '#ff71ce', '#01cdfe', '#05ffa1', '#b967ff', '#fffb96'] },
  { id: 'synth', name: 'Synth', mood: 'dark', colors: ['#0a0220', '#2a0a5e', '#b5179e', '#ff5c8a', '#ffd166'] },
  { id: 'dune', name: 'Dune', mood: 'warm', colors: ['#3b2415', '#8a5a34', '#d9a066', '#f0d2a4', '#fbf1de'] },
  { id: 'lilac', name: 'Lilac Haze', mood: 'soft', colors: ['#e8dcff', '#c9b6ff', '#f7c8e8', '#ffe3d1', '#d6f0ff'] },
  { id: 'mint', name: 'Mint Cream', mood: 'soft', colors: ['#e9fff4', '#b8f2d6', '#8fd9e0', '#c8d9ff', '#fdf6e3'] },
  { id: 'duo-blue', name: 'Duotone Blue', mood: 'cool', colors: ['#0a1a5c', '#7de2ff'] },
  { id: 'duo-coral', name: 'Duotone Coral', mood: 'warm', colors: ['#2b0a3d', '#ff7a59'] },
  { id: 'duo-lime', name: 'Duotone Lime', mood: 'vivid', colors: ['#10162f', '#c8ff4d'] },
];

export const PALETTE_BY_ID = new Map(PALETTES.map((p) => [p.id, p]));

/* ----------------------------------------------------------------- harmony */

export type Harmony = 'analogous' | 'complementary' | 'split' | 'triadic' | 'tetradic' | 'monochrome';

export const HARMONIES: { value: Harmony; label: string }[] = [
  { value: 'analogous', label: 'Analogous' },
  { value: 'complementary', label: 'Complementary' },
  { value: 'split', label: 'Split complementary' },
  { value: 'triadic', label: 'Triadic' },
  { value: 'tetradic', label: 'Tetradic' },
  { value: 'monochrome', label: 'Monochrome' },
];

const HUE_OFFSETS: Record<Harmony, number[]> = {
  analogous: [-40, -20, 0, 20, 40],
  complementary: [0, 180],
  split: [0, 150, 210],
  triadic: [0, 120, 240],
  tetradic: [0, 90, 180, 270],
  monochrome: [0],
};

const wrapHue = (h: number) => ((h % 360) + 360) % 360;

/**
 * Build `count` colours from a base colour and a harmony rule.
 * Hues follow the rule; lightness is spread so neighbours stay distinguishable.
 */
export function harmonize(base: string, harmony: Harmony, count: number): string[] {
  const b = hexToOklch(base);
  const offsets = HUE_OFFSETS[harmony];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const hue = wrapHue(b.h + offsets[i % offsets.length]);
    const round = Math.floor(i / offsets.length);
    let l: number;
    let c: number;
    if (harmony === 'monochrome') {
      l = 0.2 + 0.72 * t;
      c = b.c * (0.55 + 0.6 * Math.sin(Math.PI * t));
    } else {
      l = Math.min(0.94, Math.max(0.24, b.l + (round % 2 === 0 ? 0 : 0.16) - 0.1 * round + (t - 0.5) * 0.22));
      c = Math.max(0.05, b.c * (1 - 0.18 * round));
    }
    out.push(oklchToHex({ l, c: Math.min(c, maxChroma(l, hue)), h: hue }));
  }
  return out;
}

/* --------------------------------------------------------------- randomise */

function fitCount(colors: string[], spec: PaletteSpec, rng: Rng, keepCount?: number): string[] {
  const target = keepCount ?? Math.min(spec.max, Math.max(spec.min, colors.length));
  let out = [...colors];
  while (out.length > target) out.splice(rng.int(0, out.length - 1), 1);
  while (out.length < target) {
    // Insert a colour between two neighbours, nudged in hue, so the set stays related.
    const i = rng.int(0, out.length - 1);
    const o: Oklch = hexToOklch(out[i]);
    const hue = wrapHue(o.h + rng.range(18, 46) * (rng.chance(0.5) ? 1 : -1));
    const l = Math.min(0.92, Math.max(0.2, o.l + rng.range(-0.14, 0.14)));
    out.splice(i + 1, 0, oklchToHex({ l, c: Math.min(o.c, maxChroma(l, hue)), h: hue }));
  }
  return out;
}

/**
 * A pleasing palette for a renderer: usually a curated one (sometimes rotated in hue as a set),
 * otherwise a harmony built from a random base. `keepCount` preserves the number of colours.
 */
export function randomPalette(rng: Rng, spec: PaletteSpec, keepCount?: number): Palette {
  let colors: string[];
  // A renderer that limits its moods gets curated palettes only: a free harmony could break its look.
  if (spec.moods || rng.chance(0.72)) {
    const pool = PALETTES.filter((p) => p.colors.length >= spec.min && (!spec.moods || spec.moods.includes(p.mood)));
    colors = [...rng.pick(pool.length ? pool : PALETTES).colors];
    if (rng.chance(0.4)) {
      const turn = rng.range(-60, 60);
      colors = colors.map((hex) => {
        const o = hexToOklch(hex);
        const h = wrapHue(o.h + turn);
        return oklchToHex({ l: o.l, c: Math.min(o.c, maxChroma(o.l, h)), h });
      });
    }
    if (spec.mode === 'discrete' && rng.chance(0.5)) colors = rng.shuffle(colors);
  } else {
    const hue = rng.range(0, 360);
    const l = rng.range(0.55, 0.72);
    const base = oklchToHex({ l, c: maxChroma(l, hue) * rng.range(0.7, 0.95), h: hue });
    const harmony = rng.pick<Harmony>(['analogous', 'analogous', 'split', 'triadic', 'complementary', 'tetradic']);
    colors = harmonize(base, harmony, keepCount ?? rng.int(Math.max(spec.min, 3), Math.min(spec.max, 6)));
    if (spec.mode === 'ramp') colors.sort((a, b) => hexToOklch(a).l - hexToOklch(b).l);
  }
  return paletteFromColors(fitCount(colors, spec, rng, keepCount));
}
