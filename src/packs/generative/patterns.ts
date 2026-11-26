import { defineVector } from '@/engine/vector';
import { TAU, cycles, fmt, ground as groundFill, hash, mix } from './shared';

/**
 * Islamic star patterns by Hankin's method: lay down a tiling of regular polygons, then from the
 * middle of every edge send two rays into each polygon at a fixed "contact angle". Where rays from
 * neighbouring edges meet they form stars, and the lines run on unbroken from tile to tile.
 * The seed picks the colour rule and the turn of the lattice; the contact angle breathes slowly.
 */

interface Poly {
  /** Vertices, x0, y0, x1, y1, … */
  v: number[];
  kind: number;
  i: number;
  j: number;
}

const S2 = Math.SQRT2;
const S3 = Math.sqrt(3);

function regular(cx: number, cy: number, n: number, r: number, a0: number): number[] {
  const v: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = a0 + (k * TAU) / n;
    v.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return v;
}

/** Polygons of a tiling with edge `a`, covering the square |x|, |y| < R. */
function tiling(kind: string, a: number, R: number): Poly[] {
  const out: Poly[] = [];
  if (kind === '488') {
    const w = a * (1 + S2);
    const n = Math.ceil(R / w) + 1;
    const ro = a / (2 * Math.sin(Math.PI / 8));
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        out.push({ v: regular(i * w, j * w, 8, ro, Math.PI / 8), kind: 0, i, j });
        out.push({ v: regular((i + 0.5) * w, (j + 0.5) * w, 4, a / S2, 0), kind: 1, i, j });
      }
    }
  } else if (kind === '6') {
    const nx = Math.ceil(R / (1.5 * a)) + 1;
    const ny = Math.ceil(R / (S3 * a)) + 1;
    for (let i = -nx; i <= nx; i++) {
      for (let j = -ny; j <= ny; j++) {
        out.push({ v: regular(1.5 * a * i, S3 * a * (j + 0.5 * (i & 1)), 6, a, 0), kind: 0, i, j });
      }
    }
  } else if (kind === '36') {
    const ny = Math.ceil(R / (S3 * a)) + 1;
    const nx = Math.ceil(R / (2 * a)) + ny + 1;
    for (let j = -ny; j <= ny; j++) {
      for (let i = -nx; i <= nx; i++) {
        const cx = 2 * a * i + a * j;
        const cy = S3 * a * j;
        if (Math.abs(cx) > R + 3 * a) continue;
        out.push({ v: regular(cx, cy, 6, a, 0), kind: 0, i, j });
        out.push({ v: [cx + a, cy, cx + 1.5 * a, cy + (S3 * a) / 2, cx + 0.5 * a, cy + (S3 * a) / 2], kind: 1, i, j });
        out.push({ v: [cx + 1.5 * a, cy + (S3 * a) / 2, cx + 2.5 * a, cy + (S3 * a) / 2, cx + 2 * a, cy + S3 * a], kind: 2, i, j });
      }
    }
  } else {
    const n = Math.ceil(R / a) + 1;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) out.push({ v: regular((i + 0.5) * a, (j + 0.5) * a, 4, a / S2, Math.PI / 4), kind: (i + j) & 1, i, j });
  }
  return out;
}

/** The star inside one polygon for a contact angle (radians) and edge offset (0..0.5 of the edge). */
function star(v: number[], theta: number, delta: number): number[] {
  const n = v.length / 2;
  let cx = 0;
  let cy = 0;
  for (let k = 0; k < n; k++) {
    cx += v[2 * k] / n;
    cy += v[2 * k + 1] / n;
  }
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  // Per edge: forward start, forward direction, backward start, backward direction.
  const fa: number[] = [];
  const fd: number[] = [];
  const ba: number[] = [];
  const bd: number[] = [];
  for (let k = 0; k < n; k++) {
    const x0 = v[2 * k];
    const y0 = v[2 * k + 1];
    const x1 = v[(2 * k + 2) % (2 * n)];
    const y1 = v[(2 * k + 3) % (2 * n)];
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ex = (x1 - x0) / len;
    const ey = (y1 - y0) / len;
    let nx = cx - mx;
    let ny = cy - my;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const off = delta * len * 0.5;
    fa.push(mx - ex * off, my - ey * off);
    fd.push(c * ex + s * nx, c * ey + s * ny);
    ba.push(mx + ex * off, my + ey * off);
    bd.push(-c * ex + s * nx, -c * ey + s * ny);
  }
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    const px = fa[2 * k];
    const py = fa[2 * k + 1];
    const dx = fd[2 * k];
    const dy = fd[2 * k + 1];
    const qx = ba[2 * k1];
    const qy = ba[2 * k1 + 1];
    const ex = bd[2 * k1];
    const ey = bd[2 * k1 + 1];
    // p + s d = q + t e
    const det = -dx * ey + ex * dy;
    let ix = v[2 * k1];
    let iy = v[2 * k1 + 1];
    if (Math.abs(det) > 1e-9) {
      const rx = qx - px;
      const ry = qy - py;
      const sv = (-rx * ey + ex * ry) / det;
      if (sv > 0) {
        ix = px + dx * sv;
        iy = py + dy * sv;
      }
    }
    out.push(px, py, ix, iy, qx, qy);
  }
  return out;
}

const path = (pts: number[]) => {
  let d = `M${fmt(pts[0])} ${fmt(pts[1])}`;
  for (let i = 2; i < pts.length; i += 2) d += `L${fmt(pts[i])} ${fmt(pts[i + 1])}`;
  return `${d}Z`;
};

export const generators = [
  defineVector({
    id: 'generative.patterns',
    name: 'Star lattice',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#0f4c5c', '#e36414', '#9a031e', '#fb8b24', '#5f0f40'], moods: ['vivid', 'warm', 'cool', 'dark'] },
    params: {
      ground: { type: 'color', label: 'Ground', group: 'color', default: '#efe3c8' },
      strap: { type: 'color', label: 'Lines', group: 'color', default: '#f8f1e1' },
      outline: { type: 'color', label: 'Line edges', group: 'color', default: '#2a1f17' },
      tiling: {
        type: 'select',
        label: 'Lattice',
        group: 'shape',
        hint: 'The tiling the stars are grown from.',
        default: '488',
        options: [
          { value: '488', label: 'Octagons and squares' },
          { value: '6', label: 'Hexagons' },
          { value: '36', label: 'Hexagons and triangles' },
          { value: '4', label: 'Squares' },
        ],
        rand: ['488', '488', '6', '36', '4'],
        animatable: false,
      },
      size: { type: 'float', label: 'Tile size', group: 'shape', default: 74, min: 30, max: 180, rand: [55, 100] },
      angle: { type: 'float', label: 'Contact angle', group: 'shape', unit: '°', hint: 'The angle the lines leave each edge at. Larger angles give sharper stars.', default: 62, min: 20, max: 80, rand: [48, 70] },
      cross: { type: 'float', label: 'Edge gap', group: 'shape', hint: 'Splits each meeting point into two, so the lines cross over the edges.', default: 0, min: 0, max: 0.5, rand: [0, 0.25] },
      petals: { type: 'bool', label: 'Colour the petals', group: 'color', hint: 'Fills the shapes between the stars as well.', default: true, rand: 0.7 },
      width: { type: 'float', label: 'Line width', group: 'shape', default: 7, min: 0, max: 20, rand: [4, 10] },
      breathe: { type: 'float', label: 'Breathing', group: 'motion', unit: '°', hint: 'How far the contact angle swings.', default: 9, min: 0, max: 25, rand: [5, 14] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      const rng = f.rng;
      const ground = String(p.ground);
      groundFill(s, ground);
      const a = Number(p.size) * s.unit;
      const W = s.width;
      const H = s.height;
      const R = Math.hypot(W, H) / 2 + 2 * a;
      const kind = String(p.tiling);
      const polys = tiling(kind, a, R);
      const rot = rng.pick([0, 0, Math.PI / 12, Math.PI / 4, Math.PI / 6]);
      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      // Squares and triangles thin out to bare lines at steep angles, so their range is capped.
      const cap = kind === '4' ? 60 : kind === '36' ? 64 : 85;
      const theta = (Math.min(cap, Math.max(8, Number(p.angle) + Number(p.breathe) * Math.sin(TAU * cyc * f.phase))) * Math.PI) / 180;
      const delta = Number(p.cross);
      const colors = f.colors;
      // Colour rule: each kind of polygon gets a colour; a seeded lattice rule picks out accents.
      const base = rng.shuffle(colors.map((_, i) => i));
      const every = rng.int(2, 4);
      const salt = rng.int(0, 1 << 20);
      const rule = rng.int(0, 2);
      const cr = Math.cos(rot);
      const sr = Math.sin(rot);
      const fills = new Map<string, string>();
      const kites = new Map<string, string>();
      let lines = '';
      const add = (map: Map<string, string>, col: string, d: string) => map.set(col, (map.get(col) ?? '') + d);
      const tone = (k: number) => colors[base[k % base.length] % colors.length];
      const petal = mix(ground, tone(colors.length + 1), 0.22);

      for (const poly of polys) {
        let cx = 0;
        let cy = 0;
        const n = poly.v.length / 2;
        for (let k = 0; k < n; k++) {
          cx += poly.v[2 * k] / n;
          cy += poly.v[2 * k + 1] / n;
        }
        const sx = W / 2 + cx * cr - cy * sr;
        const sy = H / 2 + cx * sr + cy * cr;
        if (sx < -2 * a || sx > W + 2 * a || sy < -2 * a || sy > H + 2 * a) continue;
        const pts = poly.v.slice();
        for (let k = 0; k < n; k++) {
          const x = pts[2 * k];
          const y = pts[2 * k + 1];
          pts[2 * k] = W / 2 + x * cr - y * sr;
          pts[2 * k + 1] = H / 2 + x * sr + y * cr;
        }
        const st = star(pts, theta, delta);
        const pick =
          rule === 0 ? (poly.i + poly.j) % every === 0 : rule === 1 ? (poly.i * 2 + poly.j * 3) % (every + 1) === 0 : hash(poly.i + 99, poly.j + 7, salt) < 0.28;
        const starCol = tone(poly.kind + (pick ? 2 : 0));
        add(fills, starCol, path(st));
        // The corners left between the star and the tile edge: together with the neighbours'
        // corners they make the petals and kites of the pattern.
        const kiteCol = petal;
        for (let k = 0; k < n; k++) {
          const v = (k + 1) % n;
          add(kites, kiteCol, path([st[6 * k], st[6 * k + 1], st[6 * k + 2], st[6 * k + 3], st[6 * k + 4], st[6 * k + 5], pts[2 * v], pts[2 * v + 1]]));
        }
        lines += path(st);
      }
      if (p.petals) for (const [col, d] of kites) s.path(d, { fill: col });
      for (const [col, d] of fills) s.path(d, { fill: col });
      const w = Number(p.width) * s.unit;
      if (w > 0) {
        s.path(lines, { stroke: String(p.outline), width: w * 1.7, join: 'round' });
        s.path(lines, { stroke: String(p.strap), width: w, join: 'round' });
      }
    },
  }),
];
