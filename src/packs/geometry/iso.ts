import { hexToOklch, oklchToHex } from '@/engine/color';
import { type Surface, defineVector } from '@/engine/vector';
import { smooth } from './studio';

/**
 * Flat-shaded isometric drawings in vector form: a terraced block of stone with stairs and moving
 * lifts, and the Penrose stairs, an endless staircase that climbs all the way round and arrives
 * back where it began, with figures walking it for ever.
 */

/** Three tones for the visible faces of a block: lit top, the face toward the left, the face toward the right. */
interface Tones {
  top: string;
  left: string;
  right: string;
}

/** Tones from a base colour: lighter top, darker sides, in perceptual lightness so every palette works. */
function tones(hex: string, light = 0.5): Tones {
  const o = hexToOklch(hex);
  const at = (dl: number, dc = 1) => oklchToHex({ l: Math.min(0.97, Math.max(0.08, o.l + dl)), c: o.c * dc, h: o.h });
  const k = light - 0.5;
  return { top: at(0.1, 0.9), left: at(-0.06 + 0.12 * k), right: at(-0.18 - 0.12 * k, 1.05) };
}

/** Isometric projection: cell units to artwork pixels around an origin. */
interface Iso {
  ox: number;
  oy: number;
  c: number;
}
const P = (v: Iso, x: number, y: number, z: number): [number, number] => [v.ox + (x - y) * v.c, v.oy + (x + y) * v.c * 0.5 - z * v.c];

/** A box x..x+w, y..y+d, z..z+h drawn as its three visible faces. */
function box(s: Surface, v: Iso, x: number, y: number, z: number, w: number, d: number, h: number, t: Tones, edge: string | null, edgeW: number) {
  const pts = (list: [number, number, number][]) => list.flatMap(([a, b, c]) => P(v, a, b, c));
  const style = (fill: string) => (edge ? { fill, stroke: edge, width: edgeW, join: 'round' as const } : { fill });
  s.poly(pts([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]), style(t.top), true);
  s.poly(pts([[x + w, y, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x + w, y, z]]), style(t.right), true);
  s.poly(pts([[x, y + d, z + h], [x + w, y + d, z + h], [x + w, y + d, z], [x, y + d, z]]), style(t.left), true);
}

/* --------------------------------------------------------------- terraces */

const isometric = defineVector({
  id: 'geometry.isometric',
  name: 'Isometric terraces',
  palette: { mode: 'discrete', min: 2, max: 6, default: ['#e9d8a6', '#94d2bd', '#0a9396', '#ee9b00', '#ca6702'], moods: ['vivid', 'warm', 'cool', 'soft'] },
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#1f2a33' },
    size: { type: 'int', label: 'Size', group: 'shape', hint: 'Blocks along each side.', default: 7, min: 4, max: 11, rand: [5, 9], animatable: false },
    height: { type: 'int', label: 'Levels', group: 'shape', default: 5, min: 2, max: 8, rand: [3, 6], animatable: false },
    stairs: { type: 'float', label: 'Stairs', group: 'shape', hint: 'How many level changes get a flight of steps.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.9] },
    lifts: { type: 'int', label: 'Moving lifts', group: 'motion', default: 3, min: 0, max: 6, rand: [1, 4], animatable: false },
    light: { type: 'float', label: 'Light side', group: 'light', hint: 'Which side faces are brighter.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
    outline: { type: 'float', label: 'Outline', group: 'shape', default: 0, min: 0, max: 3, rand: [0, 1.5] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
  },
  draw(s, f) {
    const p = f.params;
    const rng = f.rng;
    s.background(String(p.background));
    const n = Math.max(4, Math.min(11, Math.round(Number(p.size))));
    const levels = Math.max(2, Math.min(8, Math.round(Number(p.height))));
    // Terraces: a stepped mound, highest near a seeded peak, broken into plateaus.
    const px = rng.range(0.3, 0.7) * (n - 1);
    const py = rng.range(0.3, 0.7) * (n - 1);
    const H: number[][] = [];
    for (let i = 0; i < n; i++) {
      H.push([]);
      for (let j = 0; j < n; j++) {
        const d = Math.max(Math.abs(i - px), Math.abs(j - py)) / (n * 0.55) + 0.25 * f.noise.n2(i * 0.45, j * 0.45);
        H[i].push(Math.max(1, Math.min(levels, Math.round(levels * (1 - d) + 0.4))));
      }
    }
    // Stairs: on a cell one level below its back neighbour, climbing toward it.
    const stairOn = new Map<string, 'x' | 'y'>();
    const stairs = Number(p.stairs);
    for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
      if (H[i - 1][j] === H[i][j] + 1 && rng.next() < stairs) stairOn.set(`${i},${j}`, 'x');
      else if (H[i][j - 1] === H[i][j] + 1 && rng.next() < stairs) stairOn.set(`${i},${j}`, 'y');
    }
    // Lifts: a few cells that rise and sink.
    const liftAt = new Map<string, number>();
    const liftCount = Math.max(0, Math.min(6, Math.round(Number(p.lifts))));
    for (let k = 0; k < liftCount * 4 && liftAt.size < liftCount; k++) {
      const i = Math.floor(rng.next() * n);
      const j = Math.floor(rng.next() * n);
      const key = `${i},${j}`;
      if (!stairOn.has(key) && !liftAt.has(key)) liftAt.set(key, rng.next());
    }

    const colors = f.colors.length ? f.colors : ['#cccccc'];
    const light = Number(p.light);
    const shade = colors.map((c) => tones(c, light));
    const edgeW = Number(p.outline) * s.unit;
    const edge = edgeW > 0 ? String(p.background) : null;

    // Fit the whole mound: its width is 2n cells of c, its height n + levels.
    const span = Math.max(1, n);
    const c = Math.min(s.width / (2 * span + 1.5), s.height / (span + levels + 1.5)) * 0.92;
    const v: Iso = { ox: s.width / 2, oy: s.height / 2 - (n * c) / 2 + (levels * c) / 2 - c * 0.2, c };
    const cycles = Number(p.speed) > 0 ? Math.max(1, Math.round(Number(p.speed) * f.duration * 0.1)) : 0;
    const steps = 4;

    // Back to front, bottom to top.
    for (let sum = 0; sum <= 2 * (n - 1); sum++) {
      for (let i = Math.max(0, sum - n + 1); i <= Math.min(n - 1, sum); i++) {
        const j = sum - i;
        const key = `${i},${j}`;
        let h = H[i][j];
        const lift = liftAt.get(key);
        if (lift !== undefined) h += 1.6 * smooth(0.15, 0.85, 0.5 - 0.5 * Math.cos(f.turn(cycles, lift * Math.PI * 2)));
        const stair = stairOn.get(key);
        for (let z = 0; z < Math.ceil(h); z++) {
          const top = Math.min(h, z + 1);
          const t = shade[Math.min(colors.length - 1, Math.floor((z / levels) * colors.length))];
          box(s, v, i, j, z, 1, 1, top - z, t, edge, edgeW);
        }
        if (stair) {
          const t = shade[Math.min(colors.length - 1, Math.floor((h / levels) * colors.length))];
          for (let k = 0; k < steps; k++) {
            const rise = (steps - k) / steps;
            if (stair === 'x') box(s, v, i + k / steps, j, h, 1 / steps, 1, rise, t, edge, edgeW);
            else box(s, v, i, j + k / steps, h, 1, 1 / steps, rise, t, edge, edgeW);
          }
        }
        if (lift !== undefined) {
          // A small dark shaft mark under the lift's top, so it reads as a moving platform.
          const pts = [P(v, i + 0.3, j + 0.3, h + 0.002), P(v, i + 0.7, j + 0.3, h + 0.002), P(v, i + 0.7, j + 0.7, h + 0.002), P(v, i + 0.3, j + 0.7, h + 0.002)].flat();
          s.poly(pts, { fill: shade[shade.length - 1].right, opacity: 0.35 }, true);
        }
      }
    }
  },
});

/* ---------------------------------------------------------- Penrose stairs */

const penrose = defineVector({
  id: 'geometry.penroseStairs',
  name: 'Penrose stairs',
  palette: { mode: 'discrete', min: 2, max: 5, default: ['#d9cbb4', '#8c6d5a', '#2b2d42', '#ef8354'], moods: ['warm', 'soft', 'cool', 'vivid', 'mono'] },
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#efe8dc' },
    long: { type: 'int', label: 'Long flights', group: 'shape', hint: 'Steps in each of the two long flights.', default: 5, min: 4, max: 9, rand: [5, 7], animatable: false },
    short: { type: 'int', label: 'Short flights', group: 'shape', hint: 'Steps in each of the two short flights.', default: 2, min: 1, max: 3, rand: [2, 3], animatable: false },
    wall: { type: 'float', label: 'Wall depth', group: 'shape', default: 2.2, min: 0.6, max: 4, rand: [1.6, 3] },
    walkers: { type: 'int', label: 'Walkers', group: 'motion', default: 4, min: 0, max: 8, rand: [2, 6], animatable: false },
    light: { type: 'float', label: 'Light side', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    outline: { type: 'float', label: 'Outline', group: 'shape', default: 1.6, min: 0, max: 4, rand: [1, 2.5] },
    speed: { type: 'float', label: 'Walking speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
  },
  draw(s, f) {
    const p = f.params;
    s.background(String(p.background));
    let a = Math.max(4, Math.min(9, Math.round(Number(p.long))));
    const b = Math.max(1, Math.min(3, Math.round(Number(p.short))));
    if (a <= b + 1) a = b + 2;
    // Each step rises r. Two long flights run toward the viewer and two short ones away; the
    // climb of the whole loop equals a move straight along the line of sight, which the
    // isometric view cannot see, so the loop closes on paper though it never closes in space.
    const r = (a - b) / (2 * (a + b));
    const dirs: [number, number][] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    const counts = [a, a, b, b];
    const path: { x: number; y: number; z: number }[] = [];
    let x = 0;
    let y = 0;
    let z = 0;
    for (let f2 = 0; f2 < 4; f2++) {
      for (let k = 0; k < counts[f2]; k++) {
        path.push({ x, y, z });
        x += dirs[f2][0];
        y += dirs[f2][1];
        z += r;
      }
    }
    const N = path.length;
    const colors = f.colors.length ? f.colors : ['#cccccc', '#888888'];
    const stone = tones(colors[0], Number(p.light));
    const wallT = tones(colors[1 % colors.length], Number(p.light));
    const figure = colors[2 % colors.length];
    const accent = colors[3 % colors.length];
    const wall = Number(p.wall);

    // Fit: the loop's screen extent.
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const q of path) {
      const sx = q.x - q.y;
      const sy = (q.x + q.y) * 0.5 - q.z;
      minX = Math.min(minX, sx - 1);
      maxX = Math.max(maxX, sx + 1);
      minY = Math.min(minY, sy - 0.2);
      maxY = Math.max(maxY, sy + 1 + wall);
    }
    const c = Math.min(s.width / (maxX - minX + 1.2), s.height / (maxY - minY + 1.2)) * 0.92;
    const v: Iso = { ox: s.width / 2 - ((minX + maxX) / 2) * c, oy: s.height / 2 - ((minY + maxY) / 2) * c, c };

    // Walkers: evenly spaced, each hopping one step at a time all the way round.
    const count = Math.max(0, Math.min(8, Math.round(Number(p.walkers))));
    const laps = Number(p.speed) > 0 ? Math.max(1, Math.round(Number(p.speed) * f.duration * 0.04)) : 0;
    const walkers: { step: number; t: number }[] = [];
    for (let w = 0; w < count; w++) {
      const pos = (((f.phase * laps + w / count) % 1) + 1) % 1 * N;
      walkers.push({ step: Math.floor(pos), t: pos - Math.floor(pos) });
    }

    // Draw the steps far to near. A walker goes in after the nearer of the two steps it is between.
    const depth = (i: number) => path[i].x + path[i].y;
    const order = path.map((q, i) => ({ q, i })).sort((m, n2) => depth(m.i) - depth(n2.i) || m.i - n2.i);
    const line = oklchToHex({ ...hexToOklch(wallT.right), l: Math.max(0.08, hexToOklch(wallT.right).l - 0.12) });
    const lw = Number(p.outline) * s.unit;
    for (const { q, i } of order) {
      box(s, v, q.x, q.y, q.z - wall, 1, 1, wall, wallT, lw > 0 ? line : null, lw);
      // The tread: a thin slab in the lighter stone.
      box(s, v, q.x, q.y, q.z - 0.12, 1, 1, 0.12, stone, lw > 0 ? line : null, lw);
      for (const wk of walkers) {
        const next = wk.step + 1;
        const host = next < N && depth(next) > depth(wk.step) ? next : wk.step;
        if (host !== i) continue;
        const from = path[wk.step];
        // The next step in space; past the last step that is one more step down the last flight,
        // which the view shows exactly where the first step is.
        const nx = next < N ? path[next].x : from.x + dirs[3][0];
        const ny = next < N ? path[next].y : from.y + dirs[3][1];
        const e = smooth(0.2, 0.8, wk.t);
        const hop = Math.sin(Math.PI * e) * 0.35;
        const fx = from.x + 0.5 + (nx - from.x) * e;
        const fy = from.y + 0.5 + (ny - from.y) * e;
        const fz = from.z + r * e + hop;
        const [cx, cy] = P(v, fx, fy, fz);
        const body = c * 0.2;
        s.path(`M${cx - body} ${cy}Q${cx - body} ${cy - c * 0.62} ${cx} ${cy - c * 0.62}Q${cx + body} ${cy - c * 0.62} ${cx + body} ${cy}Z`, { fill: figure });
        s.circle(cx, cy - c * 0.78, c * 0.13, { fill: figure });
        s.circle(cx, cy - c * 0.3, c * 0.05, { fill: accent });
      }
    }
  },
});

export const generators = [isometric, penrose];
