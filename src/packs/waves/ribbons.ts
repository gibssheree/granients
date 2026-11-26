import { defineVector, smoothPath } from '@/engine/vector';
import { TAU, cycles } from './shared';

/**
 * Wide ribbons that wave and twist across the picture. Each ribbon is a stack of filled bands
 * stepping through the palette, which reads as a gradient but stays pure vector.
 */
export const generators = [
  defineVector({
    id: 'waves.ribbons',
    name: 'Ribbons',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#2d00f7', '#8900f2', '#e500a4', '#ff5400', '#ffbd00'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0d0a1c' },
      ribbons: { type: 'int', label: 'Ribbons', group: 'shape', default: 3, min: 1, max: 6, rand: [2, 4] },
      bands: { type: 'int', label: 'Bands', group: 'shape', hint: 'Colour steps across each ribbon. More bands look smoother.', default: 10, min: 2, max: 24, rand: [7, 14] },
      width: { type: 'float', label: 'Width', group: 'shape', default: 0.55, min: 0.1, max: 1, rand: [0.4, 0.7] },
      waviness: { type: 'float', label: 'Waviness', group: 'distort', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      wavelength: { type: 'float', label: 'Wave length', group: 'distort', default: 1, min: 0.4, max: 3, rand: [0.75, 1.5] },
      twist: { type: 'float', label: 'Twist', group: 'distort', hint: 'How much each ribbon narrows and flips over along its length.', default: 0.7, min: 0, max: 1, rand: [0.4, 0.95] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.6, min: 0, max: 3, rand: [0.3, 1] },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const short = s.unit * 1000;
      const ribbons = Number(p.ribbons);
      const bands = Number(p.bands);
      const half = Number(p.width) * 0.17 * short;
      const sway = Number(p.waviness) * 0.2 * short;
      const k = TAU / (Number(p.wavelength) * short);
      const twist = Number(p.twist);
      const speed = Number(p.speed);
      const a1 = TAU * cycles(0.1 * speed, f.duration) * f.phase;
      const a2 = TAU * cycles(0.2 * speed, f.duration) * f.phase;
      const margin = 8 * s.unit;
      const steps = Math.min(160, Math.max(40, Math.round((s.width / short) * 48 / Number(p.wavelength))));
      const centre = new Float64Array(steps + 1);
      const reach = new Float64Array(steps + 1);
      const xs = new Float64Array(steps + 1);
      const upper = new Array<number>((steps + 1) * 2);
      const lower = new Array<number>((steps + 1) * 2);

      for (let r = 0; r < ribbons; r++) {
        const phi = f.rng.range(0, TAU);
        const psi = f.rng.range(0, TAU);
        const rate = f.rng.range(0.75, 1.15);
        const y0 = s.height * (0.5 + (ribbons > 1 ? (r / (ribbons - 1) - 0.5) * 0.52 : 0));
        const dir = r % 2 === 0 ? 1 : -1;
        for (let j = 0; j <= steps; j++) {
          const x = -margin + (j / steps) * (s.width + 2 * margin);
          xs[j] = x;
          centre[j] = y0 + sway * (0.65 * Math.sin(k * rate * x + phi - dir * a1) + 0.35 * Math.sin(k * rate * 0.47 * x + phi * 1.7 + dir * a2));
          reach[j] = half * (1 - twist + twist * Math.cos(k * 0.8 * x + psi + dir * a1));
        }
        // Each band runs from its own edge to the far edge, so later bands overlap earlier ones
        // and no background shows through the joins.
        for (let b = 0; b < bands; b++) {
          const o = -1 + (2 * b) / bands;
          for (let j = 0; j <= steps; j++) {
            upper[j * 2] = xs[j];
            upper[j * 2 + 1] = centre[j] + o * reach[j];
            const q = steps - j;
            lower[j * 2] = xs[q];
            lower[j * 2 + 1] = centre[q] + reach[q];
          }
          const t = (b + 0.5) / bands;
          const d = `${smoothPath(upper)}L${smoothPath(lower).slice(1)}Z`;
          s.path(d, { fill: f.ramp(r % 2 === 0 ? t : 1 - t) });
        }
      }
    },
  }),
];
