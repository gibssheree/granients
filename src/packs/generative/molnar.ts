import { defineVector } from '@/engine/vector';
import { TAU, cycles, fmt, ground, lightness } from './shared';

/**
 * Plotter drawings in the spirit of Vera Molnár. "Disorder": a grid of nested squares whose corners
 * are pushed out of place by an amount that grows by a rule, from order into disorder.
 * "Interruptions": a field of short strokes at random angles, with gaps torn into it.
 * Thin pen lines on paper; the disorder trembles slowly through the loop.
 */
export const generators = [
  defineVector({
    id: 'generative.molnar',
    name: 'Plotter drawing',
    palette: { mode: 'discrete', min: 1, max: 4, default: ['#1a1a1a', '#c0392b', '#1f4e8c'], moods: ['dark', 'vivid', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Paper', group: 'color', default: '#f3efe4' },
      mode: {
        type: 'select',
        label: 'Drawing',
        group: 'shape',
        default: 'squares',
        options: [
          { value: 'squares', label: 'Disorder (squares)' },
          { value: 'lines', label: 'Interruptions (lines)' },
        ],
        rand: ['squares', 'squares', 'lines'],
      },
      rule: {
        type: 'select',
        label: 'Disorder grows',
        group: 'shape',
        default: 'across',
        options: [
          { value: 'across', label: 'Across the sheet' },
          { value: 'centre', label: 'Out from a point' },
          { value: 'patches', label: 'In patches' },
        ],
        rand: ['across', 'centre', 'patches'],
      },
      columns: { type: 'int', label: 'Columns', group: 'shape', default: 12, min: 3, max: 40, rand: [9, 16], animatable: false },
      nesting: { type: 'int', label: 'Squares per cell', group: 'shape', default: 6, min: 1, max: 12, rand: [4, 9], when: (p) => p.mode !== 'lines', animatable: false },
      disorder: { type: 'float', label: 'Disorder', group: 'distort', default: 0.6, min: 0, max: 1.5, rand: [0.4, 0.9] },
      gaps: { type: 'float', label: 'Gaps', group: 'shape', hint: 'Cells or strokes left out.', default: 0.15, min: 0, max: 0.6, rand: [0.05, 0.3] },
      pen: { type: 'float', label: 'Pen width', group: 'texture', default: 1.6, min: 0.4, max: 5, rand: [1.1, 2.2] },
      colour: { type: 'float', label: 'Coloured pens', group: 'color', hint: 'Share of lines drawn with the other pens.', default: 0.12, min: 0, max: 1, rand: [0, 0.3] },
      speed: { type: 'float', label: 'Tremble', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      ground(s, String(p.background));
      const rng = f.rng;
      const noise = f.noise;
      const cols = Number(p.columns);
      const margin = 80 * s.unit;
      const cell = (s.width - 2 * margin) / cols;
      const rows = Math.max(1, Math.floor((s.height - 2 * margin) / cell));
      const ox = (s.width - cols * cell) / 2;
      const oy = (s.height - rows * cell) / 2;
      const disorder = Number(p.disorder);
      const gaps = Number(p.gaps);
      const rule = String(p.rule);
      // Pens: the darkest colour draws most lines; only colours that show on the paper are used.
      const paperL = lightness(String(p.background));
      const sorted = [...f.colors].sort((a, b) => lightness(a) - lightness(b));
      const ink = Math.abs(lightness(sorted[0]) - paperL) > 0.4 ? sorted[0] : '#1a1a1a';
      const pens = [ink, ...sorted.slice(1).filter((c) => Math.abs(lightness(c) - paperL) > 0.25)];
      const colourShare = pens.length > 1 ? Number(p.colour) : 0;
      const travel = cycles(0.05 * Number(p.speed), f.duration) * 0.9;
      const fx = rng.range(0.2, 0.8);
      const fy = rng.range(0.2, 0.8);
      const dir = rng.range(0, TAU);
      const flip = rng.chance(0.5);
      const paths = pens.map(() => '');
      const add = (i: number, d: string) => (paths[i] += d);

      const amount = (i: number, j: number) => {
        const u = (i + 0.5) / cols;
        const v = (j + 0.5) / rows;
        let a: number;
        if (rule === 'centre') a = Math.min(1, Math.hypot((u - fx) * (cols / rows), v - fy) * 1.3);
        else if (rule === 'patches') a = Math.min(1, Math.max(0, 0.5 + 1.4 * noise.n2(u * 2.2 + 5.1, v * 2.2 * (rows / cols) - 3.3)));
        else {
          const t = u * Math.cos(dir) + v * Math.sin(dir);
          a = Math.min(1, Math.max(0, (t - (Math.cos(dir) < 0 ? Math.cos(dir) : 0) - (Math.sin(dir) < 0 ? Math.sin(dir) : 0)) / (Math.abs(Math.cos(dir)) + Math.abs(Math.sin(dir)))));
        }
        return flip && rule !== 'patches' ? a : a * a;
      };
      const pick = () => (rng.chance(colourShare) ? 1 + rng.int(0, pens.length - 2) : 0);

      if (p.mode === 'lines') {
        const len = cell * 1.25;
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const a = Math.min(1, amount(i, j) * disorder);
            const base = rng.range(0, Math.PI);
            const pen = pick();
            const hole = noise.n2(i * 0.18 + 40, j * 0.18 - 20) > 0.5 - gaps * 1.4 || rng.chance(gaps * 0.15);
            if (hole) continue;
            const wobble = noise.loop2(i * 0.31, j * 0.31, f.phase, travel) * 1.2;
            const ang = base * (0.25 + 0.75 * a) + wobble * a + (1 - a) * Math.PI * 0.5;
            const cx = ox + (i + 0.5) * cell;
            const cy = oy + (j + 0.5) * cell;
            const dx = (Math.cos(ang) * len) / 2;
            const dy = (Math.sin(ang) * len) / 2;
            add(pen, `M${fmt(cx - dx)} ${fmt(cy - dy)}L${fmt(cx + dx)} ${fmt(cy + dy)}`);
          }
        }
      } else {
        const nest = Number(p.nesting);
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            if (rng.chance(gaps * 0.5)) continue;
            const a = amount(i, j) * disorder;
            const cx = ox + (i + 0.5) * cell;
            const cy = oy + (j + 0.5) * cell;
            for (let k = 0; k < nest; k++) {
              if (k > 0 && rng.chance(gaps * 0.6)) continue;
              const pen = pick();
              const half = (cell * 0.46 * (nest - k)) / nest;
              let d = '';
              for (let c = 0; c < 4; c++) {
                const sx = c === 0 || c === 3 ? -1 : 1;
                const sy = c < 2 ? -1 : 1;
                const n1 = noise.loop2(i * 1.7 + c * 13.1 + k * 3.3, j * 1.7 + k * 5.9, f.phase, travel);
                const n2 = noise.loop2(i * 1.7 + c * 7.3 - k * 2.1 + 50, j * 1.7 + k * 1.9 - 50, f.phase, travel);
                const jx = (rng.range(-1, 1) + n1) * a * cell * 0.22;
                const jy = (rng.range(-1, 1) + n2) * a * cell * 0.22;
                d += `${c === 0 ? 'M' : 'L'}${fmt(cx + sx * half + jx)} ${fmt(cy + sy * half + jy)}`;
              }
              add(pen, `${d}Z`);
            }
          }
        }
      }
      const w = Number(p.pen) * s.unit;
      paths.forEach((d, i) => {
        if (d) s.path(d, { stroke: pens[i], width: w, join: 'round', cap: 'round', opacity: 0.92 });
      });
    },
  }),
];
