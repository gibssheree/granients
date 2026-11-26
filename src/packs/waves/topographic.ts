import { contourLines } from '@/engine/contours';
import { defineVector } from '@/engine/vector';

/** Contour lines of a slowly shifting noise terrain, drawn as real vector paths. */
export const generators = [
  defineVector({
    id: 'waves.topographic',
    name: 'Topographic lines',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#1e3a5f', '#2ec4b6', '#cbf3f0', '#ffbf69'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0a0f17' },
      levels: { type: 'int', label: 'Lines', group: 'shape', hint: 'How many height levels are drawn.', default: 16, min: 3, max: 40, rand: [10, 24] },
      scale: { type: 'float', label: 'Terrain scale', group: 'shape', default: 1.5, min: 0.4, max: 5, rand: [1, 2.6] },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.3, min: 0.3, max: 6, rand: [0.8, 2.2] },
      bold: { type: 'int', label: 'Bold every', group: 'shape', hint: 'Every nth line is drawn heavier, like a map. 0 turns it off.', default: 4, min: 0, max: 10, rand: [0, 6] },
      detail: { type: 'int', label: 'Roughness', group: 'texture', default: 3, min: 1, max: 5, rand: [2, 4] },
      smooth: { type: 'bool', label: 'Smooth lines', group: 'texture', default: true },
      speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'How quickly the terrain shifts.', default: 0.5, min: 0, max: 2, rand: [0.2, 0.9] },
      precision: { type: 'int', label: 'Precision', group: 'render', hint: 'Samples along the short side.', default: 72, min: 30, max: 160, rand: [72, 72], animatable: false },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const short = Number(p.precision);
      const aspect = s.width / s.height;
      const cols = aspect >= 1 ? Math.round(short * aspect) : short;
      const rows = aspect >= 1 ? short : Math.round(short / aspect);
      const W = cols + 1;
      const scale = Number(p.scale);
      const octaves = Number(p.detail);
      const travel = 0.08 * Number(p.speed) * f.duration;

      // Height field: a few octaves of noise that loops with the timeline.
      const values = new Float32Array(W * (rows + 1));
      let lo = Infinity;
      let hi = -Infinity;
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= cols; i++) {
          const x = (i / rows) * scale;
          const y = (j / rows) * scale;
          let v = 0;
          let amp = 0.5;
          let freq = 1;
          for (let o = 0; o < octaves; o++) {
            v += amp * f.noise.loop2(x * freq + o * 13.7, y * freq + o * 7.3, f.phase, travel * (1 + 0.5 * o));
            amp *= 0.5;
            freq *= 2.05;
          }
          values[j * W + i] = v;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
      const span = hi - lo || 1;
      const cw = s.width / cols;
      const ch = s.height / rows;
      const levels = Number(p.levels);
      const bold = Number(p.bold);
      const width = Number(p.lineWidth) * s.unit;

      for (let k = 0; k < levels; k++) {
        const t = (k + 0.5) / levels;
        const style = { stroke: f.ramp(t), width: bold > 0 && k % bold === 0 ? width * 2.1 : width, cap: 'round' as const, join: 'round' as const };
        for (const line of contourLines(values, cols, rows, lo + t * span)) {
          const pts = line.points;
          for (let i = 0; i < pts.length; i += 2) {
            pts[i] *= cw;
            pts[i + 1] *= ch;
          }
          if (p.smooth) s.curve(pts, style, line.closed);
          else s.poly(pts, style, line.closed);
        }
      }
    },
  }),
];
