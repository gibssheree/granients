import { Delaunay } from 'd3-delaunay';
import { createRng } from '@/engine/rng';
import { defineVector } from '@/engine/vector';
import { TAU, cycles, fmt, ground, memo, mix, shade } from './shared';

/**
 * A stained-glass window from a Voronoi diagram: seeded points are relaxed (Lloyd's algorithm)
 * until the cells are even, then each cell is a pane of coloured glass set in dark lead. Light
 * shimmers through the panes as the points drift on small circles.
 */

const relaxed = memo<Float64Array>(6);

function relax(seedPts: Float64Array, w: number, h: number, iterations: number): Float64Array {
  const pts = Float64Array.from(seedPts);
  for (let it = 0; it < iterations; it++) {
    const v = new Delaunay(pts).voronoi([0, 0, w, h]);
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) {
      const poly = v.cellPolygon(i);
      if (!poly) continue;
      let a = 0;
      let cx = 0;
      let cy = 0;
      for (let k = 0; k < poly.length - 1; k++) {
        const [x0, y0] = poly[k];
        const [x1, y1] = poly[k + 1];
        const c = x0 * y1 - x1 * y0;
        a += c;
        cx += (x0 + x1) * c;
        cy += (y0 + y1) * c;
      }
      if (Math.abs(a) > 1e-9) {
        pts[2 * i] = cx / (3 * a);
        pts[2 * i + 1] = cy / (3 * a);
      }
    }
  }
  return pts;
}

export const generators = [
  defineVector({
    id: 'generative.voronoi',
    name: 'Stained glass',
    palette: { mode: 'discrete', min: 2, max: 10, default: ['#0b3d91', '#1e88e5', '#c62828', '#f9a825', '#2e7d32', '#6a1b9a', '#00838f'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      lead: { type: 'color', label: 'Lead', group: 'color', default: '#17140f' },
      cells: { type: 'int', label: 'Panes', group: 'shape', default: 150, min: 12, max: 600, rand: [90, 260], animatable: false },
      relax: { type: 'int', label: 'Evenness', group: 'shape', hint: 'Rounds of relaxation: more gives rounder, more even panes.', default: 3, min: 0, max: 8, rand: [1, 5], animatable: false },
      clusters: { type: 'float', label: 'Colour clusters', group: 'color', hint: 'High values group panes of the same colour together.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.85] },
      leadWidth: { type: 'float', label: 'Lead width', group: 'shape', default: 7, min: 1, max: 16, rand: [5, 10] },
      glow: { type: 'float', label: 'Light', group: 'light', hint: 'Brightness of the light shining through.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      drift: { type: 'float', label: 'Drift', group: 'motion', hint: 'How far the panes move.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const lead = String(p.lead);
      ground(s, lead);
      const n = Number(p.cells);
      // Points are laid out in a unit-height space so the result does not depend on export size.
      const asp = W / H;
      const base = relaxed(`${f.seed}|${n}|${p.relax}|${asp.toFixed(4)}`, () => {
        // Its own generator, so the main sequence is the same whether or not the layout was cached.
        const rng = createRng(((f.seed || 1) * 7919 + 13) >>> 0);
        const seedPts = new Float64Array(n * 2);
        for (let i = 0; i < n; i++) {
          seedPts[2 * i] = rng.range(0, asp);
          seedPts[2 * i + 1] = rng.range(0, 1);
        }
        return relax(seedPts, asp, 1, Number(p.relax));
      });
      const rng = f.rng;
      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      const a = TAU * cyc * f.phase;
      const reach = (Number(p.drift) * 0.35) / Math.sqrt(n / asp);
      const pts = new Float64Array(n * 2);
      const phs = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const ph = rng.range(0, TAU);
        const dir = rng.chance(0.5) ? 1 : -1;
        phs[i] = ph;
        pts[2 * i] = (base[2 * i] + reach * Math.cos(dir * a + ph)) * H;
        pts[2 * i + 1] = (base[2 * i + 1] + reach * Math.sin(dir * a + ph)) * H;
      }
      const vor = new Delaunay(pts).voronoi([0, 0, W, H]);
      const colors = f.colors;
      const clusters = Number(p.clusters);
      const glow = Number(p.glow);
      const lw = Number(p.leadWidth) * s.unit;
      // Colour regions: a few seeded centres, each pane taking the colour of the nearest one
      // (or, with low clustering, a colour of its own).
      const regions = Array.from({ length: Math.max(colors.length * 2, 6) }, (_, k) => ({ x: rng.range(0, asp), y: rng.range(0, 1), c: colors[k % colors.length] }));
      // Three layers per pane: dark rim, body, and a bright core where the light comes through.
      const layers = [new Map<string, string>(), new Map<string, string>(), new Map<string, string>()];
      let edges = '';
      const ring = (poly: [number, number][], cx: number, cy: number, k: number, dy: number) => {
        let e = '';
        for (let q = 0; q < poly.length - 1; q++) e += `${q === 0 ? 'M' : 'L'}${fmt(cx + (poly[q][0] - cx) * k)} ${fmt(cy + (poly[q][1] - cy) * k + dy)}`;
        return `${e}Z`;
      };
      for (let i = 0; i < n; i++) {
        const poly = vor.cellPolygon(i) as [number, number][] | null;
        if (!poly) continue;
        const bx = base[2 * i];
        const by = base[2 * i + 1];
        let best = 0;
        let bestD = Infinity;
        regions.forEach((r, k) => {
          const d = Math.hypot(r.x - bx, r.y - by) + 0.08 * f.noise.n2(bx * 4 + k, by * 4);
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        });
        const own = rng.pick(colors);
        const c = rng.chance(clusters) ? regions[best].c : own;
        // Light passing through: a slow wave of brightness across the window.
        const light = f.noise.loop2(bx * 1.2 + 9, by * 1.2 - 4, f.phase, cyc * 0.8);
        const k = Math.max(-0.3, Math.min(0.45, light * 0.6 + (glow - 0.5) * 0.5 + 0.08 * Math.sin(phs[i])));
        const body = k >= 0 ? shade(c, k) : shade(c, k);
        const rim = shade(c, -0.35 + k * 0.3);
        const core = mix(shade(c, 0.35 + k * 0.5), '#ffffff', 0.12 * glow);
        let cx = 0;
        let cy = 0;
        for (let q = 0; q < poly.length - 1; q++) {
          cx += poly[q][0];
          cy += poly[q][1];
        }
        cx /= poly.length - 1;
        cy /= poly.length - 1;
        const d = ring(poly, cx, cy, 1, 0);
        layers[0].set(rim, (layers[0].get(rim) ?? '') + d);
        layers[1].set(body, (layers[1].get(body) ?? '') + ring(poly, cx, cy, 0.72, 0));
        layers[2].set(core, (layers[2].get(core) ?? '') + ring(poly, cx, cy, 0.32 + 0.1 * glow, -lw * 0.3));
        edges += d;
      }
      for (const layer of layers) for (const [col, d] of layer) s.path(d, { fill: col });
      s.path(edges, { stroke: lead, width: lw, join: 'round' });
      // A thin highlight on the lead.
      s.path(edges, { stroke: shade(lead, 0.35), width: Math.max(0.5 * s.unit, lw * 0.18), join: 'round', opacity: 0.5 });
    },
  }),
];
