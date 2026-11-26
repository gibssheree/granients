import { createRng } from '@/engine/rng';
import { defineVector } from '@/engine/vector';
import { TAU, circlePath, cycles, fmt, ground, memo } from './shared';

/**
 * Circle packing, built constructively: thousands of candidate points are tried in seeded order
 * and each grows into the largest circle that fits between the circles already placed and the
 * boundary, up to a size set by a noise field. Large circles become targets, middling ones turn
 * as two-tone discs, the smallest fill the gaps as dots.
 */

const packings = memo<Float64Array>(6);

function pack(seed: number, asp: number, boundary: string, maxR: number, minR: number, gap: number, variation: number, noise: (x: number, y: number) => number): Float64Array {
  const rng = createRng(((seed || 1) * 2654435761) >>> 0 || 1);
  const out: number[] = [];
  const cell = 2 * maxR;
  const gw = Math.ceil(asp / cell) + 1;
  const gh = Math.ceil(1 / cell) + 1;
  const grid: number[][] = Array.from({ length: gw * gh }, () => []);
  const margin = 0.05;
  const R = 0.46;
  const cx = asp / 2;
  const edge = (x: number, y: number) => {
    if (boundary === 'circle') return R - Math.hypot(x - cx, y - 0.5);
    if (boundary === 'frame') return Math.min(x - margin, asp - margin - x, y - margin, 1 - margin - y);
    return Math.min(x + maxR * 0.6, asp + maxR * 0.6 - x, y + maxR * 0.6, 1 + maxR * 0.6 - y);
  };
  const attempts = 14000;
  for (let a = 0; a < attempts; a++) {
    const x = rng.range(-0.02, asp + 0.02);
    const y = rng.range(-0.02, 1.02);
    const f = Math.min(1, Math.max(0, 0.5 + 0.7 * noise(x * 1.6, y * 1.6)));
    const field = 1 - variation * (1 - f * f);
    // Early attempts may be large; later ones only fill gaps.
    const cap = Math.max(minR, maxR * field * Math.pow(1 - a / attempts, 2));
    let allowed = Math.min(cap, edge(x, y) - gap);
    if (allowed < minR) continue;
    const gx = Math.min(gw - 1, Math.max(0, Math.floor(x / cell)));
    const gy = Math.min(gh - 1, Math.max(0, Math.floor(y / cell)));
    for (let j = gy - 1; j <= gy + 1 && allowed >= minR; j++) {
      if (j < 0 || j >= gh) continue;
      for (let i = gx - 1; i <= gx + 1; i++) {
        if (i < 0 || i >= gw) continue;
        for (const k of grid[j * gw + i]) {
          const d = Math.hypot(x - out[3 * k], y - out[3 * k + 1]) - out[3 * k + 2] - gap;
          if (d < allowed) allowed = d;
        }
      }
    }
    if (allowed < minR) continue;
    const idx = out.length / 3;
    out.push(x, y, allowed);
    grid[Math.min(gh - 1, Math.max(0, gy)) * gw + Math.min(gw - 1, Math.max(0, gx))].push(idx);
  }
  return Float64Array.from(out);
}

export const generators = [
  defineVector({
    id: 'generative.packing',
    name: 'Circle packing',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51', '#f6efe2'], moods: ['vivid', 'warm', 'cool', 'soft', 'dark'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#1b1d24' },
      boundary: {
        type: 'select',
        label: 'Boundary',
        group: 'shape',
        default: 'frame',
        options: [
          { value: 'circle', label: 'Circle' },
          { value: 'frame', label: 'Frame' },
          { value: 'bleed', label: 'Full bleed' },
        ],
        rand: ['circle', 'frame', 'bleed'],
        animatable: false,
      },
      largest: { type: 'float', label: 'Largest circle', group: 'shape', default: 0.12, min: 0.04, max: 0.25, rand: [0.08, 0.16], animatable: false },
      smallest: { type: 'float', label: 'Smallest circle', group: 'shape', default: 0.006, min: 0.003, max: 0.03, rand: [0.005, 0.01], animatable: false },
      gap: { type: 'float', label: 'Spacing', group: 'shape', default: 0.004, min: 0, max: 0.02, rand: [0.002, 0.007], animatable: false },
      variation: { type: 'float', label: 'Size contrast', group: 'shape', hint: 'Gathers the large circles in some areas and small ones in others.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.9], animatable: false },
      rings: { type: 'int', label: 'Rings', group: 'texture', hint: 'Rings inside the large circles.', default: 4, min: 1, max: 8, rand: [2, 5] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      ground(s, String(p.background));
      const H = s.height;
      const asp = s.width / H;
      const maxR = Number(p.largest);
      const minR = Math.min(maxR * 0.8, Number(p.smallest));
      const circles = packings(`${f.seed}|${asp.toFixed(4)}|${p.boundary}|${maxR}|${minR}|${p.gap}|${p.variation}`, () =>
        pack(f.seed, asp, String(p.boundary), maxR, minR, Number(p.gap), Number(p.variation), (x, y) => f.noise.n2(x, y)),
      );
      const rng = f.rng;
      const colors = f.colors;
      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      const a = TAU * cyc * f.phase;
      const rings = Number(p.rings);
      // Paths grouped by drawing layer and colour, so thousands of circles stay a few dozen paths.
      const layers: Map<string, string>[] = Array.from({ length: rings + 2 }, () => new Map());
      const add = (layer: number, col: string, d: string) => layers[layer].set(col, (layers[layer].get(col) ?? '') + d);
      const n = circles.length / 3;
      for (let i = 0; i < n; i++) {
        const x = circles[3 * i] * H;
        const y = circles[3 * i + 1] * H;
        const r = circles[3 * i + 2] * H;
        const c0 = rng.int(0, colors.length - 1);
        const step = rng.int(1, Math.max(1, colors.length - 1));
        const spin = (rng.chance(0.5) ? 1 : -1) * (rng.chance(0.3) ? 2 : 1);
        const ph = rng.range(0, TAU);
        const rel = circles[3 * i + 2] / maxR;
        if (rel > 0.45) {
          // Target: rings of alternating colours, the centre drifting off-centre and back.
          for (let k = 0; k < rings; k++) {
            const rr = r * (1 - k / rings);
            const off = (k / rings) * r * 0.18 * Math.sin(a * spin + ph);
            add(k, colors[(c0 + k * step) % colors.length], circlePath(x + off * Math.cos(ph), y + off * Math.sin(ph), rr));
          }
        } else if (rel > 0.18) {
          // Two-tone disc turning on its centre.
          add(0, colors[c0], circlePath(x, y, r));
          const t = ph + a * spin;
          const ex = Math.cos(t) * r;
          const ey = Math.sin(t) * r;
          add(1, colors[(c0 + step) % colors.length], `M${fmt(x + ex)} ${fmt(y + ey)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x - ex)} ${fmt(y - ey)}Z`);
        } else {
          add(0, colors[c0], circlePath(x, y, r));
        }
      }
      for (const layer of layers) for (const [col, d] of layer) s.path(d, { fill: col });
    },
  }),
];
