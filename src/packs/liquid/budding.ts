import { contourLines } from '@/engine/contours';
import { defineVector, smoothPath } from '@/engine/vector';

/**
 * Cell-like bodies that bud. Each body is a soft field around a centre, with smaller buds that
 * swell out of it, neck, pinch off and are drawn back in. The picture is the set of contour
 * bands of that field, so every body is a nest of forms (membrane, body, core) that split and
 * rejoin together. Contours are traced as real paths, so it exports as SVG.
 */

const cycles = (rate: number, duration: number) => (rate <= 0 ? 0 : Math.max(1, Math.round(rate * duration)));

interface Lump {
  x: number;
  y: number;
  /** Reach of the lump (the field falls to about 60% at this distance). */
  r: number;
  mass: number;
}

export const generators = [
  defineVector({
    id: 'liquid.budding',
    name: 'Budding forms',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#123c4a', '#1f7a7a', '#59c9a5', '#d8f3a0', '#fff7d6'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0b1d26' },
      bodies: { type: 'int', label: 'Bodies', group: 'shape', default: 2, min: 1, max: 4, rand: [1, 3], animatable: false },
      buds: { type: 'int', label: 'Buds', group: 'shape', hint: 'How many buds each body grows.', default: 4, min: 1, max: 7, rand: [3, 5], animatable: false },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.85, 1.2] },
      reach: { type: 'float', label: 'Reach', group: 'distort', hint: 'How far a bud travels before it is drawn back. Far enough and it pinches off.', default: 0.8, min: 0.2, max: 1, rand: [0.65, 0.95] },
      layers: { type: 'int', label: 'Layers', group: 'shape', hint: 'Nested bands from the membrane to the core.', default: 6, min: 2, max: 10, rand: [4, 8], animatable: false },
      outline: { type: 'float', label: 'Outline', group: 'render', hint: 'A thin line around every band. 0 turns it off.', default: 1.2, min: 0, max: 4, rand: [0, 2] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      precision: { type: 'int', label: 'Precision', group: 'render', hint: 'Samples along the short side.', default: 72, min: 40, max: 140, rand: [72, 72], animatable: false },
    },
    draw(s, f) {
      const p = f.params;
      const { rng } = f;
      const W = s.width;
      const H = s.height;
      const short = Math.min(W, H);
      s.background(String(p.background));

      const bodies = Number(p.bodies);
      const buds = Number(p.buds);
      const size = Number(p.size) * short * (bodies === 1 ? 0.2 : bodies === 2 ? 0.17 : 0.14);
      const reach = Number(p.reach);
      const speed = Number(p.speed);

      // Bodies sit in a row across the long side, nudged off the line; their buds travel out and back.
      const lumps: Lump[] = [];
      const wide = W >= H;
      for (let b = 0; b < bodies; b++) {
        const along = (b + 0.5) / bodies;
        const across = 0.5 + (bodies > 1 ? rng.range(-0.1, 0.1) : 0);
        const sway = f.turn(cycles(0.06 * speed, f.duration), rng.range(0, Math.PI * 2));
        const bx = (wide ? along : across) * W + Math.cos(sway) * short * 0.015;
        const by = (wide ? across : along) * H + Math.sin(sway) * short * 0.015;
        const breathe = 1 + 0.05 * Math.sin(f.turn(cycles(0.1 * speed, f.duration), rng.range(0, Math.PI * 2)));
        lumps.push({ x: bx, y: by, r: size * breathe, mass: 1 });
        const first = rng.range(0, Math.PI * 2);
        for (let k = 0; k < buds; k++) {
          const dir = first + ((k + rng.range(-0.25, 0.25)) / buds) * Math.PI * 2;
          const turn = f.turn(cycles(rng.range(0.07, 0.13) * speed, f.duration), rng.range(0, Math.PI * 2));
          // 0 when tucked inside the body, 1 at full stretch.
          const out = 0.5 - 0.5 * Math.cos(turn);
          const budSize = size * rng.range(0.42, 0.62);
          const far = size * (0.6 + 2.1 * reach * rng.range(0.75, 1));
          const dist = size * 0.25 + (far - size * 0.25) * out;
          const swing = 0.35 * Math.sin(turn + rng.range(0, Math.PI * 2));
          lumps.push({ x: bx + Math.cos(dir + swing) * dist, y: by + Math.sin(dir + swing) * dist, r: budSize * (0.8 + 0.2 * out), mass: 0.55 + 0.3 * out });
        }
      }

      // Sample the field on a grid that extends past the frame, so every contour closes.
      const margin = short * 0.12;
      const step = short / Number(p.precision);
      const cols = Math.ceil((W + 2 * margin) / step);
      const rows = Math.ceil((H + 2 * margin) / step);
      const GW = cols + 1;
      const values = new Float32Array(GW * (rows + 1));
      const field = (x: number, y: number) => {
        let v = 0;
        for (const l of lumps) {
          const dx = x - l.x;
          const dy = y - l.y;
          v += l.mass * Math.exp(-(dx * dx + dy * dy) / (2 * l.r * l.r));
        }
        return v;
      };
      for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= cols; i++) values[j * GW + i] = field(i * step - margin, j * step - margin);
      }

      const layers = Number(p.layers);
      const line = Number(p.outline) * s.unit;
      const stroke = String(p.background);
      for (let k = 0; k < layers; k++) {
        const t = layers > 1 ? k / (layers - 1) : 0;
        // Levels are closer together toward the outside, where the field is shallow.
        const level = 0.27 + 0.95 * Math.pow(t, 1.3);
        let d = '';
        for (const loop of contourLines(values, cols, rows, level)) {
          if (!loop.closed || loop.points.length < 8) continue;
          const pts = loop.points;
          // Decide whether this loop encloses a rise (fill it) or a dip (cut it out of its parent),
          // and wind dips the opposite way so the fill rule leaves them open.
          let area = 0;
          for (let i = 0; i < pts.length; i += 2) {
            const nx = pts[(i + 2) % pts.length];
            const ny = pts[(i + 3) % pts.length];
            area += pts[i] * ny - nx * pts[i + 1];
          }
          const mx = (pts[0] + pts[2]) / 2;
          const my = (pts[1] + pts[3]) / 2;
          const ex = pts[2] - pts[0];
          const ey = pts[3] - pts[1];
          const el = Math.hypot(ex, ey) || 1;
          // A point just to the left of the first edge (in grid units), and whether that is inside the loop.
          const lx = mx + (ey / el) * 0.3;
          const ly = my - (ex / el) * 0.3;
          const leftIsInside = area < 0;
          const leftIsHigh = field(lx * step - margin, ly * step - margin) > level;
          const rise = leftIsInside === leftIsHigh;
          const clockwise = area > 0;
          const out: number[] = new Array(pts.length);
          // Rises run clockwise, dips anticlockwise.
          const reverse = rise !== clockwise;
          const n = pts.length / 2;
          for (let i = 0; i < n; i++) {
            const src = reverse ? n - 1 - i : i;
            out[i * 2] = pts[src * 2] * step - margin;
            out[i * 2 + 1] = pts[src * 2 + 1] * step - margin;
          }
          d += smoothPath(out, true);
        }
        if (d) s.path(d, { fill: f.ramp(t), stroke: line > 0 ? stroke : null, width: line, join: 'round' });
      }
    },
  }),
];
