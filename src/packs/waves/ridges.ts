import { defineVector, smoothPath } from '@/engine/vector';
import { num } from './shared';

/**
 * Rows of ridgelines pushed up by gradient noise. Each row hides the rows behind it,
 * the classic stacked-ridge plot.
 */
export const generators = [
  defineVector({
    id: 'waves.ridges',
    name: 'Noise ridgelines',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#7b61ff', '#c77dff', '#ff8fab', '#ffd6a5', '#ffffff'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0a0a12' },
      rows: { type: 'int', label: 'Rows', group: 'shape', default: 34, min: 6, max: 80, rand: [26, 44] },
      height: { type: 'float', label: 'Peak height', group: 'shape', default: 0.55, min: 0, max: 1, rand: [0.4, 0.75] },
      scale: { type: 'float', label: 'Peak spacing', group: 'shape', hint: 'Higher values pack more, narrower peaks into each row.', default: 2.6, min: 0.5, max: 8, rand: [1.8, 3.8] },
      focus: { type: 'float', label: 'Gather in the middle', group: 'shape', hint: 'Keeps the tall peaks in the centre and the edges calm.', default: 0.75, min: 0, max: 1, rand: [0.45, 1] },
      detail: { type: 'int', label: 'Roughness', group: 'texture', default: 2, min: 1, max: 4, rand: [2, 3] },
      fill: { type: 'bool', label: 'Hide lines behind', group: 'render', hint: 'Each row covers the rows behind it.', default: true },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.5, min: 0.3, max: 6, rand: [1, 2.2] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.5, min: 0, max: 2, rand: [0.25, 0.8] },
    },
    draw(s, f) {
      const p = f.params;
      const bg = String(p.background);
      s.background(bg);
      const short = s.unit * 1000;
      const rows = Number(p.rows);
      const peak = Number(p.height) * 0.34 * short;
      const scale = Number(p.scale);
      const focus = Number(p.focus);
      const octaves = Number(p.detail);
      const travel = 0.07 * Number(p.speed) * f.duration;
      const hide = Boolean(p.fill);
      const width = Number(p.lineWidth) * s.unit;
      const top = s.height * 0.24;
      const bottom = s.height * 0.93;
      const margin = width + 4 * s.unit;
      const steps = Math.min(200, Math.max(48, Math.round((s.width / short) * 26 * Math.max(1, scale))));
      const reach = 0.5 * Math.min(s.width, short * 1.7);
      const pts = new Array<number>((steps + 1) * 2);
      const floor = `L${num(s.width + margin)} ${num(s.height + margin)}L${num(-margin)} ${num(s.height + margin)}Z`;

      for (let r = 0; r < rows; r++) {
        const v = rows > 1 ? r / (rows - 1) : 0.5;
        const base = top + (bottom - top) * v;
        for (let j = 0; j <= steps; j++) {
          const x = -margin + (j / steps) * (s.width + 2 * margin);
          const xn = (x / short) * scale;
          let n = 0;
          let amp = 1;
          let freq = 1;
          let norm = 0;
          for (let o = 0; o < octaves; o++) {
            n += amp * f.noise.loop2(xn * freq + o * 19.1, r * 0.31 * freq + o * 7.7, f.phase, travel * (1 + 0.5 * o));
            norm += amp;
            amp *= 0.5;
            freq *= 2.1;
          }
          n /= norm;
          const c = (x - s.width / 2) / reach;
          const env = 1 - focus + focus * Math.exp(-c * c * 4.2);
          // Only the upward half of the noise makes peaks; the rest is a gentle wobble.
          const ridge = Math.max(0, n + 0.1) ** 1.3 * 2.4;
          pts[j * 2] = x;
          pts[j * 2 + 1] = base - peak * (ridge * env + 0.07 * n);
        }
        const line = smoothPath(pts);
        if (hide) s.path(line + floor, { fill: bg });
        s.path(line, { stroke: f.ramp(v), width, cap: 'round', join: 'round' });
      }
    },
  }),
];
