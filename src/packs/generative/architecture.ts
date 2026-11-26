import { defineVector, type Surface } from '@/engine/vector';
import { cycles, disc, fmt, ground, hash, mix, shade } from './shared';

/**
 * An isometric city grown from seeded rules: every lot gets a tower, a slab, a stepped block, a
 * cantilevered brutalist block or a small plaza, with heights rising toward a seeded centre.
 * Faces are shaded by orientation; window bands light up and go dark across the evening.
 */

const C30 = Math.cos(Math.PI / 6);
const S30 = 0.5;

interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  color: string;
  /** 0 none, 1 horizontal window bands, 2 vertical slots */
  windows: number;
  key: number;
  /** Plaza tree: drawn as a disc instead of a box. */
  tree?: boolean;
}

export const generators = [
  defineVector({
    id: 'generative.architecture',
    name: 'Isometric city',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#c9c2b6', '#a59d92', '#8a8f99', '#d9cbb0', '#e07a5f', '#3d405b'], moods: ['soft', 'warm', 'cool', 'mono', 'vivid'] },
    params: {
      background: { type: 'color', label: 'Sky', group: 'color', default: '#22273a' },
      ground: { type: 'color', label: 'Ground', group: 'color', default: '#3a3f52' },
      lights: { type: 'color', label: 'Window light', group: 'color', default: '#ffd48a' },
      blocks: { type: 'int', label: 'Blocks', group: 'shape', hint: 'Lots along each side of the city.', default: 9, min: 3, max: 14, rand: [6, 11], animatable: false },
      height: { type: 'float', label: 'Height', group: 'shape', default: 1, min: 0.3, max: 2.5, rand: [0.7, 1.5] },
      density: { type: 'float', label: 'Density', group: 'shape', hint: 'Share of lots that are built on.', default: 0.85, min: 0.3, max: 1, rand: [0.7, 0.95] },
      brutal: { type: 'float', label: 'Brutalism', group: 'shape', hint: 'More stepped and cantilevered concrete blocks.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      lit: { type: 'float', label: 'Lit windows', group: 'light', default: 0.45, min: 0, max: 1, rand: [0.25, 0.65] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      ground(s, String(p.background));
      const rng = f.rng;
      const N = Number(p.blocks);
      const tall = Number(p.height);
      const brutal = Number(p.brutal);
      const colors = f.colors;
      const cxSeed = rng.range(0.3, 0.7) * N;
      const cySeed = rng.range(0.3, 0.7) * N;
      const boxes: Box[][] = [];
      let key = 0;

      for (let gy = 0; gy < N; gy++) {
        for (let gx = 0; gx < N; gx++) {
          const lot: Box[] = [];
          boxes.push(lot);
          const d = Math.hypot(gx + 0.5 - cxSeed, gy + 0.5 - cySeed) / N;
          const centre = Math.max(0, 1 - d * 1.6);
          const col = rng.pick(colors);
          const m = 0.12;
          if (!rng.chance(Number(p.density))) {
            // Plaza with a few trees.
            lot.push({ x0: gx + m, y0: gy + m, z0: 0, x1: gx + 1 - m, y1: gy + 1 - m, z1: 0.03, color: shade(String(p.ground), 0.12), windows: 0, key: key++ });
            const trees = rng.int(1, 3);
            for (let t = 0; t < trees; t++) {
              const tx = gx + rng.range(0.3, 0.7);
              const ty = gy + rng.range(0.3, 0.7);
              lot.push({ x0: tx, y0: ty, z0: 0.03, x1: tx, y1: ty, z1: rng.range(0.12, 0.2), color: mix(rng.pick(colors), '#4f7a52', 0.6), windows: 0, key: key++, tree: true });
            }
            continue;
          }
          const h = (0.25 + 2.6 * Math.pow(centre, 1.6) * rng.range(0.5, 1.15) + rng.range(0, 0.35)) * tall;
          const kind = rng.next();
          const win = rng.chance(0.5) ? 1 : 2;
          if (kind < 0.45 * (1 - brutal * 0.6)) {
            // Tower with a setback crown.
            const w = rng.range(0.55, 0.76);
            const x0 = gx + (1 - w) / 2;
            const y0 = gy + (1 - w) / 2;
            lot.push({ x0, y0, z0: 0, x1: x0 + w, y1: y0 + w, z1: h, color: col, windows: win, key: key++ });
            const w2 = w * rng.range(0.5, 0.75);
            const c2 = (w - w2) / 2;
            lot.push({ x0: x0 + c2, y0: y0 + c2, z0: h, x1: x0 + c2 + w2, y1: y0 + c2 + w2, z1: h + rng.range(0.1, 0.35) * tall, color: shade(col, -0.08), windows: 0, key: key++ });
          } else if (kind < 0.6) {
            // Long slab.
            const along = rng.chance(0.5);
            const a = rng.range(0.72, 0.8);
            const b = rng.range(0.35, 0.5);
            const wx = along ? a : b;
            const wy = along ? b : a;
            const x0 = gx + (1 - wx) / 2;
            const y0 = gy + (1 - wy) / 2;
            lot.push({ x0, y0, z0: 0, x1: x0 + wx, y1: y0 + wy, z1: h * 0.55 + 0.15, color: col, windows: 1, key: key++ });
          } else if (kind < 0.8) {
            // Stepped block.
            let w = rng.range(0.7, 0.78);
            let z = 0;
            const tiers = rng.int(2, 4);
            for (let t = 0; t < tiers; t++) {
              const x0 = gx + (1 - w) / 2;
              const y0 = gy + (1 - w) / 2;
              const th = (h / tiers) * rng.range(0.7, 1.2);
              lot.push({ x0, y0, z0: z, x1: x0 + w, y1: y0 + w, z1: z + th, color: shade(col, -0.05 * t), windows: t % 2 ? 2 : 1, key: key++ });
              z += th;
              w *= rng.range(0.62, 0.8);
            }
          } else {
            // Cantilever: a narrow core carrying a wide block.
            const core = rng.range(0.3, 0.4);
            const x0 = gx + (1 - core) / 2;
            const y0 = gy + (1 - core) / 2;
            const zc = h * rng.range(0.35, 0.55);
            lot.push({ x0, y0, z0: 0, x1: x0 + core, y1: y0 + core, z1: zc, color: shade(col, -0.12), windows: 2, key: key++ });
            const w = rng.range(0.7, 0.8);
            const X0 = gx + (1 - w) / 2;
            const Y0 = gy + (1 - w) / 2;
            lot.push({ x0: X0, y0: Y0, z0: zc, x1: X0 + w, y1: Y0 + w, z1: Math.max(zc + 0.3, h), color: col, windows: 1, key: key++ });
          }
        }
      }

      // Fit the whole city into the picture.
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      const proj = (x: number, y: number, z: number): [number, number] => [(x - y) * C30, (x + y) * S30 - z];
      for (const lot of boxes) {
        for (const b of lot) {
          for (const [x, y, z] of [
            [b.x0, b.y0, b.z1],
            [b.x1, b.y1, b.z0],
            [b.x1, b.y0, b.z0],
            [b.x0, b.y1, b.z0],
          ]) {
            const [X, Y] = proj(x, y, z);
            minX = Math.min(minX, X);
            maxX = Math.max(maxX, X);
            minY = Math.min(minY, Y);
            maxY = Math.max(maxY, Y);
          }
        }
      }
      for (const [x, y] of [
        [0, 0],
        [N, 0],
        [0, N],
        [N, N],
      ]) {
        const [X, Y] = proj(x, y, 0);
        minX = Math.min(minX, X);
        maxX = Math.max(maxX, X);
        minY = Math.min(minY, Y);
        maxY = Math.max(maxY, Y);
      }
      const margin = 60 * s.unit;
      const scale = Math.min((s.width - 2 * margin) / (maxX - minX), (s.height - 2 * margin) / (maxY - minY));
      const ox = (s.width - (maxX + minX) * scale) / 2;
      const oy = (s.height - (maxY + minY) * scale) / 2;
      const P = (x: number, y: number, z: number) => {
        const [X, Y] = proj(x, y, z);
        return `${fmt(ox + X * scale)} ${fmt(oy + Y * scale)}`;
      };
      const quad = (a: number[], b: number[], c: number[], d: number[]) => `M${P(a[0], a[1], a[2])}L${P(b[0], b[1], b[2])}L${P(c[0], c[1], c[2])}L${P(d[0], d[1], d[2])}Z`;

      // Ground plate.
      s.path(quad([0, 0, 0], [N, 0, 0], [N, N, 0], [0, N, 0]), { fill: String(p.ground) });
      s.path(quad([N, 0, 0], [N, N, 0], [N, N, -0.12], [N, 0, -0.12]), { fill: shade(String(p.ground), -0.35) });
      s.path(quad([0, N, 0], [N, N, 0], [N, N, -0.12], [0, N, -0.12]), { fill: shade(String(p.ground), -0.2) });

      const lights = String(p.lights);
      const litShare = Number(p.lit);
      const cyc = cycles(0.06 * Number(p.speed), f.duration);
      const isLit = (k: number, n: number) => {
        const h0 = hash(k, n, 17);
        const v = (h0 + f.phase * cyc * (1 + (hash(k, n, 3) < 0.5 ? 1 : 0))) % 1;
        return v < litShare;
      };

      const drawBox = (sf: Surface, b: Box) => {
        if (b.tree) {
          const [X, Y] = proj(b.x0, b.y0, b.z1);
          disc(sf, ox + X * scale, oy + Y * scale, (b.z1 - b.z0) * scale * 0.9, { fill: b.color });
          return;
        }
        const top = shade(b.color, 0.18);
        const left = b.color;
        const right = shade(b.color, -0.32);
        sf.path(quad([b.x0, b.y0, b.z1], [b.x1, b.y0, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]), { fill: top });
        sf.path(quad([b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]), { fill: left });
        sf.path(quad([b.x1, b.y0, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1], [b.x1, b.y0, b.z1]), { fill: right });
        if (!b.windows) return;
        let on = '';
        let off = '';
        const floor = 0.16;
        const floors = Math.max(1, Math.floor((b.z1 - b.z0 - 0.05) / floor));
        const pad = 0.05;
        if (b.windows === 1) {
          for (let k = 0; k < floors; k++) {
            const z0 = b.z0 + 0.05 + k * floor + floor * 0.3;
            const z1 = z0 + floor * 0.45;
            const lq = quad([b.x0 + pad, b.y1, z0], [b.x1 - pad, b.y1, z0], [b.x1 - pad, b.y1, z1], [b.x0 + pad, b.y1, z1]);
            const rq = quad([b.x1, b.y0 + pad, z0], [b.x1, b.y1 - pad, z0], [b.x1, b.y1 - pad, z1], [b.x1, b.y0 + pad, z1]);
            if (isLit(b.key, k * 2)) on += lq;
            else off += lq;
            if (isLit(b.key, k * 2 + 1)) on += rq;
            else off += rq;
          }
        } else {
          const slots = (w: number) => Math.max(1, Math.round(w / 0.13));
          const z0 = b.z0 + 0.08;
          const z1 = b.z1 - 0.08;
          if (z1 > z0) {
            const nl = slots(b.x1 - b.x0);
            for (let k = 0; k < nl; k++) {
              const a = b.x0 + ((k + 0.3) / nl) * (b.x1 - b.x0);
              const c = b.x0 + ((k + 0.7) / nl) * (b.x1 - b.x0);
              const q = quad([a, b.y1, z0], [c, b.y1, z0], [c, b.y1, z1], [a, b.y1, z1]);
              if (isLit(b.key, 100 + k)) on += q;
              else off += q;
            }
            const nr = slots(b.y1 - b.y0);
            for (let k = 0; k < nr; k++) {
              const a = b.y0 + ((k + 0.3) / nr) * (b.y1 - b.y0);
              const c = b.y0 + ((k + 0.7) / nr) * (b.y1 - b.y0);
              const q = quad([b.x1, a, z0], [b.x1, c, z0], [b.x1, c, z1], [b.x1, a, z1]);
              if (isLit(b.key, 200 + k)) on += q;
              else off += q;
            }
          }
        }
        if (off) sf.path(off, { fill: shade(b.color, -0.5), opacity: 0.55 });
        if (on) sf.path(on, { fill: lights });
      };

      // Painter's order: back to front.
      const order = boxes.map((lot, i) => ({ lot, i, d: (i % N) + Math.floor(i / N) }));
      order.sort((a, b) => a.d - b.d || a.i - b.i);
      for (const { lot } of order) for (const b of lot) drawBox(s, b);
    },
  }),
];
