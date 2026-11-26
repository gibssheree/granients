import { defineVector, type Surface } from '@/engine/vector';
import { PAPER_MOODS, TAU, cycles, disc, fmt, ground, hash, lightness, polyPath } from './shared';

/**
 * Recursive subdivision. "Grid split": a rectangle is cut in two again and again, the cut and its
 * position chosen by the seed, giving a Mondrian-like grid whose lines slide gently. "Quadtree":
 * squares split into four wherever a slowly moving field asks for more detail, each leaf
 * holding a disc or a quarter disc.
 */

interface Leaf {
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  id: number;
}

export const generators = [
  defineVector({
    id: 'generative.subdivision',
    name: 'Recursive split',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#d7263d', '#1b4b8f', '#f4c430', '#f5f1e6', '#111111'], moods: PAPER_MOODS },
    params: {
      background: { type: 'color', label: 'Lines', group: 'color', default: '#141414' },
      paper: { type: 'color', label: 'Paper', group: 'color', default: '#f4efe3' },
      mode: {
        type: 'select',
        label: 'Method',
        group: 'shape',
        default: 'split',
        options: [
          { value: 'split', label: 'Grid split' },
          { value: 'quad', label: 'Quadtree' },
        ],
        rand: ['split', 'split', 'quad'],
      },
      depth: { type: 'int', label: 'Depth', group: 'shape', hint: 'How many times a piece may be cut again.', default: 6, min: 2, max: 9, rand: [4, 7], animatable: false },
      chance: { type: 'float', label: 'Splitting', group: 'shape', hint: 'How likely each piece is to be cut.', default: 0.78, min: 0.3, max: 1, rand: [0.6, 0.9] },
      colour: { type: 'float', label: 'Colour', group: 'color', hint: 'Share of pieces filled with a palette colour.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.5] },
      line: { type: 'float', label: 'Line width', group: 'shape', default: 9, min: 0, max: 24, rand: [5, 12] },
      slide: { type: 'float', label: 'Slide', group: 'motion', hint: 'How far the cuts move.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      const rng = f.rng;
      const W = s.width;
      const H = s.height;
      const lineCol = String(p.background);
      const paper = String(p.paper);
      const maxDepth = Number(p.depth);
      const chance = Number(p.chance);
      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      const a = TAU * cyc * f.phase;
      const lw = Number(p.line) * s.unit;
      const hues = f.colors.filter((c) => Math.abs(lightness(c) - lightness(paper)) > 0.08);
      const pool = hues.length ? hues : f.colors;
      const colourShare = Number(p.colour);
      const leaves: Leaf[] = [];
      let id = 0;

      if (p.mode === 'quad') {
        ground(s, paper);
        const size = Math.min(W, H) / 4;
        const nx = Math.ceil(W / size);
        const ny = Math.ceil(H / size);
        const x0 = (W - nx * size) / 2;
        const y0 = (H - ny * size) / 2;
        const travel = cyc * 1.1;
        const slide = Number(p.slide);
        const split = (x: number, y: number, w: number, d: number) => {
          const field = 0.5 + 0.9 * f.noise.loop2((x + w / 2) / W * 2.4, (y + w / 2) / H * 1.6, f.phase, travel * slide + 0.001);
          const want = d < 1 || (d < maxDepth - 1 && field * chance * 1.25 > d / (maxDepth - 1) && w > 10 * s.unit);
          if (want) {
            const h = w / 2;
            split(x, y, h, d + 1);
            split(x + h, y, h, d + 1);
            split(x, y + h, h, d + 1);
            split(x + h, y + h, h, d + 1);
          } else leaves.push({ x, y, w, h: w, depth: d, id: id++ });
        };
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) split(x0 + i * size, y0 + j * size, size, 0);
        const gap = Math.max(lw * 0.35, 1.5 * s.unit);
        const salt = rng.int(0, 9973);
        for (const l of leaves) {
          // A key from the leaf's place in the grid (not its pixels), so exports match the preview.
          const k = Math.round(((l.x - x0) / size) * 64) * 131 + Math.round(((l.y - y0) / size) * 64) * 71 + Math.round((l.w / size) * 64) * 17 + salt;
          const r = l.w / 2 - gap;
          if (r <= 0) continue;
          const cx = l.x + l.w / 2;
          const cy = l.y + l.w / 2;
          const c1 = pool[Math.abs(k) % pool.length];
          const c2 = pool[Math.abs(k * 7 + 3) % pool.length];
          const filled = hash(k, 5) < colourShare + 0.25;
          s.rect(cx - r, cy - r, 2 * r, 2 * r, { fill: filled ? c1 : lineCol }, r * 0.12);
          const motif = Math.abs(k * 31) % 3;
          drawLeafMotif(s, motif, cx, cy, r, filled ? (c2 === c1 ? paper : c2) : paper, Math.abs(k) % 4);
        }
        return;
      }

      // Grid split.
      ground(s, lineCol);
      interface Cut {
        vertical: boolean;
        at: number;
        ph: number;
        a: Cut | null;
        b: Cut | null;
        fill: string;
      }
      const build = (w: number, h: number, d: number): Cut => {
        const big = Math.min(w, h) > 70 * s.unit;
        const can = d < maxDepth && big && (d < 3 || rng.chance(chance - d * 0.03));
        const vertical = w / h > 1.25 ? true : h / w > 1.25 ? false : rng.chance(0.5);
        const fill = rng.chance(colourShare) ? rng.pick(pool) : paper;
        if (!can) return { vertical, at: 0, ph: 0, a: null, b: null, fill };
        const at = rng.pick([1 / 3, 0.5, 2 / 3, 0.25, 0.75, 0.38, 0.62]);
        const aw = vertical ? w * at : w;
        const ah = vertical ? h : h * at;
        const bw = vertical ? w - aw : w;
        const bh = vertical ? h : h - ah;
        return { vertical, at, ph: rng.range(0, TAU), a: build(aw, ah, d + 1), b: build(bw, bh, d + 1), fill };
      };
      const tree = build(W, H, 0);
      const slide = Number(p.slide) * 0.09;
      const paint = (c: Cut, x: number, y: number, w: number, h: number) => {
        if (!c.a || !c.b) {
          const inset = lw / 2;
          // Edges snapped to whole pixels: straight edges between pixels look the same in every tile
          // of a large export, whatever anti-aliasing the browser picks.
          const x0 = Math.round(x + inset);
          const y0 = Math.round(y + inset);
          const x1 = Math.round(x + w - inset);
          const y1 = Math.round(y + h - inset);
          if (x1 > x0 && y1 > y0) s.path(polyPath([x0, y0, x1, y0, x1, y1, x0, y1]), { fill: c.fill });
          return;
        }
        const at = Math.min(0.85, Math.max(0.15, c.at + slide * Math.sin(a + c.ph)));
        if (c.vertical) {
          paint(c.a, x, y, w * at, h);
          paint(c.b, x + w * at, y, w * (1 - at), h);
        } else {
          paint(c.a, x, y, w, h * at);
          paint(c.b, x, y + h * at, w, h * (1 - at));
        }
      };
      const m = lw / 2;
      paint(tree, -m, -m, W + lw, H + lw);
    },
  }),
];

function drawLeafMotif(s: Surface, motif: number, cx: number, cy: number, r: number, fill: string, turn: number) {
  if (motif === 0) disc(s, cx, cy, r * 0.62, { fill });
  else if (motif === 1) {
    const sx = turn & 1 ? 1 : -1;
    const sy = turn & 2 ? 1 : -1;
    const ax = cx + sx * r;
    const ay = cy + sy * r;
    const R = r * 1.6;
    const p1x = ax - sx * R;
    const p2y = ay - sy * R;
    const sweep = sx * sy > 0 ? 1 : 0;
    s.path(`M${fmt(ax)} ${fmt(ay)}L${fmt(p1x)} ${fmt(ay)}A${fmt(R)} ${fmt(R)} 0 0 ${sweep} ${fmt(ax)} ${fmt(p2y)}Z`, { fill });
  } else {
    disc(s, cx, cy, r * 0.62, { stroke: fill, width: r * 0.2 });
  }
}
