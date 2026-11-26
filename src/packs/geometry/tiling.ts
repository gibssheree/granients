import { defineVector } from '@/engine/vector';

/**
 * Flat geometric constructions drawn as vector shapes: the Penrose rhomb tiling (never repeating,
 * built by repeatedly cutting golden triangles), and op-art whirls of nested polygons.
 */

const PHI = (1 + Math.sqrt(5)) / 2;
const r2 = (v: number) => Math.round(v * 100) / 100;
const fract = (v: number) => v - Math.floor(v);

type Tri = [number, number, number, number, number, number, number]; // kind, ax, ay, bx, by, cx, cy

/** Robinson triangles of a Penrose P3 tiling, after `n` deflations of a ten-triangle sun of radius R. */
function penrose(n: number, R: number): Tri[] {
  let tris: Tri[] = [];
  for (let i = 0; i < 10; i++) {
    let b = [Math.cos(((2 * i - 1) * Math.PI) / 10) * R, Math.sin(((2 * i - 1) * Math.PI) / 10) * R];
    let c = [Math.cos(((2 * i + 1) * Math.PI) / 10) * R, Math.sin(((2 * i + 1) * Math.PI) / 10) * R];
    if (i % 2 === 0) [b, c] = [c, b];
    tris.push([0, 0, 0, b[0], b[1], c[0], c[1]]);
  }
  for (let k = 0; k < n; k++) {
    const out: Tri[] = [];
    for (const [kind, ax, ay, bx, by, cx, cy] of tris) {
      if (kind === 0) {
        // A thin (36°) triangle becomes one thin and one thick.
        const px = ax + (bx - ax) / PHI;
        const py = ay + (by - ay) / PHI;
        out.push([0, cx, cy, px, py, bx, by], [1, px, py, cx, cy, ax, ay]);
      } else {
        // A thick (108°) triangle becomes two thick and one thin.
        const qx = bx + (ax - bx) / PHI;
        const qy = by + (ay - by) / PHI;
        const rx = bx + (cx - bx) / PHI;
        const ry = by + (cy - by) / PHI;
        out.push([1, rx, ry, cx, cy, ax, ay], [1, qx, qy, rx, ry, bx, by], [0, rx, ry, qx, qy, ax, ay]);
      }
    }
    tris = out;
  }
  return tris;
}

const tessellation = defineVector({
  id: 'geometry.penrose',
  name: 'Penrose tiling',
  palette: { mode: 'discrete', min: 3, max: 6, default: ['#1d3557', '#e63946', '#f1faee', '#a8dadc', '#457b9d'], moods: ['vivid', 'warm', 'cool', 'soft'] },
  params: {
    size: { type: 'float', label: 'Tile size', group: 'shape', default: 70, min: 25, max: 200, rand: [45, 110], animatable: false },
    motif: {
      type: 'select',
      label: 'Motif',
      group: 'shape',
      default: 'arcs',
      options: [
        { value: 'arcs', label: 'Arcs joining the edges' },
        { value: 'plain', label: 'Plain rhombs' },
        { value: 'stars', label: 'Rhombs with inlaid stars' },
      ],
      rand: ['arcs', 'arcs', 'plain', 'stars'],
    },
    line: { type: 'float', label: 'Line weight', group: 'shape', default: 2.5, min: 0, max: 8, rand: [1.5, 4] },
    arc: { type: 'float', label: 'Arc weight', group: 'shape', default: 7, min: 1, max: 16, rand: [4, 10], when: (p) => p.motif === 'arcs' },
    wave: { type: 'float', label: 'Colour wave', group: 'motion', hint: 'Rings of colour spreading from the centre.', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    spin: { type: 'float', label: 'Spin', group: 'motion', hint: 'Turns the tiling a fifth of a turn per loop step, which leaves it unchanged.', default: 1, min: 0, max: 3, rand: [0, 1.5] },
  },
  draw(s, f) {
    const p = f.params;
    const colors = f.colors.length >= 3 ? f.colors : [...f.colors, '#ffffff', '#888888'].slice(0, 3);
    const [ink, thin, thick] = colors;
    const extra = colors.slice(3);
    const cx = s.width / 2;
    const cy = s.height / 2;
    const R = Math.hypot(s.width, s.height) * 0.55;
    const tile = Math.max(10, Number(p.size) * s.unit);
    const n = Math.max(1, Math.min(9, Math.round(Math.log(R / tile) / Math.log(PHI))));
    const tris = penrose(n, R);
    const spin = Number(p.spin) > 0 ? Math.max(1, Math.round(Number(p.spin) * f.duration * 0.02)) : 0;
    // A fifth of a turn maps the tiling onto itself, so whole fifths per loop close the loop exactly.
    const angle = (fract(f.phase) * spin * 2 * Math.PI) / 5;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const X = (x: number, y: number) => r2(cx + x * ca - y * sa);
    const Y = (x: number, y: number) => r2(cy + x * sa + y * ca);
    const wave = Number(p.wave) > 0 ? Math.max(1, Math.round(Number(p.wave) * f.duration * 0.1)) : 0;
    const motif = String(p.motif);

    s.background(thick);
    // Fills, grouped by colour so the drawing stays a handful of paths.
    const fills = new Map<string, string>();
    const add = (color: string, d: string) => fills.set(color, (fills.get(color) ?? '') + d);
    const visible = (ax: number, ay: number) => Math.abs(X(ax, ay) - cx) < s.width / 2 + tile * 2 && Math.abs(Y(ax, ay) - cy) < s.height / 2 + tile * 2;
    for (const [kind, ax, ay, bx, by, qx, qy] of tris) {
      if (!visible(ax, ay)) continue;
      const tri = `M${X(ax, ay)} ${Y(ax, ay)}L${X(bx, by)} ${Y(bx, by)}L${X(qx, qy)} ${Y(qx, qy)}Z`;
      let color = kind === 0 ? thin : thick;
      if (extra.length && wave) {
        // Rings of the extra colours travel outward over the thick rhombs: every other band is
        // coloured, cycling through the extra colours, and the rings move a whole number of
        // pattern repeats per loop.
        const period = 2 * extra.length;
        const d = Math.hypot((bx + qx) / 2, (by + qy) / 2) / (tile * 2.6);
        const band = Math.floor(d - fract(f.phase) * wave * period);
        const m = ((band % period) + period) % period;
        if (kind === 1 && m % 2 === 0) color = extra[m / 2];
      }
      add(color, tri);
    }
    for (const [color, d] of fills) s.path(d, { fill: color });

    if (motif === 'stars') {
      // A small kite inside every thick rhomb half, pointing at its wide corner: they gather into stars.
      let d = '';
      for (const [kind, ax, ay, bx, by, qx, qy] of tris) {
        if (kind !== 1 || !visible(ax, ay)) continue;
        const mx = (bx + qx) / 2;
        const my = (by + qy) / 2;
        const k = 0.42;
        const ux = ax + (mx - ax) * k;
        const uy = ay + (my - ay) * k;
        const bxk = ax + (bx - ax) * 0.25;
        const byk = ay + (by - ay) * 0.25;
        const qxk = ax + (qx - ax) * 0.25;
        const qyk = ay + (qy - ay) * 0.25;
        d += `M${X(ax, ay)} ${Y(ax, ay)}L${X(bxk, byk)} ${Y(bxk, byk)}L${X(ux, uy)} ${Y(ux, uy)}L${X(qxk, qyk)} ${Y(qxk, qyk)}Z`;
      }
      s.path(d, { fill: ink, opacity: 0.85 });
    }
    if (motif === 'arcs') {
      // In every triangle, an arc around its apex joining the middles of its two long sides.
      // Neighbours share those middles, so the arcs join into endless curves.
      let thinD = '';
      let thickD = '';
      for (const [kind, ax, ay, bx, by, qx, qy] of tris) {
        if (!visible(ax, ay)) continue;
        const rad = Math.hypot(bx - ax, by - ay) / 2;
        const m1x = (ax + bx) / 2;
        const m1y = (ay + by) / 2;
        const m2x = (ax + qx) / 2;
        const m2y = (ay + qy) / 2;
        const cross = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
        const sweep = cross > 0 ? 1 : 0;
        const seg = `M${X(m1x, m1y)} ${Y(m1x, m1y)}A${r2(rad)} ${r2(rad)} 0 0 ${sweep} ${X(m2x, m2y)} ${Y(m2x, m2y)}`;
        if (kind === 0) thinD += seg;
        else thickD += seg;
      }
      const w = Number(p.arc) * s.unit;
      s.path(thickD, { stroke: ink, width: w, cap: 'round' });
      s.path(thinD, { stroke: extra[0] ?? thin, width: w * 0.7, cap: 'round' });
    }
    const lw = Number(p.line) * s.unit;
    if (lw > 0) {
      // Rhomb outlines: each triangle's two long sides (the short base is shared inside a rhomb).
      let d = '';
      for (const [, ax, ay, bx, by, qx, qy] of tris) {
        if (!visible(ax, ay)) continue;
        d += `M${X(qx, qy)} ${Y(qx, qy)}L${X(ax, ay)} ${Y(ax, ay)}L${X(bx, by)} ${Y(bx, by)}`;
      }
      s.path(d, { stroke: ink, width: lw, join: 'round', cap: 'round' });
    }
  },
});

/* ------------------------------------------------------------------- whirls */

const whirls = defineVector({
  id: 'geometry.whirls',
  name: 'Polygon whirls',
  palette: { mode: 'discrete', min: 2, max: 4, default: ['#111111', '#f4f1ea'], moods: ['mono', 'vivid', 'warm', 'cool', 'soft'] },
  params: {
    shape: {
      type: 'select',
      label: 'Shape',
      group: 'shape',
      default: 'square',
      animatable: false,
      options: [
        { value: 'square', label: 'Squares' },
        { value: 'triangle', label: 'Triangles' },
        { value: 'hexagon', label: 'Hexagons' },
      ],
      rand: ['square', 'square', 'triangle', 'hexagon'],
    },
    size: { type: 'float', label: 'Tile size', group: 'shape', default: 230, min: 80, max: 500, rand: [160, 320], animatable: false },
    depth: { type: 'int', label: 'Rings', group: 'shape', hint: 'How many polygons nest inside each tile.', default: 26, min: 6, max: 48, rand: [18, 34], animatable: false },
    twist: { type: 'float', label: 'Twist', group: 'shape', hint: 'How far each polygon turns inside the last.', default: 0.11, min: 0.03, max: 0.3, rand: [0.07, 0.16] },
    mirror: { type: 'bool', label: 'Alternate direction', group: 'shape', hint: 'Neighbouring tiles whirl opposite ways.', default: true, rand: 0.8 },
    pulse: { type: 'float', label: 'Pulse', group: 'motion', hint: 'How much the twist tightens and relaxes over the loop.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
  },
  draw(s, f) {
    const p = f.params;
    const colors = f.colors.length >= 2 ? f.colors : [f.colors[0] ?? '#111111', '#f4f1ea'];
    const kind = String(p.shape);
    const depth = Math.max(6, Math.min(48, Math.round(Number(p.depth))));
    const cycles = Number(p.speed) > 0 ? Math.max(1, Math.round(Number(p.speed) * f.duration * 0.1)) : 0;
    const base = Number(p.twist);
    const pulse = Number(p.pulse);
    const T = Math.max(20, Number(p.size) * s.unit);
    s.background(colors[1]);

    // Tiles: each is a polygon (corner list) and a direction.
    const tiles: { pts: number[]; dir: number; phase: number }[] = [];
    const cx = s.width / 2;
    const cy = s.height / 2;
    if (kind === 'hexagon') {
      const R = T / 2;
      const w = Math.sqrt(3) * R;
      const rows = Math.ceil(s.height / (1.5 * R) / 2) + 1;
      const cols = Math.ceil(s.width / w / 2) + 1;
      for (let j = -rows; j <= rows; j++) for (let i = -cols; i <= cols; i++) {
        const x = cx + i * w + (j & 1 ? w / 2 : 0);
        const y = cy + j * 1.5 * R;
        const pts: number[] = [];
        for (let k = 0; k < 6; k++) pts.push(x + R * Math.cos(Math.PI / 6 + (k * Math.PI) / 3), y + R * Math.sin(Math.PI / 6 + (k * Math.PI) / 3));
        tiles.push({ pts, dir: ((i + j * 2) % 3 + 3) % 3 === 0 ? -1 : 1, phase: (i * 0.13 + j * 0.21) % 1 });
      }
    } else if (kind === 'triangle') {
      const h = (T * Math.sqrt(3)) / 2;
      const rows = Math.ceil(s.height / h / 2) + 1;
      const cols = Math.ceil(s.width / T) + 2;
      for (let j = -rows; j <= rows; j++) for (let i = -cols; i <= cols; i++) {
        const x0 = cx + (i * T) / 2 - T / 4;
        const y0 = cy + j * h + h / 3;
        const up = ((i + j) & 1) === 0;
        const pts = up ? [x0, y0 + h / 2, x0 + T / 2, y0 - h / 2, x0 + T, y0 + h / 2] : [x0, y0 - h / 2, x0 + T, y0 - h / 2, x0 + T / 2, y0 + h / 2];
        tiles.push({ pts, dir: up ? 1 : -1, phase: 0 });
      }
    } else {
      const cols = Math.ceil(s.width / T / 2) + 1;
      const rows = Math.ceil(s.height / T / 2) + 1;
      for (let j = -rows; j < rows; j++) for (let i = -cols; i < cols; i++) {
        // Centred on a tile, so tile edges do not fall on the middle of the artwork.
        const x = cx + (i - 0.5) * T;
        const y = cy + (j - 0.5) * T;
        tiles.push({ pts: [x, y, x + T, y, x + T, y + T, x, y + T], dir: ((i + j) & 1) === 0 ? 1 : -1, phase: 0 });
      }
    }

    for (const tile of tiles) {
      const dir = p.mirror === false ? 1 : tile.dir;
      // The twist breathes over the loop, a little out of step across the tiles.
      const t = Math.min(0.45, Math.max(0.01, base * (1 + pulse * 0.6 * Math.sin(f.turn(cycles, tile.phase * Math.PI * 2)))));
      let pts = tile.pts;
      const m = pts.length / 2;
      for (let k = 0; k < depth; k++) {
        // Ink and paper alternate; with more colours the paper rings cycle through them.
        const fill = k % 2 === 0 ? colors[0] : colors[1 + (((k - 1) >> 1) % (colors.length - 1))];
        s.poly(pts.map(r2), { fill }, true);
        const next: number[] = [];
        for (let v = 0; v < m; v++) {
          const a = v;
          const b = (v + (dir > 0 ? 1 : m - 1)) % m;
          next.push(pts[a * 2] + (pts[b * 2] - pts[a * 2]) * t, pts[a * 2 + 1] + (pts[b * 2 + 1] - pts[a * 2 + 1]) * t);
        }
        pts = next;
      }
    }
  },
});

export const generators = [tessellation, whirls];
