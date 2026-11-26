import { defineVector } from '@/engine/vector';
import { Local, TAU, at, cleanText, cycles, fitSize, fract, ground, polyPath } from './shared';

/**
 * Italian Futurism: the dynamism of speed. Wedges of colour fan out from a vanishing point, flat
 * planes interpenetrate along a hard diagonal, a crescent motif repeats like a chronophotograph as
 * it rushes forward, force lines sweep through, and words-in-freedom tumble across at every angle.
 */
const NOISE_WORDS = ['zang', 'TUMB', 'tuuum', 'rrrrr', '+', 'SPAZIO', '=', 'ZZZ', 'luce', 'MOTORE', 'trrr', '!!'];

export const generators = [
  defineVector({
    id: 'directions.dynamism',
    name: 'Futurist dynamism',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#1b1b1b', '#c8332b', '#e9a23b', '#2f5d8a', '#8b8f94'], moods: ['warm', 'vivid', 'dark'] },
    params: {
      text: { type: 'text', label: 'Main word', group: 'shape', default: 'VELOCITÀ', maxLength: 16, rand: ['VELOCITÀ', 'DINAMISMO', 'MACCHINA', 'FUTURO', 'ENERGIA', 'RUMORE'] },
      origin: { type: 'point', label: 'Vanishing point', group: 'shape', default: [0.06, 0.72], rand: { x: [0.02, 0.22], y: [0.55, 0.85] } },
      rays: { type: 'int', label: 'Force wedges', group: 'shape', default: 12, min: 4, max: 24, rand: [9, 15], animatable: false },
      planes: { type: 'int', label: 'Planes', group: 'shape', default: 9, min: 0, max: 18, rand: [6, 12], animatable: false },
      echoes: { type: 'int', label: 'Echoes', group: 'shape', hint: 'How many times the moving motif repeats.', default: 7, min: 2, max: 12, rand: [5, 9], animatable: false },
      words: { type: 'int', label: 'Free words', group: 'shape', default: 8, min: 0, max: 14, rand: [5, 10], animatable: false },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#ece0c6', when: (p) => p.ground === true },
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
      const c = f.colors;
      const ink = [...c].sort((a, b) => lum(a) - lum(b))[0] ?? '#1b1b1b';
      const hues = c.filter((x) => x !== ink);
      const speed = Number(p.speed);
      const k = cycles(0.1 * speed, f.duration);
      const sway = (i: number) => Math.sin(f.turn(k, i * 1.7));
      const [ox, oy] = p.origin as [number, number];
      const V: [number, number] = [ox * W, oy * H];
      const L = 2.2 * Math.max(W, H);
      // The main direction: from the vanishing point towards the upper right.
      const dir = Math.atan2(-(oy * H - 0.12 * H), W * 0.95 - ox * W);

      // Wedges of force fanning out from the vanishing point; every other one is left as paper.
      const n = Number(p.rays);
      const spread = 1.25;
      for (let i = 0; i < n; i++) {
        if (i % 2 === 1) continue;
        const a0 = dir - spread / 2 + (spread * i) / n + 0.02 * sway(i);
        const a1 = dir - spread / 2 + (spread * (i + 1)) / n + 0.02 * sway(i + 1);
        s.path(polyPath([V[0], V[1], V[0] + Math.cos(a0) * L, V[1] + Math.sin(a0) * L, V[0] + Math.cos(a1) * L, V[1] + Math.sin(a1) * L]), {
          fill: at(hues, i / 2 + 1),
          opacity: 0.22 + 0.18 * rng.next(),
        });
      }

      // Interpenetrating planes along the diagonal.
      const diag = Math.hypot(W, H);
      for (let i = 0; i < Number(p.planes); i++) {
        const t = 0.15 + 0.8 * rng.next();
        const off = (rng.next() - 0.5) * 0.35 * m;
        const cx = V[0] + Math.cos(dir) * t * diag * 0.75 - Math.sin(dir) * off;
        const cy = V[1] + Math.sin(dir) * t * diag * 0.75 + Math.cos(dir) * off;
        const len = (0.12 + 0.22 * rng.next()) * m;
        const wid = (0.05 + 0.12 * rng.next()) * m;
        const skew = (rng.next() - 0.5) * wid * 1.6;
        const loc = new Local(s, cx + Math.cos(dir) * 0.01 * m * sway(i + 3), cy + Math.sin(dir) * 0.01 * m * sway(i + 3), dir + (rng.next() - 0.5) * 0.6);
        loc.poly([-len / 2, -wid / 2, len / 2 + skew, -wid / 2, len / 2, wid / 2, -len / 2 - skew, wid / 2], { fill: at(hues, i), opacity: 0.55 + 0.35 * rng.next() });
      }

      // Force lines: long fine curves sweeping along the diagonal.
      for (let i = 0; i < 9; i++) {
        const off = (rng.next() - 0.5) * 0.9 * m;
        const bend = (rng.next() - 0.5) * 0.25 * m;
        const x0 = V[0] - Math.sin(dir) * off - Math.cos(dir) * 0.1 * m;
        const y0 = V[1] + Math.cos(dir) * off - Math.sin(dir) * 0.1 * m;
        const x2 = x0 + Math.cos(dir) * diag;
        const y2 = y0 + Math.sin(dir) * diag;
        const x1 = (x0 + x2) / 2 - Math.sin(dir) * bend;
        const y1 = (y0 + y2) / 2 + Math.cos(dir) * bend;
        s.path(`M${x0} ${y0}Q${x1} ${y1} ${x2} ${y2}`, { stroke: ink, width: (0.8 + 2.2 * rng.next()) * u, fill: null, opacity: 0.75 });
      }

      // The moving motif — a crescent and its arcs — repeated like a chronophotograph.
      const echoes = Number(p.echoes);
      const stepLen = 0.11 * m;
      const shift = fract(f.phase * k) * stepLen;
      const R = 0.085 * m;
      const startT = 0.32 * diag;
      for (let e = -1; e < echoes; e++) {
        const d = startT + e * stepLen + shift;
        // Fades in at the tail and out at the head, so nothing pops as the copies advance.
        const q = e + 1 + shift / stepLen;
        const fade = Math.max(0, Math.min(1, q / echoes, echoes + 1 - q));
        if (fade <= 0) continue;
        const px = V[0] + Math.cos(dir) * d * 0.75;
        const py = V[1] + Math.sin(dir) * d * 0.75 - Math.sin((d / diag) * TAU) * 0.05 * m;
        const loc = new Local(s, px, py, dir - 0.35);
        const half: number[] = [];
        for (let a = 0; a <= 20; a++) half.push(Math.cos(Math.PI * (a / 20) - Math.PI / 2) * R, Math.sin(Math.PI * (a / 20) - Math.PI / 2) * R);
        loc.poly(half, { fill: at(hues, 0), opacity: 0.25 + 0.6 * fade });
        for (let r = 1; r <= 2; r++) {
          const arc: number[] = [];
          for (let a = 0; a <= 20; a++) arc.push(Math.cos(Math.PI * (a / 20) - Math.PI / 2) * R * (1 + 0.28 * r), Math.sin(Math.PI * (a / 20) - Math.PI / 2) * R * (1 + 0.28 * r));
          loc.poly(arc, { stroke: ink, width: 1.8 * u, fill: null, opacity: 0.2 + 0.7 * fade }, false);
        }
      }

      // Words in freedom, tumbling at every angle.
      const nw = Number(p.words);
      for (let i = 0; i < nw; i++) {
        const w = NOISE_WORDS[(i + Math.floor(rng.next() * NOISE_WORDS.length)) % NOISE_WORDS.length];
        const size = (0.035 + 0.06 * rng.next()) * m;
        const x = (0.08 + 0.84 * rng.next()) * W;
        const y = (0.1 + 0.8 * rng.next()) * H;
        const rot = (rng.next() - 0.5) * 1.3 + 0.03 * sway(i + 9);
        const serif = rng.next() < 0.3;
        s.group({ translate: [x, y], rotate: rot }, () =>
          s.text(w, 0, 0, { size, font: serif ? 'serif' : 'sans', weight: serif ? 700 : rng.next() < 0.5 ? 900 : 400, italic: rng.next() < 0.4, fill: rng.next() < 0.6 ? ink : at(hues, i), align: 'center', baseline: 'middle' }),
        );
      }

      // The main word, big and slanted along the line of force.
      const word = cleanText(p.text, 'VELOCITÀ');
      const ws = { font: 'sans' as const, weight: 900, italic: true };
      const size = fitSize(s, word, ws, 0.72 * Math.max(W, H) * (W > H ? 0.95 : 1.1), 0.2 * m * 1.4, -0.03);
      s.group({ translate: [W * 0.55, H * 0.6], rotate: dir * 0.55 }, () => {
        s.text(word, size * 0.04, size * 0.04, { ...ws, size, letterSpacing: -0.03 * size, fill: at(hues, 0), align: 'center', baseline: 'middle' });
        s.text(word, 0, 0, { ...ws, size, letterSpacing: -0.03 * size, fill: ink, align: 'center', baseline: 'middle' });
      });
    },
  }),
];

function lum(hex: string): number {
  const v = parseInt(hex.slice(1), 16);
  return 0.2126 * ((v >> 16) & 255) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255);
}
