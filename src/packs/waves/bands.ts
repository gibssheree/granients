import { mixOklab } from '@/engine/color';
import { contourLines } from '@/engine/contours';
import { defineVector, smoothPath } from '@/engine/vector';

/**
 * Filled contour bands: every height level is a solid shape stacked on the one below, with a
 * soft shadow under each, like islands cut from layers of paper.
 */
export const generators = [
  defineVector({
    id: 'waves.bands',
    name: 'Contour bands',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#12355b', '#1f6f8b', '#5fb49c', '#e9d8a6', '#ee9b00', '#ca6702', '#9b2226'] },
    params: {
      levels: { type: 'int', label: 'Layers', group: 'shape', hint: 'How many height steps are stacked up.', default: 8, min: 3, max: 16, rand: [6, 11] },
      scale: { type: 'float', label: 'Land scale', group: 'shape', hint: 'Low values give a few large shapes, high values many small ones.', default: 1.25, min: 0.4, max: 4, rand: [0.9, 1.8] },
      islands: { type: 'float', label: 'Gather into islands', group: 'shape', hint: 'Sinks the land toward the edges so the shapes sit as islands.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      sea: { type: 'float', label: 'Sea level', group: 'shape', hint: 'How much of the picture stays as the lowest colour.', default: 0.4, min: 0.05, max: 0.8, rand: [0.3, 0.5] },
      shadow: { type: 'float', label: 'Shadow', group: 'light', hint: 'The drop shadow under each layer.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
      outline: { type: 'float', label: 'Edge line', group: 'shape', default: 0.6, min: 0, max: 4, rand: [0, 1.2] },
      detail: { type: 'int', label: 'Roughness', group: 'texture', default: 2, min: 1, max: 4, rand: [2, 3] },
      speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'How quickly the land shifts.', default: 0.45, min: 0, max: 2, rand: [0.2, 0.8] },
      precision: { type: 'int', label: 'Precision', group: 'render', hint: 'Samples along the short side.', default: 64, min: 30, max: 120, rand: [64, 64], animatable: false },
    },
    draw(s, f) {
      const p = f.params;
      const short = Number(p.precision);
      const aspect = s.width / s.height;
      const innerCols = aspect >= 1 ? Math.round(short * aspect) : short;
      const innerRows = aspect >= 1 ? short : Math.round(short / aspect);
      // One extra ring of cells outside the picture is held below every level, so every
      // contour closes on itself out of sight and can be filled.
      const cols = innerCols + 2;
      const rows = innerRows + 2;
      const W = cols + 1;
      const cw = s.width / innerCols;
      const ch = s.height / innerRows;
      const scale = Number(p.scale);
      const octaves = Number(p.detail);
      const islands = Number(p.islands);
      const travel = 0.07 * Number(p.speed) * f.duration;

      const values = new Float32Array(W * (rows + 1));
      let lo = Infinity;
      let hi = -Infinity;
      for (let j = 1; j < rows; j++) {
        for (let i = 1; i < cols; i++) {
          const u = (i - 1) / innerCols;
          const w = (j - 1) / innerRows;
          const x = ((i - 1) / short) * scale;
          const y = ((j - 1) / short) * scale;
          let v = 0;
          let amp = 0.5;
          let freq = 1;
          for (let o = 0; o < octaves; o++) {
            v += amp * f.noise.loop2(x * freq + o * 13.7, y * freq + o * 7.3, f.phase, travel * (1 + 0.5 * o));
            amp *= 0.5;
            freq *= 2.05;
          }
          const ex = 2 * u - 1;
          const ey = 2 * w - 1;
          const edge = 1 - (1 - ex * ex) * (1 - ey * ey);
          v -= islands * 0.55 * edge * edge;
          values[j * W + i] = v;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
      const span = hi - lo || 1;
      const below = lo - span;
      for (let i = 0; i <= cols; i++) {
        values[i] = below;
        values[rows * W + i] = below;
      }
      for (let j = 0; j <= rows; j++) {
        values[j * W] = below;
        values[j * W + cols] = below;
      }

      const height = (gx: number, gy: number) => {
        const u = Math.min(cols - 0.001, Math.max(0, gx));
        const v = Math.min(rows - 0.001, Math.max(0, gy));
        const i = Math.floor(u);
        const j = Math.floor(v);
        const a = u - i;
        const b = v - j;
        const k = j * W + i;
        return (values[k] * (1 - a) + values[k + 1] * a) * (1 - b) + (values[k + W] * (1 - a) + values[k + W + 1] * a) * b;
      };

      const levels = Number(p.levels);
      const sea = Number(p.sea);
      const shadow = Number(p.shadow);
      const outline = Number(p.outline) * s.unit;
      const drop = (2 + 5 * shadow) * s.unit;
      s.background(f.ramp(0));

      for (let k = 0; k < levels; k++) {
        const level = lo + span * (sea + (0.97 - sea) * (k / levels));
        let d = '';
        for (const loop of contourLines(values, cols, rows, level)) {
          const pts = loop.points;
          const count = pts.length >> 1;
          if (count < 3) continue;
          // Which side is uphill? Hills must wind one way and hollows the other, so that a
          // hollow inside a hill is left unfilled.
          let area = 0;
          for (let i = 0; i < count; i++) {
            const n = (i + 1) % count;
            area += pts[i * 2] * pts[n * 2 + 1] - pts[n * 2] * pts[i * 2 + 1];
          }
          const side = area > 0 ? 1 : -1;
          let votes = 0;
          for (let t = 0; t < 3; t++) {
            const i = Math.floor((t * count) / 3);
            const n = (i + 1) % count;
            const ex = pts[n * 2] - pts[i * 2];
            const ey = pts[n * 2 + 1] - pts[i * 2 + 1];
            const len = Math.hypot(ex, ey) || 1;
            const mx = (pts[i * 2] + pts[n * 2]) / 2 + ((-ey / len) * side) * 0.3;
            const my = (pts[i * 2 + 1] + pts[n * 2 + 1]) / 2 + ((ex / len) * side) * 0.3;
            votes += height(mx, my) > level ? 1 : -1;
          }
          const hill = votes > 0;
          if (hill !== area > 0) {
            for (let a = 0, b = count - 1; a < b; a++, b--) {
              const ax = pts[a * 2];
              const ay = pts[a * 2 + 1];
              pts[a * 2] = pts[b * 2];
              pts[a * 2 + 1] = pts[b * 2 + 1];
              pts[b * 2] = ax;
              pts[b * 2 + 1] = ay;
            }
          }
          for (let i = 0; i < count; i++) {
            pts[i * 2] = (pts[i * 2] - 1) * cw;
            pts[i * 2 + 1] = (pts[i * 2 + 1] - 1) * ch;
          }
          d += smoothPath(pts, true);
        }
        if (!d) continue;
        const colour = f.ramp((k + 1) / levels);
        if (shadow > 0) {
          s.group({ translate: [drop, drop], opacity: 0.1 + 0.16 * shadow }, () => s.path(d, { fill: '#000000' }));
          s.group({ translate: [drop * 0.45, drop * 0.45], opacity: 0.1 + 0.16 * shadow }, () => s.path(d, { fill: '#000000' }));
        }
        s.path(d, outline > 0 ? { fill: colour, stroke: mixOklab(colour, '#ffffff', 0.35), width: outline, join: 'round' } : { fill: colour });
      }
    },
  }),
];
