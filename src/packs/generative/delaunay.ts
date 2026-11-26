import { Delaunay } from 'd3-delaunay';
import { createRng } from '@/engine/rng';
import { defineVector } from '@/engine/vector';
import { TAU, cycles, fmt, ground, memo, mix } from './shared';

/**
 * Low-poly art from a Delaunay triangulation: seeded points (denser where a noise field says so)
 * are joined into triangles, each filled with the colour of a gradient at its centre and shaded
 * as a facet tilted toward or away from the light. The points wander a little, so the facets flex.
 */

const layouts = memo<Float64Array>(6);

export const generators = [
  defineVector({
    id: 'generative.delaunay',
    name: 'Low-poly triangulation',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#0d1b2a', '#1b4965', '#5fa8d3', '#cae9ff', '#ffb4a2', '#e5989b'] },
    params: {
      points: { type: 'int', label: 'Points', group: 'shape', default: 260, min: 30, max: 1200, rand: [160, 420], animatable: false },
      clumping: { type: 'float', label: 'Clumping', group: 'shape', hint: 'Gathers points into some areas, leaving large facets elsewhere.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8], animatable: false },
      angle: { type: 'angle', label: 'Gradient angle', group: 'color', default: 35, rand: [0, 360] },
      relief: { type: 'float', label: 'Facet shading', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      wires: { type: 'float', label: 'Edges', group: 'texture', hint: 'Draws the triangle edges.', default: 0.18, min: 0, max: 1, rand: [0, 0.35] },
      wander: { type: 'float', label: 'Wander', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const asp = W / H;
      ground(s, f.ramp(0.5));
      const n = Number(p.points);
      const clump = Number(p.clumping);
      // Layout in unit-height space, cached; uses its own generator so the main sequence is unaffected.
      const base = layouts(`${f.seed}|${n}|${clump}|${asp.toFixed(4)}`, () => {
        const rng = createRng(((f.seed || 1) * 4099 + 7) >>> 0);
        const out: number[] = [];
        // Frame points keep the edges covered.
        const ex = Math.max(3, Math.round(Math.sqrt(n) * 0.5 * asp));
        const ey = Math.max(3, Math.round(Math.sqrt(n) * 0.5));
        for (let i = 0; i <= ex; i++) out.push((i / ex) * asp, 0, (i / ex) * asp, 1);
        for (let j = 1; j < ey; j++) out.push(0, j / ey, asp, j / ey);
        const fixed = out.length / 2;
        let tries = 0;
        while (out.length / 2 < fixed + n && tries < n * 40) {
          tries++;
          const x = rng.range(0, asp);
          const y = rng.range(0, 1);
          const d = 0.5 + 0.5 * f.noise.n2(x * 1.8 + 31, y * 1.8 - 17);
          if (rng.next() > (1 - clump) + clump * d * d * 1.6) continue;
          out.push(x, y);
        }
        return Float64Array.from(out);
      });
      const rng = f.rng;
      const total = base.length / 2;
      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      const a = TAU * cyc * f.phase;
      const reach = (Number(p.wander) * 0.3) / Math.sqrt(n / asp);
      const pts = new Float64Array(total * 2);
      const z = new Float64Array(total);
      for (let i = 0; i < total; i++) {
        const ph = rng.range(0, TAU);
        let x = base[2 * i];
        let y = base[2 * i + 1];
        // Frame points stay put so the picture is always covered.
        const edge = x <= 1e-9 || y <= 1e-9 || x >= asp - 1e-9 || y >= 1 - 1e-9;
        if (!edge) {
          x += reach * Math.cos(a + ph);
          y += reach * Math.sin(a * (rng.chance(0.5) ? 1 : -1) + ph);
        }
        pts[2 * i] = x * H;
        pts[2 * i + 1] = y * H;
        // Height used to tilt the facets.
        z[i] = f.noise.n2(base[2 * i] * 3.1 - 8, base[2 * i + 1] * 3.1 + 5) + 0.4 * Math.sin(a + ph) * Number(p.wander);
      }
      const tri = new Delaunay(pts).triangles;
      const ang = (Number(p.angle) * Math.PI) / 180;
      const gx = Math.cos(ang);
      const gy = Math.sin(ang);
      const span = Math.abs(gx) * asp + Math.abs(gy);
      const g0 = Math.min(0, gx * asp) + Math.min(0, gy);
      const relief = Number(p.relief);
      // Light from the upper left, a little toward the viewer.
      const lx = -0.5;
      const ly = -0.6;
      const lz = 0.62;
      const fills = new Map<string, string>();
      let wire = '';
      const heightScale = 0.18;
      for (let t = 0; t < tri.length; t += 3) {
        const i0 = tri[t];
        const i1 = tri[t + 1];
        const i2 = tri[t + 2];
        const x0 = pts[2 * i0] / H;
        const y0 = pts[2 * i0 + 1] / H;
        const x1 = pts[2 * i1] / H;
        const y1 = pts[2 * i1 + 1] / H;
        const x2 = pts[2 * i2] / H;
        const y2 = pts[2 * i2 + 1] / H;
        const cx = (x0 + x1 + x2) / 3;
        const cy = (y0 + y1 + y2) / 3;
        const g = ((cx * gx + cy * gy - g0) / span) * 0.85 + 0.15 * (0.5 + 0.5 * f.noise.n2(cx * 2 + 3, cy * 2 - 3));
        // Facet normal from the three corner heights.
        const ax = x1 - x0;
        const ay = y1 - y0;
        const az = (z[i1] - z[i0]) * heightScale;
        const bx = x2 - x0;
        const by = y2 - y0;
        const bz = (z[i2] - z[i0]) * heightScale;
        let nx = ay * bz - az * by;
        let ny = az * bx - ax * bz;
        let nz = ax * by - ay * bx;
        if (nz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const nl = Math.hypot(nx, ny, nz) || 1;
        const lambert = (nx * lx + ny * ly + nz * lz) / nl;
        const base = f.ramp(Math.min(1, Math.max(0, g)));
        const k = (lambert - 0.72) * 1.7 * relief;
        const col = k >= 0 ? mix(base, '#ffffff', Math.min(0.35, k)) : mix(base, '#000000', Math.min(0.3, -k));
        const d = `M${fmt(pts[2 * i0])} ${fmt(pts[2 * i0 + 1])}L${fmt(pts[2 * i1])} ${fmt(pts[2 * i1 + 1])}L${fmt(pts[2 * i2])} ${fmt(pts[2 * i2 + 1])}Z`;
        fills.set(col, (fills.get(col) ?? '') + d);
        wire += d;
      }
      // Each facet is also stroked in its own colour, so no hairline gaps show between them.
      for (const [col, d] of fills) s.path(d, { fill: col, stroke: col, width: 0.8 * s.unit, join: 'round' });
      const wires = Number(p.wires);
      if (wires > 0) s.path(wire, { stroke: '#ffffff', width: 1 * s.unit, opacity: wires * 0.6, join: 'round' });
    },
  }),
];
