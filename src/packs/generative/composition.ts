import { defineVector } from '@/engine/vector';
import { Local, PAPER_MOODS, TAU, cycles, ground, lightness } from './shared';

/**
 * Compositions of bold shapes in the manner of Kandinsky and the Bauhaus: a dominant circle with
 * halos placed on a third of the sheet, bars and triangles cutting across it, bundles of fine
 * lines, a chequered patch, arcs and scattered dots. Every element, its place and its colour come
 * from the seed; the elements sway gently on the paper.
 */

type Kind = 'halo' | 'circle' | 'ring' | 'triangle' | 'bar' | 'lines' | 'arc' | 'checker' | 'dots' | 'semi' | 'zigzag' | 'comb';

interface Item {
  kind: Kind;
  x: number;
  y: number;
  r: number;
  rot: number;
  c1: string;
  c2: string;
  c3: string;
  n: number;
  ph: [number, number, number];
  aux: number;
}

function drawItem(L: Local, it: Item, u: number, ink: string, paper: string) {
  const { r } = it;
  switch (it.kind) {
    case 'halo':
      L.circle(0, 0, r * 1.32, { fill: it.c2, opacity: 0.9 });
      L.circle(0, 0, r * 1.08, { fill: paper });
      L.circle(0, 0, r, { fill: it.c1 });
      L.circle(r * 0.22, -r * 0.18, r * 0.42, { fill: it.c3 });
      L.circle(r * 0.22, -r * 0.18, r * 0.42, { stroke: ink, width: 2.2 * u });
      break;
    case 'circle':
      L.circle(0, 0, r, { fill: it.c1, opacity: 0.88 });
      break;
    case 'ring':
      L.circle(0, 0, r, { stroke: it.c1, width: r * 0.18 });
      L.circle(0, 0, r * 0.3, { fill: ink });
      break;
    case 'triangle':
      L.poly([0, -r, r * 0.92, r * 0.62, -r * 0.92, r * 0.62], { fill: it.c1, opacity: 0.9 });
      break;
    case 'bar':
      L.rect(-r, -r * it.aux, 2 * r, 2 * r * it.aux, { fill: it.c1 });
      break;
    case 'lines': {
      const gap = 9 * u;
      for (let k = 0; k < it.n; k++) {
        const y = (k - (it.n - 1) / 2) * gap;
        L.line(-r, y, r, y, { stroke: ink, width: (k === 0 ? 2.6 : 1.5) * u, cap: 'round' });
      }
      break;
    }
    case 'arc':
      L.path(['M', -r, 0, 'A', r, 0, 1, r, 0], { stroke: it.c1, width: r * 0.16, cap: 'butt' });
      break;
    case 'checker': {
      const n = it.n;
      const c = (2 * r) / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) L.rect(-r + i * c, -r + j * c, c, c, { fill: (i + j) % 2 ? it.c1 : ink });
      break;
    }
    case 'dots':
      for (let k = 0; k < it.n; k++) {
        const a = (k / it.n) * TAU * 0.7;
        const rr = r * (0.4 + 0.6 * (k / it.n));
        L.circle(Math.cos(a) * rr, Math.sin(a) * rr, (2.5 + 5 * ((k * 7) % 3)) * u, { fill: k % 3 === 0 ? it.c1 : ink });
      }
      break;
    case 'semi':
      L.path(['M', -r, 0, 'A', r, 0, 1, r, 0, 'Z'], { fill: it.c1 });
      L.path(['M', -r, 0, 'A', r, 0, 0, r, 0, 'Z'], { fill: it.c2, opacity: 0.85 });
      break;
    case 'zigzag': {
      const pts: number[] = [];
      for (let k = 0; k <= it.n; k++) pts.push(-r + (2 * r * k) / it.n, k % 2 ? -r * 0.18 : r * 0.18);
      L.poly(pts, { stroke: ink, width: 2.4 * u, join: 'miter' }, false);
      break;
    }
    case 'comb':
      for (let k = 0; k < it.n; k++) {
        const x = -r + (2 * r * k) / Math.max(1, it.n - 1);
        L.line(x, -r * 0.3, x, r * 0.3, { stroke: k % 4 === 0 ? it.c1 : ink, width: 3.2 * u });
      }
      break;
  }
}

export const generators = [
  defineVector({
    id: 'generative.composition',
    name: 'Bauhaus composition',
    palette: { mode: 'discrete', min: 3, max: 8, default: ['#1b1b1e', '#d62828', '#f7b538', '#1d4e89', '#2a9d8f', '#e76f51'], moods: PAPER_MOODS },
    params: {
      background: { type: 'color', label: 'Paper', group: 'color', default: '#efe7d6' },
      elements: { type: 'int', label: 'Elements', group: 'shape', default: 16, min: 5, max: 36, rand: [11, 22], animatable: false },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.85, 1.2] },
      lines: { type: 'float', label: 'Lines', group: 'shape', hint: 'How many of the elements are lines and bars.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
      sway: { type: 'float', label: 'Sway', group: 'motion', hint: 'How far the elements move.', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    draw(s, f) {
      const p = f.params;
      const paper = String(p.background);
      ground(s, paper);
      const rng = f.rng;
      const W = s.width;
      const H = s.height;
      const u = s.unit;
      const sc = Number(p.scale);
      const byLight = [...f.colors].sort((a, b) => lightness(a) - lightness(b));
      const ink = lightness(byLight[0]) < 0.25 ? byLight[0] : '#16161a';
      const paperL = lightness(paper);
      const visible = f.colors.filter((c) => c !== ink && Math.abs(lightness(c) - paperL) > 0.12);
      const hues = visible.length >= 2 ? visible : f.colors.filter((c) => c !== ink);
      const col = () => rng.pick(hues.length ? hues : f.colors);
      const items: Item[] = [];
      const placed: [number, number, number][] = [];
      const spot = (r: number): [number, number] => {
        let best: [number, number] = [W / 2, H / 2];
        let bestScore = -Infinity;
        for (let k = 0; k < 12; k++) {
          const x = rng.range(0.1, 0.9) * W;
          const y = rng.range(0.12, 0.88) * H;
          let d = Infinity;
          for (const [px, py, pr] of placed) d = Math.min(d, Math.hypot(x - px, y - py) - pr * 0.6 - r * 0.6);
          if (d > bestScore) {
            bestScore = d;
            best = [x, y];
          }
        }
        placed.push([best[0], best[1], r]);
        return best;
      };
      const make = (kind: Kind, r: number, at?: [number, number]): Item => {
        const [x, y] = at ?? spot(r);
        if (at) placed.push([x, y, r]);
        const c1 = col();
        const others = (hues.length > 1 ? hues : f.colors).filter((c) => c !== c1);
        const alt = () => (others.length ? rng.pick(others) : col());
        return {
          kind,
          x,
          y,
          r,
          rot: rng.pick([-1, 1]) * rng.range(0.25, 0.85) + (rng.chance(0.3) ? Math.PI / 2 : 0),
          c1,
          c2: alt(),
          c3: alt(),
          n: rng.int(3, 9),
          ph: [rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)],
          aux: rng.range(0.06, 0.13),
        };
      };

      const S = Math.min(W, H);
      // The dominant circle sits on a third.
      const third: [number, number] = [W * rng.pick([1 / 3, 2 / 3]), H * rng.pick([0.36, 0.62])];
      items.push(make('halo', S * rng.range(0.17, 0.23) * sc, third));
      const total = Number(p.elements);
      const lineShare = Number(p.lines);
      const solids: Kind[] = ['circle', 'circle', 'ring', 'triangle', 'semi', 'checker', 'arc', 'dots'];
      const strokes: Kind[] = ['bar', 'bar', 'lines', 'zigzag', 'comb', 'bar'];
      for (let k = 1; k < total; k++) {
        const kind = rng.chance(lineShare) ? rng.pick(strokes) : rng.pick(solids);
        const big = kind === 'bar' || kind === 'lines' ? rng.range(0.18, 0.38) : kind === 'checker' ? rng.range(0.04, 0.07) : kind === 'comb' || kind === 'zigzag' ? rng.range(0.07, 0.15) : rng.range(0.035, 0.12);
        items.push(make(kind, S * big * sc));
      }
      // Big flat forms behind, lines and dots in front.
      const depth: Record<Kind, number> = { triangle: 0, semi: 1, halo: 2, circle: 3, arc: 4, ring: 5, checker: 6, bar: 7, comb: 8, lines: 9, zigzag: 9, dots: 10 };
      items.sort((a, b) => depth[a.kind] - depth[b.kind]);

      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      const sway = Number(p.sway) * 7 * u;
      for (const it of items) {
        const a = TAU * cyc * f.phase;
        const dx = sway * Math.sin(a + it.ph[0]);
        const dy = sway * Math.cos(a + it.ph[1]);
        const dr = 0.05 * Number(p.sway) * Math.sin(a + it.ph[2]);
        drawItem(new Local(s, it.x + dx, it.y + dy, it.rot + dr), it, u, ink, paper);
      }
    },
  }),
];
