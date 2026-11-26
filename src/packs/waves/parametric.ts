import { defineVector } from '@/engine/vector';
import { TAU, cycles, num } from './shared';

/**
 * Lissajous and harmonograph curves: a point swinging at one rate across and another rate down,
 * slowly losing energy so the trace spirals inward.
 */
export const generators = [
  defineVector({
    id: 'waves.parametric',
    name: 'Parametric curve',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ffd166', '#ff6b6b', '#c77dff', '#4cc9f0', '#1b4965'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07070d' },
      freqX: { type: 'int', label: 'Swings across', group: 'shape', hint: 'With "Swings down", sets the family of the figure: 3 and 2, 5 and 4 and so on.', default: 3, min: 1, max: 9, rand: [1, 5] },
      freqY: { type: 'int', label: 'Swings down', group: 'shape', default: 2, min: 1, max: 9, rand: [2, 5] },
      turns: { type: 'float', label: 'Length', group: 'shape', hint: 'How long the pen keeps drawing.', default: 22, min: 2, max: 60, rand: [14, 30] },
      decay: { type: 'float', label: 'Spiral inward', group: 'shape', hint: 'How much the swing shrinks from start to finish.', default: 0.7, min: 0, max: 1, rand: [0.45, 0.9] },
      drift: { type: 'float', label: 'Drift', group: 'distort', hint: 'Lets the two swings slip out of step, which fills the figure in.', default: 0.3, min: 0, max: 1, rand: [0.1, 0.6] },
      strands: { type: 'int', label: 'Strands', group: 'shape', hint: 'Copies of the curve, each a little out of step.', default: 2, min: 1, max: 5, rand: [1, 3] },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.3, min: 0.3, max: 6, rand: [0.9, 1.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.6, min: 0, max: 3, rand: [0.3, 1] },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const fx = Number(p.freqX);
      const fy = Number(p.freqY);
      const turns = Number(p.turns);
      const T = TAU * turns;
      // The swing shrinks to this fraction by the end of the trace.
      const end = 1 - 0.93 * Number(p.decay);
      const damp = -Math.log(end) / T;
      const wy = fy + (Number(p.drift) * TAU) / T;
      const strands = Number(p.strands);
      const width = Number(p.lineWidth) * s.unit;
      const delta = TAU * cycles(0.05 * Number(p.speed), f.duration) * f.phase + 0.6;
      const rx = 0.44 * Math.min(s.width, s.height * 1.5);
      const ry = 0.44 * Math.min(s.height, s.width * 1.5);
      const cx = s.width / 2;
      const cy = s.height / 2;

      const fastest = Math.max(fx, fy);
      const segments = Math.max(64, Math.min(Math.ceil(turns * fastest * 20), Math.floor(5200 / strands)));
      const h = T / segments;
      const chunks = Math.min(36, Math.max(4, Math.round(segments / 12)));
      const xs = new Float64Array(segments + 1);
      const ys = new Float64Array(segments + 1);
      const dxs = new Float64Array(segments + 1);
      const dys = new Float64Array(segments + 1);

      for (let k = 0; k < strands; k++) {
        const off = (k - (strands - 1) / 2) * 0.16;
        for (let i = 0; i <= segments; i++) {
          const t = i * h;
          const e = Math.exp(-damp * t);
          const ax = fx * t + delta + off;
          const ay = wy * t + off * 0.5;
          xs[i] = cx + rx * e * Math.sin(ax);
          ys[i] = cy + ry * e * Math.sin(ay);
          // Exact slopes give smooth Bézier segments with no visible corners at any export size.
          dxs[i] = rx * e * (fx * Math.cos(ax) - damp * Math.sin(ax)) * (h / 3);
          dys[i] = ry * e * (wy * Math.cos(ay) - damp * Math.sin(ay)) * (h / 3);
        }
        // The colour runs along the curve, so it is drawn as a chain of short paths.
        for (let c = 0; c < chunks; c++) {
          const i0 = Math.floor((c * segments) / chunks);
          const i1 = Math.floor(((c + 1) * segments) / chunks);
          let d = `M${num(xs[i0])} ${num(ys[i0])}`;
          for (let i = i0; i < i1; i++) {
            d += `C${num(xs[i] + dxs[i])} ${num(ys[i] + dys[i])} ${num(xs[i + 1] - dxs[i + 1])} ${num(ys[i + 1] - dys[i + 1])} ${num(xs[i + 1])} ${num(ys[i + 1])}`;
          }
          s.path(d, { stroke: f.ramp(chunks > 1 ? c / (chunks - 1) : 0), width, cap: 'round', join: 'round', opacity: strands > 1 ? 0.8 : 0.95 });
        }
      }
    },
  }),
];
