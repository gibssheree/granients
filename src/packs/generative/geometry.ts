import { defineVector, type Surface } from '@/engine/vector';
import { PAPER_MOODS, cycles, disc, ease, fmt, ground } from './shared';

/**
 * A modular grid of tiles, each holding one simple figure (quarter discs, half discs, rings,
 * leaves, stripes…) in two palette colours. The seed decides the figures, their colours, their
 * turn and which tiles merge into larger ones. Tiles turn a quarter at a time, at their own moment.
 */

type Motif = 'quarter' | 'half' | 'circle' | 'rings' | 'arc' | 'triangle' | 'leaf' | 'dots' | 'stripes' | 'cross';
const MOTIFS: Motif[] = ['quarter', 'half', 'circle', 'rings', 'arc', 'triangle', 'leaf', 'dots', 'stripes', 'cross'];

function drawMotif(s: Surface, kind: Motif, h: number, fg: string) {
  const H = fmt(h);
  const N = fmt(-h);
  const D = fmt(2 * h);
  switch (kind) {
    case 'quarter':
      s.path(`M${N} ${N}L${H} ${N}A${D} ${D} 0 0 1 ${N} ${H}Z`, { fill: fg });
      break;
    case 'half':
      s.path(`M${N} ${N}A${H} ${H} 0 0 0 ${H} ${N}Z`, { fill: fg });
      break;
    case 'circle':
      disc(s, 0, 0, h * 0.74, { fill: fg });
      break;
    case 'rings': {
      const w = h * 0.13;
      for (let k = 0; k < 3; k++) disc(s, 0, 0, h * (0.82 - k * 0.27), { stroke: fg, width: w });
      disc(s, 0, 0, h * 0.1, { fill: fg });
      break;
    }
    case 'arc': {
      const r1 = h * 1.05;
      const r2 = h * 1.75;
      s.path(
        `M${fmt(-h + r2)} ${N}A${fmt(r2)} ${fmt(r2)} 0 0 1 ${N} ${fmt(-h + r2)}L${N} ${fmt(-h + r1)}A${fmt(r1)} ${fmt(r1)} 0 0 0 ${fmt(-h + r1)} ${N}Z`,
        { fill: fg },
      );
      break;
    }
    case 'triangle':
      s.path(`M${N} ${N}L${H} ${N}L${N} ${H}Z`, { fill: fg });
      break;
    case 'leaf':
      s.path(`M${H} ${N}A${D} ${D} 0 0 1 ${N} ${H}A${D} ${D} 0 0 1 ${H} ${N}Z`, { fill: fg });
      break;
    case 'dots': {
      const r = h * 0.17;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) disc(s, i * h * 0.62, j * h * 0.62, r, { fill: fg });
      break;
    }
    case 'stripes': {
      const bars = 4;
      const t = (2 * h) / (bars * 2 - 1);
      for (let k = 0; k < bars; k++) s.rect(-h, -h + k * 2 * t, 2 * h, t, { fill: fg });
      break;
    }
    case 'cross': {
      const t = h * 0.34;
      s.rect(-t, -h, 2 * t, 2 * h, { fill: fg });
      s.rect(-h, -t, 2 * h, 2 * t, { fill: fg });
      break;
    }
  }
}

interface Tile {
  x: number;
  y: number;
  span: number;
  motif: Motif;
  fg: string;
  bg: string | null;
  dot: string | null;
  turn0: number;
  moving: boolean;
  dir: number;
  delay: number;
}

export const generators = [
  defineVector({
    id: 'generative.geometry',
    name: 'Geometric grid',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#1d3557', '#e63946', '#f4a261', '#2a9d8f', '#264653', '#e9c46a'], moods: PAPER_MOODS },
    params: {
      background: { type: 'color', label: 'Paper', group: 'color', default: '#f1ebdd' },
      columns: { type: 'int', label: 'Columns', group: 'shape', default: 7, min: 2, max: 16, rand: [5, 9], animatable: false },
      variety: { type: 'float', label: 'Variety', group: 'shape', hint: 'How many different figures are used.', default: 0.7, min: 0, max: 1, rand: [0.35, 1] },
      merge: { type: 'float', label: 'Large tiles', group: 'shape', hint: 'How often four tiles join into one large one.', default: 0.35, min: 0, max: 1, rand: [0.1, 0.6] },
      blank: { type: 'float', label: 'Open tiles', group: 'shape', hint: 'Share of tiles left on the paper colour.', default: 0.25, min: 0, max: 0.8, rand: [0.1, 0.4] },
      gap: { type: 'float', label: 'Gutter', group: 'shape', default: 0.06, min: 0, max: 0.3, rand: [0, 0.12] },
      motion: { type: 'float', label: 'Turning tiles', group: 'motion', hint: 'Share of tiles that turn.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      const paper = String(p.background);
      ground(s, paper);
      const colors = f.colors;
      const rng = f.rng;
      const cols = Number(p.columns);
      const margin = 48 * s.unit;
      const cell = (s.width - 2 * margin) / cols;
      const rows = Math.max(1, Math.floor((s.height - 2 * margin) / cell));
      const ox = (s.width - cols * cell) / 2;
      const oy = (s.height - rows * cell) / 2;
      const gap = Number(p.gap) * cell;
      const kinds = Math.max(2, Math.round(2 + Number(p.variety) * (MOTIFS.length - 2)));
      const pool = rng.shuffle(MOTIFS).slice(0, kinds);

      // Place a few 2×2 tiles first, then fill the rest.
      const used = new Uint8Array(cols * rows);
      const tiles: Tile[] = [];
      const pickPair = () => {
        const a = rng.int(0, colors.length - 1);
        let b = rng.int(0, colors.length - 2);
        if (b >= a) b++;
        return [colors[a], colors[Math.min(b, colors.length - 1)]];
      };
      const make = (x: number, y: number, span: number): Tile => {
        const [fg, bg] = pickPair();
        const open = rng.chance(Number(p.blank));
        return {
          x,
          y,
          span,
          motif: rng.pick(pool),
          fg,
          bg: open ? null : bg,
          dot: rng.chance(0.18) ? rng.pick(colors) : null,
          turn0: rng.int(0, 3),
          moving: rng.chance(Number(p.motion)),
          dir: rng.chance(0.5) ? 1 : -1,
          delay: rng.next(),
        };
      };
      const order = rng.shuffle(Array.from({ length: cols * rows }, (_, i) => i));
      const merge = Number(p.merge);
      for (const k of order) {
        const x = k % cols;
        const y = Math.floor(k / cols);
        if (x + 1 >= cols || y + 1 >= rows || !rng.chance(merge * 0.35)) continue;
        const cells = [k, k + 1, k + cols, k + cols + 1];
        if (cells.some((c) => used[c])) continue;
        for (const c of cells) used[c] = 1;
        tiles.push(make(x, y, 2));
      }
      for (let k = 0; k < cols * rows; k++) if (!used[k]) tiles.push(make(k % cols, Math.floor(k / cols), 1));

      const steps = 4 * cycles(0.05 * Number(p.speed), f.duration);
      for (const t of tiles) {
        const size = t.span * cell - gap;
        const h = size / 2;
        const cx = ox + (t.x + t.span / 2) * cell;
        const cy = oy + (t.y + t.span / 2) * cell;
        let quarter = t.turn0;
        if (t.moving && steps > 0) {
          const q = f.phase * steps + t.delay * 4;
          quarter += t.dir * (Math.floor(q) + ease((q - Math.floor(q) - 0.55) / 0.45));
        }
        s.group({ translate: [cx, cy], clip: [-h, -h, size, size] }, () => {
          if (t.bg) s.rect(-h, -h, size, size, { fill: t.bg });
          s.group({ rotate: (quarter * Math.PI) / 2 }, () => drawMotif(s, t.motif, h, t.fg));
          if (t.dot) disc(s, 0, 0, h * 0.2, { fill: t.dot === t.fg ? (t.bg ?? paper) : t.dot });
        });
      }
    },
  }),
];
