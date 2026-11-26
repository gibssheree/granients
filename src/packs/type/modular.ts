import type { TextSpec } from '@/engine/text';
import { defineVector } from '@/engine/vector';
import { TAU, cellCoverage, circlePath, cleanText, cycles, fmt, ground, readable } from './shared';

/**
 * Letters assembled from a grid of modules, like a construction-kit typeface. The word is
 * sampled onto the grid; every filled cell becomes a module whose outer corners round off
 * (so the letters read as one smooth shape) or, in "mixed", a seeded choice of circles, leaves
 * and diamonds. A wave sweeps the grid, breathing the modules and shifting their colours.
 */

type Corners = [number, number, number, number];

/** A square module with its own radius per corner (top-left, top-right, bottom-right, bottom-left). */
function roundedSquare(cx: number, cy: number, h: number, r: Corners): string {
  const x0 = cx - h;
  const x1 = cx + h;
  const y0 = cy - h;
  const y1 = cy + h;
  const [tl, tr, br, bl] = r;
  const arc = (rr: number, x: number, y: number) => (rr > 0 ? `A${fmt(rr)} ${fmt(rr)} 0 0 1 ${fmt(x)} ${fmt(y)}` : `L${fmt(x)} ${fmt(y)}`);
  return (
    `M${fmt(x0 + tl)} ${fmt(y0)}L${fmt(x1 - tr)} ${fmt(y0)}${arc(tr, x1, y0 + tr)}` +
    `L${fmt(x1)} ${fmt(y1 - br)}${arc(br, x1 - br, y1)}` +
    `L${fmt(x0 + bl)} ${fmt(y1)}${arc(bl, x0, y1 - bl)}` +
    `L${fmt(x0)} ${fmt(y0 + tl)}${arc(tl, x0 + tl, y0)}Z`
  );
}

function diamond(cx: number, cy: number, h: number): string {
  return `M${fmt(cx)} ${fmt(cy - h)}L${fmt(cx + h)} ${fmt(cy)}L${fmt(cx)} ${fmt(cy + h)}L${fmt(cx - h)} ${fmt(cy)}Z`;
}

export const generators = [
  defineVector({
    id: 'type.modular',
    name: 'Modular letters',
    palette: { mode: 'discrete', min: 1, max: 6, default: ['#ff5a36', '#ffc531', '#3ec6ff', '#f4f1ea'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'MODULE', maxLength: 16, rand: ['MODULE', 'BLOCK', 'GRID', 'PIXEL', 'UNIT', 'TILE', 'BUILD', 'KIT'] },
      shape: {
        type: 'select',
        label: 'Modules',
        group: 'shape',
        default: 'mixed',
        options: [
          { value: 'rounded', label: 'Rounded blocks' },
          { value: 'square', label: 'Square blocks' },
          { value: 'dots', label: 'Dots' },
          { value: 'mixed', label: 'Mixed kit' },
        ],
        rand: ['rounded', 'dots', 'mixed', 'mixed'],
      },
      modules: { type: 'int', label: 'Grid rows', group: 'shape', hint: 'Modules from top to bottom of the canvas.', default: 40, min: 16, max: 64, rand: [32, 48], animatable: false },
      gap: { type: 'float', label: 'Gap between modules', group: 'shape', default: 0.1, min: 0, max: 0.45, rand: [0.04, 0.2] },
      pulse: { type: 'float', label: 'Pulse', group: 'motion', hint: 'How much the modules shrink as the wave passes.', default: 0.3, min: 0, max: 0.9, rand: [0.15, 0.45] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      grid: { type: 'bool', label: 'Show the grid', group: 'shape', default: true, rand: 0.7 },
      weight: { type: 'int', label: 'Letter weight', group: 'shape', default: 800, min: 500, max: 900, rand: [700, 900], animatable: false },
      background: { type: 'color', label: 'Background', group: 'color', default: '#121316' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      ground(s, bg);
      const rows = Math.max(4, Math.round(Number(p.modules)));
      const cols = Math.max(4, Math.round((rows * W) / H));
      const mx = W / cols;
      const my = H / rows;
      const spec: TextSpec = { text: cleanText(p.text, 'MODULE'), size: 0.52, weight: Number(p.weight), fitWidth: 0.9 };
      const cov = cellCoverage(spec, cols, rows, 4);
      const on = (i: number, j: number) => i >= 0 && j >= 0 && i < cols && j < rows && cov[j * cols + i] > 0.45;
      const side = Math.min(mx, my) * (1 - Number(p.gap));
      const pulse = Number(p.pulse);
      const shape = String(p.shape);
      const cyc = cycles(0.1 * Number(p.speed), f.duration);
      const ph = (f.phase * cyc) % 1;
      const colors = readable(f.colors, bg, 0.12);
      const n = colors.length;
      const buckets = new Array<string>(n).fill('');
      let dots = '';
      // A seeded direction for the wave and a seeded mix of module kinds.
      const rng = f.rng;
      const dir = rng.range(0, TAU);
      const dx = Math.cos(dir);
      const dy = Math.sin(dir);
      const salt = rng.int(1, 1e6);
      const kindOf = (i: number, j: number) => {
        let h = (i * 73856093) ^ (j * 19349663) ^ salt;
        h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
        return ((h ^ (h >>> 15)) >>> 0) % 4;
      };

      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const cx = (i + 0.5) * mx;
          const cy = (j + 0.5) * my;
          if (!on(i, j)) {
            if (p.grid) dots += circlePath(cx, cy, side * 0.06);
            continue;
          }
          const w = 0.5 + 0.5 * Math.sin(TAU * ph - ((i * dx + j * dy) / rows) * TAU * 1.2);
          const h = (side / 2) * (1 - pulse * (1 - w));
          const c = Math.min(n - 1, Math.floor(w * n));
          const t = !on(i, j - 1);
          const b = !on(i, j + 1);
          const l = !on(i - 1, j);
          const r = !on(i + 1, j);
          let d: string;
          const kind = shape === 'mixed' ? kindOf(i, j) : -1;
          if (shape === 'dots' || kind === 1) d = circlePath(cx, cy, h);
          else if (kind === 2) d = diamond(cx, cy, h * 1.08);
          else if (kind === 3) d = roundedSquare(cx, cy, h, (i + j) % 2 ? [2 * h, 0, 2 * h, 0] : [0, 2 * h, 0, 2 * h]);
          else if (shape === 'square') d = roundedSquare(cx, cy, h, [h * 0.12, h * 0.12, h * 0.12, h * 0.12]);
          else {
            // Round the corners that face outward, so neighbouring blocks merge into smooth letters.
            const k = h;
            const small = h * 0.12;
            d = roundedSquare(cx, cy, h, [t && l ? k : small, t && r ? k : small, b && r ? k : small, b && l ? k : small]);
          }
          buckets[c] += d;
        }
      }
      if (dots) s.path(dots, { fill: colors[n - 1], opacity: 0.22 });
      buckets.forEach((d, c) => {
        if (d) s.path(d, { fill: colors[c] });
      });
    },
  }),
];
