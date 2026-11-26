import { defineVector } from '@/engine/vector';
import { TAU, cycles, num, smoothstep } from './shared';

const TONES = 8;

/**
 * A square mesh carrying a travelling wave, seen in perspective. Strips are drawn from the
 * back to the front and each one covers what lies behind it, so the surface reads as solid.
 */
export const generators = [
  defineVector({
    id: 'waves.mesh3d',
    name: '3D wave grid',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#3a0ca3', '#4361ee', '#f72585', '#ff9e00', '#fff3b0'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07040f' },
      shape: {
        type: 'select',
        label: 'Wave',
        group: 'shape',
        default: 'ripple',
        options: [
          { value: 'ripple', label: 'Ripples from the centre' },
          { value: 'swell', label: 'Rolling swell' },
          { value: 'cross', label: 'Crossing waves' },
        ],
        rand: ['ripple', 'swell', 'cross'],
      },
      density: { type: 'int', label: 'Grid lines', group: 'shape', hint: 'Mesh lines from side to side.', default: 64, min: 12, max: 96, rand: [50, 76], animatable: false },
      height: { type: 'float', label: 'Wave height', group: 'shape', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      wavelength: { type: 'float', label: 'Wave length', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.7, 1.5] },
      tilt: { type: 'float', label: 'Camera tilt', group: 'shape', hint: '0 looks along the surface, 1 looks down on it.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.65] },
      solid: { type: 'bool', label: 'Hide lines behind', group: 'render', default: true },
      lineWidth: { type: 'float', label: 'Line width', group: 'shape', default: 1.2, min: 0.3, max: 5, rand: [0.9, 1.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 0.7, min: 0, max: 3, rand: [0.4, 1.1] },
    },
    draw(s, f) {
      const p = f.params;
      const bg = String(p.background);
      s.background(bg);
      const theta = ((22 + 30 * Number(p.tilt)) * Math.PI) / 180;
      const sin = Math.sin(theta);
      const cos = Math.cos(theta);
      const focal = 1.25 * s.height;
      const tan = s.height / focal;

      // Depth where the flat ground meets a given height on screen (0 is the top, 1 the bottom).
      const depthAt = (v: number) => {
        const q = (0.5 - v) * tan;
        const denom = sin - q * cos;
        return denom > 0.02 ? (cos + q * sin) / denom : 12;
      };
      const zNear = Math.max(0.2, depthAt(1.12));
      const zFar = Math.min(12, depthAt(0.14));
      const colsWanted = Number(p.density);
      const halfWidth = (((s.width / 2) / focal) * (sin + zFar * cos)) * 1.04;
      const dx = (2 * halfWidth) / colsWanted;
      const rows = Math.max(6, Math.min(110, Math.round((zFar - zNear) / dx)));
      const cols = colsWanted;
      const dz = (zFar - zNear) / rows;

      const amp = Number(p.height) * 0.13;
      const k = TAU / (Number(p.wavelength) * 0.62);
      const speed = Number(p.speed);
      const a1 = TAU * cycles(0.12 * speed, f.duration) * f.phase;
      const a2 = TAU * cycles(0.24 * speed, f.duration) * f.phase;
      const zc0 = zNear + (zFar - zNear) * 0.38;
      const shape = String(p.shape);
      const wave = (x: number, z: number): number => {
        if (shape === 'swell') return 0.72 * Math.sin(k * (z * 0.94 + x * 0.34) + a1) + 0.28 * Math.sin(k * 2.1 * (x * 0.8 - z * 0.3) + a2);
        if (shape === 'cross') return 0.5 * (Math.sin(k * (x * 0.72 + z * 0.7) + a1) + Math.sin(k * (-x * 0.72 + z * 0.7) + a1 + 1.4));
        const r = Math.hypot(x, z - zc0);
        return Math.sin(k * r - a1) / (1 + 0.5 * r);
      };

      const nx = cols + 1;
      const ny = rows + 1;
      const X = new Float32Array(nx * ny);
      const Y = new Float32Array(nx * ny);
      const Hgt = new Float32Array(nx * ny);
      // Row 0 is the far edge.
      for (let j = 0; j < ny; j++) {
        const z = zFar - j * dz;
        for (let i = 0; i < nx; i++) {
          const x = -halfWidth + i * dx;
          const h = wave(x, z);
          const y = amp * h - 1;
          const yc = y * cos + z * sin;
          const zc = Math.max(0.05, -y * sin + z * cos);
          X[j * nx + i] = s.width / 2 + (focal * x) / zc;
          Y[j * nx + i] = s.height / 2 - (focal * yc) / zc;
          Hgt[j * nx + i] = h;
        }
      }

      const width = Number(p.lineWidth) * s.unit;
      const solid = Boolean(p.solid);
      const tone = (h: number) => Math.max(0, Math.min(TONES - 1, Math.floor((0.5 + 0.5 * h) * TONES)));
      const colours = Array.from({ length: TONES }, (_, t) => f.ramp((t + 0.5) / TONES));
      const onScreen = (a: number, b: number) => !((X[a] < 0 && X[b] < 0) || (X[a] > s.width && X[b] > s.width));
      const paths: string[] = new Array(TONES);

      for (let j = 0; j < ny; j++) {
        const depth = j / rows;
        const fog = smoothstep(0, 0.42, depth);
        const style = { width: width * (0.55 + 0.45 * depth), cap: 'round' as const, join: 'round' as const, opacity: 0.12 + 0.88 * fog };
        const row = j * nx;

        if (solid && j < rows) {
          let d = `M${num(X[row])} ${num(Y[row])}`;
          for (let i = 1; i < nx; i++) d += `L${num(X[row + i])} ${num(Y[row + i])}`;
          for (let i = nx - 1; i >= 0; i--) d += `L${num(X[row + nx + i])} ${num(Y[row + nx + i])}`;
          s.path(`${d}Z`, { fill: bg });
        }

        // The line along this row, then the short lines running forward to the next row.
        // Segments are gathered by colour so each strip is only a handful of paths.
        paths.fill('');
        let last = -1;
        for (let i = 0; i < cols; i++) {
          const a = row + i;
          if (!onScreen(a, a + 1)) {
            last = -1;
            continue;
          }
          const t = tone((Hgt[a] + Hgt[a + 1]) / 2);
          if (t !== last) paths[t] += `M${num(X[a])} ${num(Y[a])}`;
          paths[t] += `L${num(X[a + 1])} ${num(Y[a + 1])}`;
          last = t;
        }
        if (j < rows) {
          for (let i = 0; i < nx; i++) {
            const a = row + i;
            if (!onScreen(a, a + nx)) continue;
            paths[tone((Hgt[a] + Hgt[a + nx]) / 2)] += `M${num(X[a])} ${num(Y[a])}L${num(X[a + nx])} ${num(Y[a + nx])}`;
          }
        }
        for (let t = 0; t < TONES; t++) if (paths[t]) s.path(paths[t], { ...style, stroke: colours[t] });
      }
    },
  }),
];
