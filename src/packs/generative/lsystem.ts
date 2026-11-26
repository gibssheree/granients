import { defineVector } from '@/engine/vector';
import { TAU, cycles, darkToLight, fmt, ground, memo, mix } from './shared';

/**
 * Space-filling and self-similar curves grown from L-system rewriting rules and drawn with a
 * turtle: the dragon, Hilbert, Gosper, Koch, Sierpiński arrowhead and Lévy curves. Colour flows
 * along the path; a slight bend added to every turn curls the curve into new shapes.
 */

interface System {
  label: string;
  axiom: string;
  rules: Record<string, string>;
  angle: number;
  /** Symbols that draw a step. */
  draw: string;
  depth: [number, number, number];
  start?: number;
  /** How much the bend may act: closed curves stay closed. */
  flex: number;
}

const SYSTEMS: Record<string, System> = {
  dragon: { label: 'Dragon', axiom: 'FX', rules: { X: 'X+YF+', Y: '-FX-Y' }, angle: 90, draw: 'F', depth: [6, 12, 14], flex: 1 },
  hilbert: { label: 'Hilbert', axiom: 'A', rules: { A: '+BF-AFA-FB+', B: '-AF+BFB+FA-' }, angle: 90, draw: 'F', depth: [3, 6, 7], flex: 0.6 },
  gosper: { label: 'Gosper', axiom: 'A', rules: { A: 'A-B--B+A++AA+B-', B: '+A-BB--B-A++A+B' }, angle: 60, draw: 'AB', depth: [2, 4, 5], flex: 0.5 },
  koch: { label: 'Koch snowflake', axiom: 'F--F--F', rules: { F: 'F+F--F+F' }, angle: 60, draw: 'F', depth: [2, 4, 6], flex: 0 },
  arrowhead: { label: 'Sierpiński arrowhead', axiom: 'A', rules: { A: 'B-A-B', B: 'A+B+A' }, angle: 60, draw: 'AB', depth: [3, 7, 8], flex: 0.6 },
  levy: { label: 'Lévy C', axiom: 'F', rules: { F: '+F--F+' }, angle: 45, draw: 'F', depth: [6, 11, 13], flex: 1 },
  terdragon: { label: 'Terdragon', axiom: 'F', rules: { F: 'F+F-F' }, angle: 120, draw: 'F', depth: [4, 7, 8], start: 90, flex: 0.8 },
};
// The order only decides which curve each seed picks.
const KEYS = ['hilbert', 'gosper', 'levy', 'dragon', 'koch', 'arrowhead', 'terdragon'];

const expand = memo<string>(16);
function rewrite(sys: string, depth: number): string {
  return expand(`${sys}:${depth}`, () => {
    const def = SYSTEMS[sys];
    let s = def.axiom;
    for (let i = 0; i < depth; i++) {
      let out = '';
      for (const ch of s) out += def.rules[ch] ?? ch;
      s = out;
      if (s.length > 400000) break;
    }
    return s;
  });
}

export const generators = [
  defineVector({
    id: 'generative.lsystem',
    name: 'L-system curve',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#ff4d6d', '#ffb703', '#8ac926', '#1982c4', '#6a4c93'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0f0e17' },
      curve: {
        type: 'select',
        label: 'Curve',
        group: 'shape',
        hint: '"By seed" lets the seed choose.',
        default: 'seed',
        options: [{ value: 'seed', label: 'By seed' }, ...KEYS.map((k) => ({ value: k, label: SYSTEMS[k].label }))],
        rand: ['seed'],
        animatable: false,
      },
      detail: { type: 'float', label: 'Depth', group: 'shape', hint: 'How many times the rules are applied.', default: 0.75, min: 0, max: 1, rand: [0.55, 0.9], animatable: false },
      bend: { type: 'float', label: 'Bend', group: 'distort', unit: '°', hint: 'Added to every turn. Even small values curl the curve into spirals.', default: 0, min: -12, max: 12, rand: [-0.8, 0.8] },
      wobble: { type: 'float', label: 'Breathing', group: 'motion', unit: '°', hint: 'How far the bend swings through the loop. Closed curves such as the snowflake do not bend.', default: 0, min: 0, max: 6, rand: [0, 0.4] },
      width: { type: 'float', label: 'Line width', group: 'shape', default: 2.2, min: 0.4, max: 8, rand: [1.4, 3.2] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.2, 0.7] },
      bands: { type: 'float', label: 'Colour repeats', group: 'color', default: 1, min: 0.5, max: 6, rand: [1, 3] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    draw(s, f) {
      const p = f.params;
      ground(s, String(p.background));
      const rng = f.rng;
      const key = p.curve === 'seed' || !SYSTEMS[String(p.curve)] ? rng.pick(KEYS) : String(p.curve);
      const sys = SYSTEMS[key];
      const t = Number(p.detail);
      const depth = Math.round(t < 0.75 ? sys.depth[0] + (sys.depth[1] - sys.depth[0]) * (t / 0.75) : sys.depth[1] + (sys.depth[2] - sys.depth[1]) * ((t - 0.75) / 0.25));
      const prog = rewrite(key, depth);
      const cyc = cycles(0.05 * Number(p.speed), f.duration);
      const bendDeg = sys.flex * (Number(p.bend) + Number(p.wobble) * Math.sin(TAU * cyc * f.phase));
      const turn = ((sys.angle + bendDeg) * Math.PI) / 180;
      const rot0 = ((sys.start ?? 0) * Math.PI) / 180 + rng.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]);

      // Walk the turtle once to find the shape.
      let steps = 0;
      for (const ch of prog) if (sys.draw.includes(ch)) steps++;
      const xs = new Float64Array(steps + 1);
      const ys = new Float64Array(steps + 1);
      let x = 0;
      let y = 0;
      let a = rot0;
      let n = 0;
      for (const ch of prog) {
        if (ch === '+') a += turn;
        else if (ch === '-') a -= turn;
        else if (sys.draw.includes(ch)) {
          x += Math.cos(a);
          y += Math.sin(a);
          n++;
          xs[n] = x;
          ys[n] = y;
        }
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i <= n; i++) {
        minX = Math.min(minX, xs[i]);
        maxX = Math.max(maxX, xs[i]);
        minY = Math.min(minY, ys[i]);
        maxY = Math.max(maxY, ys[i]);
      }
      const margin = 70 * s.unit;
      const scale = Math.min((s.width - 2 * margin) / Math.max(1e-6, maxX - minX), (s.height - 2 * margin) / Math.max(1e-6, maxY - minY));
      const ox = (s.width - (maxX + minX) * scale) / 2;
      const oy = (s.height - (maxY + minY) * scale) / 2;

      // Colour flows along the path in chunks.
      const chunks = Math.min(160, Math.max(24, Math.round(n / 40)));
      const per = Math.ceil(n / chunks);
      const tone = darkToLight(f.colors);
      const ramp = (v: number) => (f.colors.length > 1 ? f.ramp(v) : tone(v));
      const bands = Number(p.bands);
      // Line width follows the step length, so sparse and dense curves both read well.
      const w = Math.min(12 * s.unit, Math.max(0.7 * s.unit, scale * 0.12 * Number(p.width)));
      const glow = Number(p.glow);
      const paths: { d: string; c: string }[] = [];
      for (let c = 0; c * per < n; c++) {
        const i0 = c * per;
        const i1 = Math.min(n, i0 + per);
        let d = `M${fmt(ox + xs[i0] * scale)} ${fmt(oy + ys[i0] * scale)}`;
        for (let i = i0 + 1; i <= i1; i++) d += `L${fmt(ox + xs[i] * scale)} ${fmt(oy + ys[i] * scale)}`;
        const v = ((i0 / n) * bands - f.phase * cyc) % 1;
        const tri = 1 - Math.abs(2 * (v < 0 ? v + 1 : v) - 1);
        paths.push({ d, c: ramp(tri) });
      }
      if (glow > 0) for (const q of paths) s.path(q.d, { stroke: q.c, width: w * 3.2, opacity: 0.16 * glow, join: 'round', cap: 'round' });
      for (const q of paths) s.path(q.d, { stroke: q.c, width: w, join: 'round', cap: 'round' });
      // A bright pen travelling along the path.
      if (cyc > 0) {
        const head = (f.phase * cyc) % 1;
        const tail = 0.08;
        paths.forEach((q, c) => {
          let back = head - (c + 0.5) / paths.length;
          if (back < 0) back += 1;
          if (back > tail) return;
          const k = 1 - back / tail;
          s.path(q.d, { stroke: mix(q.c, '#ffffff', 0.25 + 0.6 * k), width: w * (1 + 0.8 * k), opacity: 0.35 + 0.65 * k, join: 'round', cap: 'round' });
        });
      }
    },
  }),
];
