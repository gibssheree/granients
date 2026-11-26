import { createRng, type Rng } from '@/engine/rng';
import { defineVector, type Surface, type VectorFrame } from '@/engine/vector';

/**
 * A row of plants grown from L-systems, drawn like a botanical print. Each species is a rewriting
 * rule applied a few times over (Prusinkiewicz and Lindenmayer, "The Algorithmic Beauty of
 * Plants"), then read by a turtle that draws forward, turns, and saves and restores its place at
 * every branch. Angles and lengths are jittered per plant, stems taper with each branching, leaves
 * sprout along the twigs and flowers open at some tips. A breeze bends every stem in whole cycles.
 */

interface Species {
  axiom: string;
  rules: Record<string, string>;
  iterations: number;
  angle: number;
  /** Leaves per segment at twig level, and whether flowers open at the tips. */
  leafy: number;
  flowers: boolean;
}

const SPECIES: Record<string, Species> = {
  weed: { axiom: 'X', rules: { X: 'F[+X]F[-X]+X', F: 'FF' }, iterations: 6, angle: 20, leafy: 0.5, flowers: true },
  plant: { axiom: 'X', rules: { X: 'F-[[X]+X]+F[+FX]-X', F: 'FF' }, iterations: 5, angle: 22.5, leafy: 0.45, flowers: false },
  fern: { axiom: 'X', rules: { X: 'F[+X][-X]FX', F: 'FF' }, iterations: 6, angle: 26, leafy: 0.9, flowers: false },
  tree: { axiom: 'F', rules: { F: 'F[+F]F[-F][F]' }, iterations: 4, angle: 21, leafy: 0.7, flowers: true },
  bush: { axiom: 'F', rules: { F: 'FF-[-F+F+F]+[+F-F-F]' }, iterations: 3, angle: 22.5, leafy: 0.8, flowers: true },
};
const NAMES = Object.keys(SPECIES);

const expanded = new Map<string, string>();
function expand(name: string): string {
  let s = expanded.get(name);
  if (s) return s;
  const sp = SPECIES[name];
  s = sp.axiom;
  for (let i = 0; i < sp.iterations; i++) {
    let next = '';
    for (const c of s) next += sp.rules[c] ?? c;
    s = next;
  }
  expanded.set(name, s);
  return s;
}

interface Drawing {
  /** Stem polylines by branching depth. */
  stems: string[];
  leaves: string;
  flowers: [number, number, number][];
  top: number;
}

const r2 = (v: number) => Math.round(v * 10) / 10;

/** Read the string with a turtle. Coordinates are in plant units (step 1), y up. */
function grow(name: string, rng: Rng, sway: (depth: number, travelled: number) => number, unitLen: number, x0: number, y0: number, leafScale: number, flowerChance: number): Drawing {
  const sp = SPECIES[name];
  const str = expand(name);
  const base = (sp.angle * Math.PI) / 180;
  const stems: string[] = [];
  let leaves = '';
  const flowers: [number, number, number][] = [];
  let x = x0;
  let y = y0;
  let h = 0;
  let depth = 0;
  let travelled = 0;
  let open = false;
  let top = y0;
  let lastWasF = false;
  const stack: number[] = [];
  const add = (d: number, s: string) => {
    while (stems.length <= d) stems.push('');
    stems[d] += s;
  };
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === 'F') {
      if (!open) {
        add(Math.min(depth, 7), `M${r2(x)} ${r2(y)}`);
        open = true;
      }
      const len = unitLen * (0.85 + 0.3 * rng.next());
      h += sway(depth, travelled) + (rng.next() - 0.5) * 0.06;
      x += Math.sin(h) * len;
      y -= Math.cos(h) * len;
      travelled += len;
      add(Math.min(depth, 7), `L${r2(x)} ${r2(y)}`);
      if (y < top) top = y;
      if (depth >= 2 && rng.next() < sp.leafy * 0.5) {
        // A leaf: two curves meeting at a point, angled off the stem.
        const side = rng.next() < 0.5 ? -1 : 1;
        const la = h + side * (0.7 + 0.4 * rng.next());
        const ll = leafScale * (0.7 + 0.6 * rng.next());
        const tx = x + Math.sin(la) * ll;
        const ty = y - Math.cos(la) * ll;
        const nx = Math.cos(la) * ll * 0.32;
        const ny = Math.sin(la) * ll * 0.32;
        const mx = (x + tx) / 2;
        const my = (y + ty) / 2;
        leaves += `M${r2(x)} ${r2(y)}Q${r2(mx + nx)} ${r2(my + ny)} ${r2(tx)} ${r2(ty)}Q${r2(mx - nx)} ${r2(my - ny)} ${r2(x)} ${r2(y)}Z`;
      }
      lastWasF = true;
    } else if (c === '+' || c === '-') {
      h += (c === '+' ? 1 : -1) * base * (0.8 + 0.4 * rng.next());
    } else if (c === '[') {
      stack.push(x, y, h, depth, travelled);
      depth++;
      open = false;
      lastWasF = false;
    } else if (c === ']') {
      if (lastWasF && depth >= 3 && rng.next() < flowerChance) flowers.push([x, y, rng.next()]);
      travelled = stack.pop()!;
      depth = stack.pop()!;
      h = stack.pop()!;
      y = stack.pop()!;
      x = stack.pop()!;
      open = false;
      lastWasF = false;
    }
  }
  return { stems, leaves, flowers, top };
}

/** Height of a species drawn with unit steps and no breeze (cached), to fit each plant to its size. */
const heights = new Map<string, number>();
function naturalHeight(name: string, seed: number): number {
  const key = `${name}|${seed}`;
  let v = heights.get(key);
  if (v === undefined) {
    const d = grow(name, createRng(seed), () => 0, 1, 0, 0, 0, 0);
    v = Math.max(1, -d.top);
    if (heights.size > 200) heights.clear();
    heights.set(key, v);
  }
  return v;
}

function draw(s: Surface, f: VectorFrame) {
  const p = f.params;
  const W = s.width;
  const H = s.height;
  const u = s.unit;
  s.background(String(p.background));
  // Ink is the darkest palette colour (kept dark whatever the palette), leaves the next, flowers the rest.
  const lum = (hex: string) => {
    const v = parseInt(hex.slice(1), 16);
    return (0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255;
  };
  const byLum = [...f.colors].sort((a, b) => lum(a) - lum(b));
  const darken = (hex: string, k: number) => {
    const v = parseInt(hex.slice(1), 16);
    const c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => Math.round(x * k));
    return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  };
  const ink = lum(byLum[0]) > 0.3 ? darken(byLum[0], 0.3 / lum(byLum[0])) : byLum[0];
  const rest = f.colors.filter((c) => c !== byLum[0]);
  const leaf = rest[0] ?? byLum[0];
  const bloom = rest[1 % Math.max(rest.length, 1)] ?? leaf;
  const accent = rest[2 % Math.max(rest.length, 1)] ?? bloom;

  // A low hill of ground along the bottom.
  const groundY = H * 0.9;
  const gpts: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const x = (i / 24) * W;
    gpts.push(x, groundY + H * 0.025 * f.noise.n2(i * 0.35, 3.1));
  }
  s.path(`M0 ${H}L${gpts.map((v, i) => (i % 2 === 0 ? `${v.toFixed(1)} ` : `${v.toFixed(1)}L`)).join('')}${W} ${H}Z`, { fill: ink, opacity: 0.12 });

  const count = Number(p.count);
  const kind = String(p.kind);
  const wind = Number(p.wind);
  const scale = Number(p.size);
  const rng = f.rng;
  const plants: { name: string; x: number; h: number; seed: number; phase: number }[] = [];
  for (let i = 0; i < count; i++) {
    const name = kind === 'mixed' ? NAMES[Math.floor(rng.next() * NAMES.length)] : kind;
    const t = count > 1 ? i / (count - 1) : 0.5;
    const x = W * (0.12 + 0.76 * t + (rng.next() - 0.5) * 0.5 / Math.max(count, 1));
    plants.push({ name, x, h: H * scale * (0.42 + 0.38 * rng.next()), seed: Math.floor(rng.next() * 1e9), phase: rng.next() * 6.28 });
  }
  // Taller plants behind.
  plants.sort((a, b) => b.h - a.h);
  const strokeBase = Number(p.stroke) * u;
  for (const pl of plants) {
    const natural = naturalHeight(pl.name, pl.seed);
    const unitLen = pl.h / natural;
    const breeze = (depth: number, travelled: number) =>
      wind * 0.0016 * (1 + depth * 0.7) * (Math.sin(f.turn(1, pl.phase + travelled / H * 3)) + 0.4 * Math.sin(f.turn(2, pl.phase * 2 + travelled / H * 7)));
    const groundAt = groundY + H * 0.025 * f.noise.n2((pl.x / W) * 24 * 0.35, 3.1);
    const d = grow(pl.name, createRng(pl.seed), breeze, unitLen, pl.x, groundAt, pl.h * 0.028, SPECIES[pl.name].flowers ? Number(p.flowers) : 0);
    d.stems.forEach((path, depth) => {
      if (path) s.path(path, { stroke: ink, width: Math.max(0.4 * u, strokeBase * Math.pow(0.6, depth) * (pl.h / H) * 6), cap: 'round', join: 'round' });
    });
    if (d.leaves) s.path(d.leaves, { fill: leaf, opacity: 0.85, stroke: ink, width: 0.35 * u });
    for (const [fx, fy, k] of d.flowers) {
      const r = (3.2 + 2.6 * k) * u * scale;
      s.circle(fx, fy, r, { fill: k < 0.7 ? bloom : accent });
      s.circle(fx, fy, r * 0.38, { fill: ink, opacity: 0.6 });
    }
  }
}

export const generators = [
  defineVector({
    id: 'nature.plants',
    name: 'Fractal plants',
    palette: { mode: 'discrete', min: 3, max: 5, default: ['#24382a', '#6f9a54', '#d46a4c', '#e8bf4f'], moods: ['warm', 'cool', 'soft', 'vivid'] },
    params: {
      background: { type: 'color', label: 'Paper', group: 'color', default: '#f2ecdf' },
      kind: {
        type: 'select',
        label: 'Species',
        group: 'shape',
        default: 'mixed',
        options: [
          { value: 'mixed', label: 'Mixed meadow' },
          { value: 'weed', label: 'Wild herb' },
          { value: 'plant', label: 'Sprawling plant' },
          { value: 'fern', label: 'Fern' },
          { value: 'tree', label: 'Sapling' },
          { value: 'bush', label: 'Bush' },
        ],
        rand: ['mixed', 'mixed', 'weed', 'plant', 'fern', 'tree'],
      },
      count: { type: 'int', label: 'Plants', group: 'shape', default: 5, min: 1, max: 9, rand: [3, 7] },
      size: { type: 'float', label: 'Height', group: 'shape', default: 1, min: 0.5, max: 1.3, rand: [0.85, 1.15] },
      stroke: { type: 'float', label: 'Stem weight', group: 'shape', default: 1.6, min: 0.5, max: 4, rand: [1.1, 2.4] },
      flowers: { type: 'float', label: 'Flowers', group: 'texture', default: 0.25, min: 0, max: 0.8, rand: [0.1, 0.4] },
      wind: { type: 'float', label: 'Breeze', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.6] },
    },
    draw,
  }),
];
