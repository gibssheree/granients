import { defineVector } from '@/engine/vector';
import { Local, TAU, at, cleanText, cycles, disc, ground, lightness, mix } from './shared';

/**
 * Organic modernism, the warm mid-century kind: soft kidney and pebble forms in olive, mustard,
 * terracotta and teal, ringed with plywood-like contour lines, a boomerang or two and an atomic
 * starburst, and a hanging mobile of wire arms and leaf-shaped plates that sways in balance.
 */
export const generators = [
  defineVector({
    id: 'directions.midcentury',
    name: 'Organic modern',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#5f6f3a', '#d9a23b', '#c0532f', '#2f6f6a', '#4a3426'], moods: ['warm', 'soft', 'cool'] },
    params: {
      text: { type: 'text', label: 'Caption', group: 'shape', default: 'organic modern', maxLength: 28, rand: ['organic modern', 'living forms', 'mid century', 'form follows nature', 'casa'] },
      forms: { type: 'int', label: 'Soft forms', group: 'shape', default: 4, min: 2, max: 9, rand: [3, 5], animatable: false },
      grain: { type: 'int', label: 'Contour lines', group: 'texture', default: 4, min: 0, max: 8, rand: [3, 6], animatable: false },
      arches: { type: 'int', label: 'Rainbow bands', group: 'shape', hint: 'Nested half-arches rising from the foot of the picture.', default: 4, min: 0, max: 7, rand: [3, 5], animatable: false },
      mobile: { type: 'bool', label: 'Mobile', group: 'shape', default: true, rand: 0.75 },
      stars: { type: 'int', label: 'Starbursts', group: 'shape', default: 2, min: 0, max: 5, rand: [1, 3], animatable: false },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#efe5d0', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      if (p.ground) ground(s, paper);
      const rng = f.rng;
      const noise = f.noise;
      const c = f.colors;
      const ink = [...c].sort((a, b) => lightness(a) - lightness(b))[0] ?? '#4a3426';
      const hues = c.filter((x) => x !== ink);
      const k = cycles(0.1 * Number(p.speed), f.duration);

      // A soft pebble: an ellipse pushed about by smooth noise, breathing slowly.
      const pebble = (cx: number, cy: number, rx: number, ry: number, rot: number, seed: number, grow = 1) => {
        const pts: number[] = [];
        const n = 28;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          const r = 1 + 0.22 * noise.n2(Math.cos(a) * 1.3 + seed, Math.sin(a) * 1.3 + seed * 1.7) + 0.03 * Math.sin(f.turn(k, seed + a * 2));
          const x = Math.cos(a) * rx * r * grow;
          const y = Math.sin(a) * ry * r * grow;
          pts.push(cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot));
        }
        return pts;
      };

      // Nested rainbow arches rising from the foot, slightly off centre.
      const na = Number(p.arches);
      if (na > 0) {
        const ax = W * (0.3 + 0.4 * rng.next());
        const outer = 0.44 * m;
        const band = outer / (na + 1.2);
        for (let i = 0; i < na; i++) {
          const r = outer - i * band;
          s.path(`M${ax - r} ${H + 2}A${r} ${r} 0 0 1 ${ax + r} ${H + 2}Z`, { fill: at(hues, i + 1) });
        }
        s.path(`M${ax - band * 1.2} ${H + 2}A${band * 1.2} ${band * 1.2} 0 0 1 ${ax + band * 1.2} ${H + 2}Z`, { fill: paper });
      }

      // Large soft forms, each ringed by thin plywood contours.
      const forms = Number(p.forms);
      for (let i = 0; i < forms; i++) {
        const cx = rng.range(0.05, 0.95) * W;
        const cy = rng.range(0.08, 0.75) * H;
        const rx = rng.range(0.13, 0.3) * m;
        const ry = rx * rng.range(0.5, 0.85);
        const rot = rng.range(0, Math.PI);
        const seed = rng.range(0, 50);
        const col = at(hues, i);
        for (let g = Number(p.grain); g >= 1; g--) s.curve(pebble(cx, cy, rx, ry, rot, seed, 1 + g * 0.07), { stroke: mix(col, paper, 0.35), width: 1.1 * u, fill: null }, true);
        s.curve(pebble(cx, cy, rx, ry, rot, seed), { fill: col }, true);
        if (rng.next() < 0.45) s.curve(pebble(cx, cy, rx * 0.55, ry * 0.55, rot, seed + 3), { fill: mix(col, paper, 0.3) }, true);
      }

      // Boomerangs.
      for (let i = 0; i < 3; i++) {
        const loc = new Local(s, rng.range(0.1, 0.9) * W, rng.range(0.15, 0.85) * H, rng.range(0, TAU) + 0.15 * Math.sin(f.turn(k, i * 2)));
        const r = rng.range(0.04, 0.07) * m;
        loc.curve([-r * 1.6, r * 0.2, 0, -r * 0.7, r * 1.6, r * 0.2, r * 1.2, r * 0.45, 0, -r * 0.2, -r * 1.2, r * 0.45], { fill: at(hues, i + 2) }, true, 0.35);
      }

      // Atomic starbursts: fine spokes tipped with dots, turning slowly.
      for (let i = 0; i < Number(p.stars); i++) {
        const cx = rng.range(0.1, 0.9) * W;
        const cy = rng.range(0.12, 0.88) * H;
        const r = rng.range(0.035, 0.06) * m;
        const spokes = 8 + 2 * rng.int(0, 2);
        // Long and short spokes alternate, so the pattern repeats every two spokes: turn by whole repeats.
        const loc = new Local(s, cx, cy, (f.turn(k) * 2) / spokes + rng.range(0, 1));
        for (let j = 0; j < spokes; j++) {
          const a = (j / spokes) * TAU;
          const len = r * (j % 2 ? 0.6 : 1);
          loc.line(0, 0, Math.cos(a) * len, Math.sin(a) * len, { stroke: ink, width: 1.2 * u });
          loc.circle(Math.cos(a) * len, Math.sin(a) * len, 2.4 * u, { fill: ink });
        }
      }

      // A hanging mobile: wire arms balanced on each other, swaying.
      if (p.mobile) {
        const arm = (x: number, y: number, len: number, depth: number, id: number) => {
          s.path(`M${x} ${y - 0.07 * m}L${x} ${y}`, { stroke: ink, width: 1.4 * u, fill: null });
          const sway = 0.12 * Math.sin(f.turn(k, id * 1.9)) / (depth + 1);
          const loc = new Local(s, x, y, sway);
          const l = len * 0.42;
          const r = len * 0.58;
          loc.curve([-l, 0.02 * m, 0, 0, r, 0.025 * m], { stroke: ink, width: 1.8 * u, fill: null }, false);
          // A leaf plate on the short end.
          const lx = loc.X(-l, 0.02 * m);
          const ly = loc.Y(-l, 0.02 * m);
          const plate = new Local(s, lx, ly + 0.03 * m, sway * 2 + 0.3);
          const ps = (0.05 + 0.012 * depth) * m;
          plate.curve([0, -ps, ps * 0.75, 0, 0, ps * 1.1, -ps * 0.75, 0], { fill: at(hues, id + depth) }, true, 0.75);
          s.path(`M${lx} ${ly}L${lx} ${ly + 0.03 * m - ps}`, { stroke: ink, width: 1.4 * u, fill: null });
          const rx = loc.X(r, 0.025 * m);
          const ry = loc.Y(r, 0.025 * m);
          if (depth < 2) arm(rx, ry + 0.07 * m, len * 0.62, depth + 1, id + 1);
          else disc(s, rx, ry + 0.04 * m, 0.03 * m, { fill: at(hues, id + 3) });
        };
        const mx = W * (0.45 + 0.2 * rng.next());
        arm(mx, H * 0.16, 0.5 * m * Math.min(1.5, W / H), 0, 1);
        s.path(`M${mx} 0L${mx} ${H * 0.09}`, { stroke: ink, width: 1.4 * u, fill: null });
      }

      const small = Math.max(4.5 * u, 0.017 * m);
      s.text(cleanText(p.text, 'organic modern'), 0.05 * m, H - 0.05 * m, { size: small, font: 'sans', weight: 400, letterSpacing: small * 0.25, fill: ink });
    },
  }),
];
