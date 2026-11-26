import { defineVector } from '@/engine/vector';
import { TAU, cycles } from './shared';

/** Straight lines whose length rises and falls as a wave passes along them, in a row or around a ring. */
export const generators = [
  defineVector({
    id: 'waves.oscillating',
    name: 'Oscillating lines',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#3a0ca3', '#4361ee', '#4cc9f0', '#b8f2e6', '#fff1a8'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#08091a' },
      layout: {
        type: 'select',
        label: 'Layout',
        group: 'shape',
        default: 'row',
        options: [
          { value: 'row', label: 'In a row' },
          { value: 'ring', label: 'Around a ring' },
        ],
      },
      count: { type: 'int', label: 'Lines', group: 'shape', default: 84, min: 8, max: 240, rand: [56, 120] },
      length: { type: 'float', label: 'Length', group: 'shape', default: 0.7, min: 0.05, max: 1, rand: [0.5, 0.85] },
      waves: { type: 'float', label: 'Waves', group: 'shape', hint: 'How many crests run along the lines.', default: 2, min: 0.25, max: 8, rand: [1.2, 3.2] },
      ripple: { type: 'float', label: 'Second wave', group: 'distort', hint: 'Adds a faster, smaller wave on top.', default: 0.45, min: 0, max: 1, rand: [0.2, 0.7] },
      sway: { type: 'float', label: 'Sway', group: 'distort', hint: 'How far the lines drift off the centre line.', default: 0.35, min: 0, max: 1, rand: [0, 0.6] },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 6, min: 0.5, max: 24, rand: [3, 8] },
      round: { type: 'bool', label: 'Round ends', group: 'shape', default: true },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.7, min: 0, max: 3, rand: [0.4, 1.1] },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const short = s.unit * 1000;
      const count = Number(p.count);
      const waves = Number(p.waves);
      const ripple = Number(p.ripple);
      const sway = Number(p.sway);
      const speed = Number(p.speed);
      const a1 = TAU * cycles(0.1 * speed, f.duration) * f.phase;
      const a2 = TAU * cycles(0.2 * speed, f.duration) * f.phase;
      const cap = p.round ? ('round' as const) : ('butt' as const);
      const level = (u: number, w1: number, w2: number) => {
        const main = Math.sin(TAU * w1 * u - a1);
        const fine = Math.sin(TAU * w2 * u + a2 + 1.3);
        return 0.5 + 0.5 * (main * (1 - 0.5 * ripple) + fine * 0.5 * ripple);
      };

      if (p.layout === 'ring') {
        // Whole numbers of waves, so the pattern closes around the ring.
        const w1 = Math.max(1, Math.round(waves));
        const w2 = Math.max(2, Math.round(waves * 2.6));
        const inner = short * 0.13;
        const reach = short * 0.34 * Number(p.length);
        const width = Math.min(Number(p.lineWidth) * s.unit, ((TAU * inner) / count) * 0.8);
        const cx = s.width / 2;
        const cy = s.height / 2;
        for (let i = 0; i < count; i++) {
          const u = i / count;
          const v = level(u, w1, w2);
          const start = inner * (1 + sway * 0.45 * Math.sin(TAU * w1 * u + a1));
          const len = reach * (0.08 + 0.92 * v);
          const c = Math.cos(TAU * u - Math.PI / 2);
          const sn = Math.sin(TAU * u - Math.PI / 2);
          s.line(cx + c * start, cy + sn * start, cx + c * (start + len), cy + sn * (start + len), { stroke: f.ramp(v), width, cap });
        }
        return;
      }

      const margin = s.width * 0.06;
      const gap = (s.width - 2 * margin) / Math.max(1, count - 1);
      const width = Math.min(Number(p.lineWidth) * s.unit, gap * 0.72);
      const reach = Number(p.length) * s.height * 0.78;
      // Keep the wave count tied to the short side so a wide canvas shows more waves, not stretched ones.
      const across = (s.width - 2 * margin) / short;
      for (let i = 0; i < count; i++) {
        const u = count > 1 ? i / (count - 1) : 0.5;
        const v = level(u * across, waves, waves * 2.6);
        const ends = 0.3 + 0.7 * Math.sin(Math.PI * u) ** 0.7;
        const len = Math.max(width * 0.2, reach * (0.05 + 0.95 * v) * ends);
        const x = margin + i * gap;
        const cy = s.height / 2 + sway * 0.16 * s.height * Math.sin(TAU * waves * 0.5 * u * across + a1 + 0.6);
        s.line(x, cy - len / 2, x, cy + len / 2, { stroke: f.ramp(v), width, cap });
      }
    },
  }),
];
