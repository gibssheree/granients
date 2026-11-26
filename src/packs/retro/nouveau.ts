import { defineVector, type Surface } from '@/engine/vector';
import { Local, TAU, byLightness, chroma, cycles, disc, fmt, ground, lerp, lightness, mix, shade, smoothstep, spin, taperPath } from './shared';

/**
 * Art Nouveau: a decorative panel in the manner of a Mucha poster. An arched frame holds a great
 * halo of mosaic rings and a rosette, while whiplash vines rise from the corners, curl into spirals
 * and carry leaves and flowers, outlined in dark brown and swaying slowly.
 */

interface Vine {
  pts: number[];
  width: number;
}

/** A whiplash curve: a stem that bows one way, then whips the other way and rolls into a spiral. */
function whiplash(x: number, y: number, angle: number, length: number, bend: number, curl: number, sway: number): Vine {
  const n = 70;
  const ds = length / n;
  const pts: number[] = [x, y];
  let a = angle;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    // A gentle bow first, then the bend reverses and tightens into a spiral at the tip.
    a += (bend * (1 - smoothstep(0.4, 0.7, t)) + curl * smoothstep(0.55, 1, t) + sway * Math.sin(t * Math.PI)) * ds;
    x += Math.cos(a) * ds;
    y += Math.sin(a) * ds;
    pts.push(x, y);
  }
  return { pts, width: length * 0.035 };
}

function lens(L: Local, len: number, w: number, style: { fill: string }) {
  const pts: number[] = [];
  for (let i = 0; i <= 12; i++) pts.push((len * i) / 12, Math.sin((Math.PI * i) / 12) * w);
  for (let i = 11; i > 0; i--) pts.push((len * i) / 12, -Math.sin((Math.PI * i) / 12) * w * 0.55);
  L.poly(pts, style);
}

function flower(s: Surface, x: number, y: number, r: number, petal: string, heart: string, line: string, spin: number) {
  const n = 7;
  for (let i = 0; i < n; i++) {
    const L = new Local(s, x, y, spin + (i * TAU) / n);
    lens(L, r * 1.08, r * 0.42, { fill: line });
    lens(L, r, r * 0.34, { fill: petal });
  }
  disc(s, x, y, r * 0.32, { fill: line });
  disc(s, x, y, r * 0.25, { fill: heart });
}

export const generators = [
  defineVector({
    id: 'retro.nouveau',
    name: 'Art Nouveau panel',
    palette: { mode: 'discrete', min: 4, max: 6, default: ['#4a3426', '#7d8f5b', '#c99a3f', '#b4573a', '#3f6068', '#efe1c0'], moods: ['warm', 'soft', 'cool'] },
    params: {
      vines: { type: 'int', label: 'Vines', group: 'shape', hint: 'Vines rising from each side.', default: 2, min: 1, max: 4, rand: [2, 3], animatable: false },
      flowers: { type: 'bool', label: 'Flowers', group: 'shape', default: true, rand: 0.85 },
      halo: { type: 'bool', label: 'Halo', group: 'shape', default: true, rand: 0.9 },
      curl: { type: 'float', label: 'Curl', group: 'shape', hint: 'How tightly the vines roll into spirals.', default: 1, min: 0.3, max: 2, rand: [0.7, 1.4] },
      sway: { type: 'float', label: 'Sway', group: 'motion', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const sorted = byLightness(f.colors);
      const line = shade(sorted[0], lightness(sorted[0]) > 0.25 ? -0.65 : -0.25);
      const paper = mix(sorted[sorted.length - 1], '#fbf4e2', 0.45);
      const mids = sorted.length > 2 ? sorted.slice(1, -1) : sorted;
      const byC = [...mids].sort((a, b) => chroma(b) - chroma(a));
      const bloom = byC[0];
      const gold = byC[1 % byC.length];
      const leaf = byC[byC.length - 1];
      const leaf2 = byC[Math.max(0, byC.length - 2)];
      const speed = Number(p.speed);
      const k = cycles(0.1 * speed, f.duration);
      const sw = Number(p.sway);
      const rng = f.rng;

      // Ground: a pale panel with a small diamond pattern, as on a decorative poster.
      if (p.ground) {
        ground(s, mix(gold, paper, 0.62));
        const g = 0.06 * m;
        let d = '';
        for (let y = g / 2, r = 0; y < H + g; y += g, r++)
          for (let x = (r % 2) * g * 0.5; x < W + g; x += g) d += `M${fmt(x)} ${fmt(y - g * 0.14)}L${fmt(x + g * 0.1)} ${fmt(y)}L${fmt(x)} ${fmt(y + g * 0.14)}L${fmt(x - g * 0.1)} ${fmt(y)}Z`;
        s.path(d, { fill: mix(gold, paper, 0.4), opacity: 0.7 });
      }

      // Whiplash vines sweeping up from the lower corners, curling into spirals, behind the panel.
      const nv = Number(p.vines);
      const mg = 0.05 * m;
      const aw = Math.min(W - 2 * mg, H * 0.78);
      const specs = Array.from({ length: nv }, (_, i) => ({
        dx: (0.04 + 0.09 * i + rng.range(-0.01, 0.01)) * H,
        len: rng.range(0.8, 0.9) * H * (1 - 0.12 * i),
        bend: rng.range(0.9, 1.3),
        curl: rng.range(20, 26),
        ph: rng.range(0, TAU),
      }));
      const drawVine = (side: number, v: (typeof specs)[number], i: number) => {
        const swayA = (sw * 0.5 * Math.sin(f.turn(k, v.ph))) / v.len;
        const start = W / 2 + side * (aw / 2 + v.dx);
        const vine = whiplash(start, H + 0.02 * H, -Math.PI / 2 + side * 0.4, v.len, (-side * v.bend) / H, (side * v.curl * Number(p.curl)) / H, -side * swayA * 0.45);
        const w0 = 0.05 * m * (1 - 0.12 * i);
        const width = (t: number) => w0 * lerp(1, 0.08, Math.pow(t, 0.8));
        s.path(taperPath(vine.pts, (t) => width(t) + 3.2 * u), { fill: line });
        s.path(taperPath(vine.pts, width), { fill: i % 2 ? leaf2 : leaf });
        const n = vine.pts.length / 2;
        for (let j = 0; j < 4; j++) {
          const idx = Math.floor(n * (0.18 + j * 0.13));
          const x = vine.pts[idx * 2];
          const y = vine.pts[idx * 2 + 1];
          const a = Math.atan2(vine.pts[idx * 2 + 3] - vine.pts[idx * 2 - 1], vine.pts[idx * 2 + 2] - vine.pts[idx * 2 - 2]) + (j % 2 ? 1 : -1) * 0.85 + 0.1 * Math.sin(f.turn(k, v.ph + j));
          const Lf = new Local(s, x, y, a);
          const ll = 0.11 * m * (1 - j * 0.12);
          lens(Lf, ll * 1.06, ll * 0.33, { fill: line });
          lens(Lf, ll, ll * 0.27, { fill: j % 2 ? leaf : leaf2 });
        }
        if (p.flowers) {
          const idx = Math.floor(n * 0.66);
          flower(s, vine.pts[idx * 2], vine.pts[idx * 2 + 1], 0.045 * m, i % 2 ? gold : bloom, paper, line, v.ph + 0.3 * Math.sin(f.turn(k, v.ph)));
        }
      };
      for (const side of [-1, 1]) specs.forEach((v, i) => drawVine(side, v, i));

      // The arched panel.
      const x0 = W / 2 - aw / 2;
      const x1 = W / 2 + aw / 2;
      const ar = aw / 2;
      const yArc = mg + ar;
      const arch = (o: number) => `M${fmt(x0 + o)} ${fmt(H - mg - o)}L${fmt(x0 + o)} ${fmt(yArc)}A${fmt(ar - o)} ${fmt(ar - o)} 0 0 1 ${fmt(x1 - o)} ${fmt(yArc)}L${fmt(x1 - o)} ${fmt(H - mg - o)}Z`;
      s.path(arch(0), { fill: paper, stroke: line, width: 3.5 * u });
      s.path(arch(0.018 * m), { stroke: line, width: 1.5 * u });

      // The halo: mosaic ring, inner rings and a rosette.
      const hx = W / 2;
      const hy = yArc + ar * 0.1;
      const R = ar * 0.8;
      if (p.halo) {
        disc(s, hx, hy, R, { fill: gold, stroke: line, width: 3 * u });
        const segs = 28;
        const turnA = spin(f.phase, k) / (segs / 2);
        for (let i = 0; i < segs; i++) {
          const a0 = turnA + (i * TAU) / segs;
          const a1 = turnA + ((i + 0.5) * TAU) / segs;
          const a2 = turnA + ((i + 1) * TAU) / segs;
          const r0 = R * 0.8;
          const r1 = R * 0.97;
          const pt = (a: number, r: number) => `${fmt(hx + Math.cos(a) * r)} ${fmt(hy + Math.sin(a) * r)}`;
          s.path(`M${pt(a0, r0)}L${pt(a0, r1)}A${fmt(r1)} ${fmt(r1)} 0 0 1 ${pt(a2, r1)}L${pt(a2, r0)}A${fmt(r0)} ${fmt(r0)} 0 0 0 ${pt(a0, r0)}Z`, { fill: i % 2 ? bloom : paper, stroke: line, width: 1.2 * u });
          disc(s, hx + Math.cos(a1) * R * 0.885, hy + Math.sin(a1) * R * 0.885, R * 0.022, { fill: line });
        }
        disc(s, hx, hy, R * 0.8, { fill: mix(leaf2, paper, 0.45), stroke: line, width: 2.4 * u });
        for (let j = 1; j <= 4; j++) disc(s, hx, hy, R * 0.8 * (1 - j * 0.16), { stroke: line, width: 1 * u, fill: null });
        flower(s, hx, hy, R * 0.3, bloom, gold, line, 0.25 * Math.sin(f.turn(k)));
      }

      // A row of lilies along the foot of the panel, swaying.
      const by = H - mg - 0.07 * m;
      const lilies = 5;
      for (let i = 0; i < lilies; i++) {
        const lx = x0 + aw * (0.14 + (0.72 * i) / (lilies - 1));
        const h = (0.1 + 0.035 * Math.sin(i * 2.4 + 1)) * H;
        const swayX = Math.sin(f.turn(k, i * 1.3)) * 0.012 * m * sw;
        const stem = [lx, by, lx + swayX * 0.5, by - h * 0.5, lx + swayX, by - h];
        s.curve(stem, { stroke: line, width: 0.011 * m, cap: 'round' });
        s.curve(stem, { stroke: leaf, width: 0.006 * m, cap: 'round' });
        lens(new Local(s, lx + swayX * 0.4, by - h * 0.35, -Math.PI / 2 + (i % 2 ? 0.6 : -0.6)), 0.06 * m, 0.018 * m, { fill: leaf2 });
        if (p.flowers) flower(s, lx + swayX, by - h, 0.03 * m, i % 2 ? bloom : gold, paper, line, i);
      }
      // A mosaic band across the foot of the panel.
      s.rect(x0, by, aw, 0.07 * m, { fill: gold, stroke: line, width: 2 * u });
      const tiles = 14;
      for (let i = 0; i < tiles; i++) disc(s, x0 + ((i + 0.5) * aw) / tiles, by + 0.035 * m, 0.018 * m, { fill: i % 2 ? bloom : paper, stroke: line, width: 1.2 * u });
    },
  }),
];

