import { defineVector } from '@/engine/vector';
import { TAU, cycles, darkToLight, fmt, ground, lerp } from './shared';

/**
 * Gielis's superformula, one equation that draws stars, flowers, polygons and blobs. "Nested":
 * dozens of curves from one family, morphing from an outer shape to an inner one and twisting as
 * they go. "Specimen sheet": a table of related forms, symmetry across, sharpness down.
 */

function superR(phi: number, m: number, n1: number, n2: number, n3: number): number {
  const t = (m * phi) / 4;
  const v = Math.pow(Math.abs(Math.cos(t)), n2) + Math.pow(Math.abs(Math.sin(t)), n3);
  return v <= 1e-12 ? 0 : Math.pow(v, -1 / n1);
}

function shape(m: number, n1: number, n2: number, n3: number, samples: number, out: Float64Array) {
  let max = 1e-9;
  for (let i = 0; i < samples; i++) {
    const r = superR((i / samples) * TAU, m, n1, n2, n3);
    out[i] = Number.isFinite(r) ? r : 0;
    if (out[i] > max) max = out[i];
  }
  for (let i = 0; i < samples; i++) out[i] /= max;
}

export const generators = [
  defineVector({
    id: 'generative.superformula',
    name: 'Superformula',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#2b2d42', '#5c4d7d', '#a05195', '#f95d6a', '#ffa600', '#fff1c9'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#101018' },
      layout: {
        type: 'select',
        label: 'Layout',
        group: 'shape',
        default: 'nested',
        options: [
          { value: 'nested', label: 'Nested' },
          { value: 'sheet', label: 'Specimen sheet' },
        ],
        rand: ['nested', 'nested', 'sheet'],
      },
      look: {
        type: 'select',
        label: 'Drawn as',
        group: 'texture',
        default: 'layers',
        options: [
          { value: 'lines', label: 'Lines' },
          { value: 'layers', label: 'Filled layers' },
        ],
        rand: ['lines', 'layers'],
      },
      symmetry: { type: 'int', label: 'Symmetry', group: 'shape', hint: 'How many times the shape repeats around its centre.', default: 6, min: 1, max: 16, rand: [3, 9] },
      curves: { type: 'int', label: 'Curves', group: 'shape', default: 34, min: 4, max: 80, rand: [20, 48], when: (p) => p.layout !== 'sheet', animatable: false },
      columns: { type: 'int', label: 'Columns', group: 'shape', default: 5, min: 2, max: 9, rand: [4, 6], when: (p) => p.layout === 'sheet', animatable: false },
      twist: { type: 'float', label: 'Twist', group: 'distort', hint: 'How far each curve turns from the one outside it.', default: 1, min: -2, max: 2, rand: [-1.4, 1.4] },
      morph: { type: 'float', label: 'Morph', group: 'motion', hint: 'How much the shapes change through the loop.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      width: { type: 'float', label: 'Line width', group: 'shape', default: 1.6, min: 0.3, max: 6, rand: [1, 2.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    draw(s, f) {
      const p = f.params;
      ground(s, String(p.background));
      const rng = f.rng;
      const W = s.width;
      const H = s.height;
      const m = Number(p.symmetry);
      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      const a = TAU * cyc * f.phase;
      const morph = Number(p.morph);
      const lines = p.look !== 'layers';
      const w = Number(p.width) * s.unit;
      const tone = darkToLight(f.colors);
      const ramp = (t: number) => (f.colors.length > 1 ? f.ramp(t) : tone(t));
      // Two seeded members of the family: the outer and the inner curve.
      // Two members of the family, picked from characterful corners of the formula and nudged.
      const SHAPES: [number, number, number][] = [
        [0.3, 0.35, 0.35],
        [0.6, 1.2, 1.2],
        [1, 1, 1],
        [2, 7, 7],
        [0.5, 0.5, 4],
        [8, 1, 8],
        [3, 4.5, 10],
        [1.5, 0.8, 9],
        [0.4, 2.5, 0.8],
      ];
      const pickShape = () => {
        const b = rng.pick(SHAPES);
        return { n1: b[0] * rng.range(0.85, 1.15), n2: b[1] * rng.range(0.85, 1.15), n3: b[2] * rng.range(0.85, 1.15) };
      };
      const A = pickShape();
      let B = pickShape();
      if (Math.abs(B.n1 - A.n1) + Math.abs(B.n2 - A.n2) < 0.5) B = { n1: A.n1 * 3 + 1, n2: A.n2 + 3, n3: A.n3 + 2 };
      const ph = [rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU)];
      const samples = 300;
      const buf = new Float64Array(samples);

      const curve = (cx: number, cy: number, R: number, rot: number, mm: number, n1: number, n2: number, n3: number) => {
        shape(mm, n1, n2, n3, samples, buf);
        let d = '';
        for (let i = 0; i < samples; i++) {
          const phi = (i / samples) * TAU;
          const r = R * buf[i];
          d += `${i ? 'L' : 'M'}${fmt(cx + r * Math.cos(phi + rot))} ${fmt(cy + r * Math.sin(phi + rot))}`;
        }
        return `${d}Z`;
      };

      if (p.layout === 'sheet') {
        const cols = Number(p.columns);
        const cell = Math.min((W * 0.9) / cols, H * 0.9);
        const rows = Math.max(1, Math.floor((H * 0.9) / cell));
        const ox = (W - cols * cell) / 2;
        const oy = (H - rows * cell) / 2;
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const tx = cols > 1 ? i / (cols - 1) : 0.5;
            const ty = rows > 1 ? j / (rows - 1) : 0.5;
            const mm = Math.max(1, m - Math.floor(cols / 2) + i);
            const n1 = lerp(A.n1, B.n1, ty) * (1 + 0.35 * morph * Math.sin(a + ph[0] + i * 0.7 + j));
            const n2 = lerp(A.n2, B.n2, tx * 0.5 + ty * 0.5) * (1 + 0.3 * morph * Math.sin(a + ph[1] + j * 0.9));
            const n3 = lerp(A.n3, B.n3, tx) * (1 + 0.3 * morph * Math.cos(a + ph[2] + i));
            const cx = ox + (i + 0.5) * cell;
            const cy = oy + (j + 0.5) * cell;
            const R = cell * 0.4;
            const col = tone(0.35 + 0.65 * ((i + j) / Math.max(1, cols + rows - 2)));
            const rot = (i - j) * 0.2;
            const d = curve(cx, cy, R, rot - Math.PI / 2, mm, Math.max(0.2, n1), Math.max(0.2, n2), Math.max(0.2, n3));
            if (lines) {
              s.path(d, { stroke: col, width: w * 1.8, join: 'round' });
              s.path(curve(cx, cy, R * 0.55, rot - Math.PI / 2 + Math.PI / mm, mm, Math.max(0.2, n1), Math.max(0.2, n2), Math.max(0.2, n3)), { stroke: col, width: w, join: 'round', opacity: 0.6 });
            } else {
              s.path(d, { fill: col });
              s.path(curve(cx, cy, R * 0.5, rot - Math.PI / 2 + Math.PI / mm, mm, Math.max(0.2, n1), Math.max(0.2, n2), Math.max(0.2, n3)), { fill: ramp(0.1 + 0.4 * tx) });
            }
          }
        }
        return;
      }

      const K = Number(p.curves);
      const cx = W / 2;
      const cy = H / 2;
      const R0 = Math.min(W, H) * 0.46;
      const twist = Number(p.twist);
      for (let k = 0; k < K; k++) {
        const t = K > 1 ? k / (K - 1) : 0;
        const wob = morph * 0.45;
        const n1 = Math.max(0.2, lerp(A.n1, B.n1, t) * (1 + wob * Math.sin(a + ph[0] + t * 2)));
        const n2 = Math.max(0.2, lerp(A.n2, B.n2, t) * (1 + wob * Math.sin(a + ph[1] - t * 3)));
        const n3 = Math.max(0.2, lerp(A.n3, B.n3, t) * (1 + wob * Math.cos(a + ph[2] + t)));
        const R = R0 * (1 - 0.94 * t);
        const rot = -Math.PI / 2 + twist * t * (1 + 0.35 * Math.sin(a)) * Math.PI / Math.max(1, m) * 2;
        const d = curve(cx, cy, R, rot, m, n1, n2, n3);
        const col = lines ? tone(0.3 + 0.7 * t) : ramp(k % 2 ? 0.2 + 0.8 * t : 1 - 0.8 * t);
        if (lines) s.path(d, { stroke: col, width: w, join: 'round', opacity: 0.92 });
        else s.path(d, { fill: col, stroke: String(p.background), width: w * 0.6, join: 'round' });
      }
    },
  }),
];
