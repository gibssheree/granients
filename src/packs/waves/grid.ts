import { defineVector } from '@/engine/vector';
import { TAU, cycles, num } from './shared';

/** A square grid whose crossings are pushed around by travelling waves and drifting noise. */
export const generators = [
  defineVector({
    id: 'waves.grid',
    name: 'Distorted grid',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5', '#fee440'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0a0b1e' },
      cells: { type: 'int', label: 'Grid lines', group: 'shape', hint: 'Squares along the short side.', default: 18, min: 4, max: 48, rand: [13, 24] },
      amount: { type: 'float', label: 'Distortion', group: 'distort', default: 0.75, min: 0, max: 1, rand: [0.5, 0.9] },
      scale: { type: 'float', label: 'Wave size', group: 'distort', hint: 'Low values bend the grid in broad sweeps, high values in tight ripples.', default: 1.1, min: 0.3, max: 4, rand: [0.8, 1.8] },
      irregular: { type: 'float', label: 'Irregularity', group: 'distort', hint: '0 is regular waves, 1 is loose and organic.', default: 0.45, min: 0, max: 1, rand: [0.15, 0.8] },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.6, min: 0.3, max: 6, rand: [1.1, 2.2] },
      dots: { type: 'bool', label: 'Dots at crossings', group: 'shape', default: false, rand: 0.3 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.6, min: 0, max: 3, rand: [0.3, 1] },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const short = s.unit * 1000;
      const cell = short / Number(p.cells);
      const sub = 2;
      const pad = 2;
      const cols = Math.ceil(s.width / cell) + 2 * pad;
      const rows = Math.ceil(s.height / cell) + 2 * pad;
      const nx = cols * sub + 1;
      const ny = rows * sub + 1;
      const ox = (s.width - cols * cell) / 2;
      const oy = (s.height - rows * cell) / 2;
      const push = Number(p.amount) * 0.11 * short;
      const scale = Number(p.scale);
      const loose = Number(p.irregular);
      const speed = Number(p.speed);
      const a1 = TAU * cycles(0.1 * speed, f.duration) * f.phase;
      const a2 = TAU * cycles(0.2 * speed, f.duration) * f.phase;
      const travel = 0.08 * speed * f.duration;
      const width = Number(p.lineWidth) * s.unit;

      // Displace every lattice point once; rows and columns then share them.
      const X = new Float32Array(nx * ny);
      const Y = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const x = ox + (i / sub) * cell;
          const y = oy + (j / sub) * cell;
          const u = (x / short) * scale;
          const v = (y / short) * scale;
          let dx = Math.sin(TAU * (v * 0.9 + 0.14 * Math.sin(TAU * u * 0.5 + a2)) + a1);
          let dy = Math.cos(TAU * (u * 0.8 + 0.14 * Math.sin(TAU * v * 0.6 - a2)) - a1 + 1);
          if (loose > 0) {
            const nxv = f.noise.loop2(u * 1.6 + 11.3, v * 1.6 + 5.1, f.phase, travel) * 1.7;
            const nyv = f.noise.loop2(u * 1.6 + 47.9, v * 1.6 + 23.7, f.phase, travel) * 1.7;
            dx += (nxv - dx) * loose;
            dy += (nyv - dy) * loose;
          }
          X[j * nx + i] = x + push * dx;
          Y[j * nx + i] = y + push * dy;
        }
      }

      const pts: number[] = [];
      for (let r = 0; r <= rows; r++) {
        pts.length = 0;
        const j = r * sub;
        for (let i = 0; i < nx; i++) pts.push(X[j * nx + i], Y[j * nx + i]);
        s.curve(pts, { stroke: f.ramp(r / rows), width, cap: 'round', join: 'round', opacity: 0.9 });
      }
      for (let c = 0; c <= cols; c++) {
        pts.length = 0;
        const i = c * sub;
        for (let j = 0; j < ny; j++) pts.push(X[j * nx + i], Y[j * nx + i]);
        s.curve(pts, { stroke: f.ramp(1 - c / cols), width, cap: 'round', join: 'round', opacity: 0.9 });
      }

      if (p.dots) {
        const radius = width * 1.9;
        const rr = num(radius);
        for (let r = 0; r <= rows; r++) {
          // One path per row keeps the path count low.
          let d = '';
          for (let c = 0; c <= cols; c++) {
            const k = r * sub * nx + c * sub;
            const x = X[k];
            const y = Y[k];
            if (x < -radius || y < -radius || x > s.width + radius || y > s.height + radius) continue;
            d += `M${num(x + radius)} ${num(y)}A${rr} ${rr} 0 1 0 ${num(x - radius)} ${num(y)}A${rr} ${rr} 0 1 0 ${num(x + radius)} ${num(y)}Z`;
          }
          if (d) s.path(d, { fill: f.ramp(r / rows) });
        }
      }
    },
  }),
];
