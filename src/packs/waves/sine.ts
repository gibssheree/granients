import { defineVector } from '@/engine/vector';
import { TAU, clamp01, cycles } from './shared';

/** A bundle of sine curves, each a little out of step with the one before it. */
export const generators = [
  defineVector({
    id: 'waves.sine',
    name: 'Sine waves',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#4cc9f0', '#4361ee', '#7209b7', '#f72585', '#ffb703'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0b0a1a' },
      lines: { type: 'int', label: 'Lines', group: 'shape', default: 28, min: 2, max: 90, rand: [16, 40] },
      waves: { type: 'float', label: 'Waves', group: 'shape', hint: 'How many crests fit across the short side.', default: 1.5, min: 0.3, max: 6, rand: [1, 2.4] },
      amplitude: { type: 'float', label: 'Height', group: 'shape', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      spread: { type: 'float', label: 'Spread', group: 'shape', hint: 'How far apart the lines sit.', default: 0.3, min: 0, max: 1, rand: [0.12, 0.5] },
      shift: { type: 'float', label: 'Step between lines', group: 'shape', hint: 'How far each line lags behind the one before it.', default: 0.035, min: 0, max: 0.25, step: 0.005, rand: [0.015, 0.06] },
      harmonic: { type: 'float', label: 'Second wave', group: 'distort', hint: 'Mixes in a shorter wave for a less regular shape.', default: 0.35, min: 0, max: 1, rand: [0, 0.6] },
      taper: { type: 'float', label: 'Pinch the ends', group: 'distort', default: 0.7, min: 0, max: 1, rand: [0.3, 1] },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.5, min: 0.3, max: 8, rand: [1, 2.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.6, min: 0, max: 3, rand: [0.3, 1] },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const short = s.unit * 1000;
      const count = Number(p.lines);
      const k = (TAU * Number(p.waves)) / short;
      const amp = Number(p.amplitude) * 0.3 * short;
      const spread = Number(p.spread) * s.height;
      const shift = Number(p.shift) * TAU;
      const second = Number(p.harmonic) * 0.5;
      const taper = Number(p.taper);
      const speed = Number(p.speed);
      const a1 = TAU * cycles(0.1 * speed, f.duration) * f.phase;
      const a2 = TAU * cycles(0.2 * speed, f.duration) * f.phase;
      const width = Number(p.lineWidth) * s.unit;
      const margin = width + 2 * s.unit;
      const steps = Math.min(240, Math.max(32, Math.ceil((s.width / short) * Number(p.waves) * 22)));
      const pts = new Array<number>((steps + 1) * 2);

      for (let i = 0; i < count; i++) {
        const u = count > 1 ? i / (count - 1) : 0.5;
        const base = s.height / 2 + (u - 0.5) * spread;
        const phi = i * shift;
        // Lines in the middle of the bundle swing a little further than the outer ones.
        const reach = amp * (0.7 + 0.3 * Math.sin(Math.PI * u));
        for (let j = 0; j <= steps; j++) {
          const x = -margin + (j / steps) * (s.width + 2 * margin);
          const pinch = 1 - taper + taper * Math.sin(Math.PI * clamp01(x / s.width)) ** 1.5;
          const wave = Math.sin(k * x + phi - a1) + second * Math.sin(k * 2.3 * x - phi * 1.6 + a2 + 1.1);
          pts[j * 2] = x;
          pts[j * 2 + 1] = base + reach * pinch * wave;
        }
        s.curve(pts, { stroke: f.ramp(u), width, cap: 'round', join: 'round' });
      }
    },
  }),
];
