import { defineVector } from '@/engine/vector';
import { clamp01, num } from './shared';

const TONES = 14;

/** Thousands of short strokes that each follow a slowly shifting field of directions, like wind over grass. */
export const generators = [
  defineVector({
    id: 'waves.lineField',
    name: 'Line field',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#264653', '#2a9d8f', '#8ecae6', '#e9c46a', '#f4a261', '#e76f51'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0c1116' },
      density: { type: 'int', label: 'Density', group: 'shape', hint: 'Strokes along the short side.', default: 34, min: 10, max: 60, rand: [26, 42], animatable: false },
      length: { type: 'float', label: 'Stroke length', group: 'shape', default: 2.2, min: 0.4, max: 5, rand: [1.5, 3] },
      scale: { type: 'float', label: 'Flow scale', group: 'shape', hint: 'Low values give broad sweeps, high values tight swirls.', default: 1.3, min: 0.3, max: 4, rand: [0.9, 2] },
      turns: { type: 'float', label: 'Turbulence', group: 'distort', default: 1, min: 0.2, max: 2.5, rand: [0.7, 1.5] },
      scatter: { type: 'float', label: 'Scatter', group: 'distort', hint: '0 keeps the strokes on a tidy grid.', default: 0.85, min: 0, max: 1, rand: [0.5, 1] },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.7, min: 0.3, max: 6, rand: [1.2, 2.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.6, min: 0, max: 2, rand: [0.3, 1] },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const short = s.unit * 1000;
      const cell = short / Number(p.density);
      const cols = Math.ceil(s.width / cell) + 2;
      const rows = Math.ceil(s.height / cell) + 2;
      const scale = Number(p.scale);
      const bend = Number(p.turns) * Math.PI * 2.2;
      const scatter = Number(p.scatter);
      const travel = 0.1 * Number(p.speed) * f.duration;
      const width = Number(p.lineWidth) * s.unit;
      const steps = 6;
      const stride = (Number(p.length) * cell) / steps;

      // A coarse grid of the field, read with interpolation: far cheaper than noise per stroke point.
      const g = short / 36;
      const gw = Math.ceil((s.width + 4 * cell) / g) + 2;
      const gh = Math.ceil((s.height + 4 * cell) / g) + 2;
      const gx0 = -2 * cell;
      const gy0 = -2 * cell;
      const field = new Float32Array(gw * gh);
      for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
          const x = ((gx0 + i * g) / short) * scale;
          const y = ((gy0 + j * g) / short) * scale;
          field[j * gw + i] = f.noise.loop2(x, y, f.phase, travel) + 0.45 * f.noise.loop2(x * 2.1 + 31.4, y * 2.1 + 12.9, f.phase, travel * 1.5);
        }
      }
      const sample = (x: number, y: number) => {
        const u = Math.min(gw - 1.001, Math.max(0, (x - gx0) / g));
        const v = Math.min(gh - 1.001, Math.max(0, (y - gy0) / g));
        const i = Math.floor(u);
        const j = Math.floor(v);
        const a = u - i;
        const b = v - j;
        const k = j * gw + i;
        return (field[k] * (1 - a) + field[k + 1] * a) * (1 - b) + (field[k + gw] * (1 - a) + field[k + gw + 1] * a) * b;
      };

      // Strokes are gathered by colour and weight, so the whole field is a few dozen paths.
      const thin: string[] = new Array(TONES).fill('');
      const thick: string[] = new Array(TONES).fill('');
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          let x = (c - 0.5 + (f.rng.next() - 0.5) * scatter) * cell;
          let y = (r - 0.5 + (f.rng.next() - 0.5) * scatter) * cell;
          const tint = f.rng.next();
          const heavy = f.rng.next() < 0.35;
          const n0 = sample(x, y);
          let d = `M${num(x)} ${num(y)}`;
          for (let k = 0; k < steps; k++) {
            const a = sample(x, y) * bend;
            x += Math.cos(a) * stride;
            y += Math.sin(a) * stride;
            d += `L${num(x)} ${num(y)}`;
          }
          const tone = Math.min(TONES - 1, Math.floor(clamp01(0.5 + 0.62 * n0 + (tint - 0.5) * 0.16) * TONES));
          if (heavy) thick[tone] += d;
          else thin[tone] += d;
        }
      }
      for (let t = 0; t < TONES; t++) {
        const stroke = f.ramp((t + 0.5) / TONES);
        if (thin[t]) s.path(thin[t], { stroke, width: width * 0.75, cap: 'round', join: 'round', opacity: 0.8 });
        if (thick[t]) s.path(thick[t], { stroke, width: width * 1.45, cap: 'round', join: 'round' });
      }
    },
  }),
];
