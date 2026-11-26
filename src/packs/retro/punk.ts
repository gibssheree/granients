import { defineVector, type Surface, type TextStyle } from '@/engine/vector';
import { Local, TAU, byChroma, cleanText, cycles, disc, ground, hash, lightness } from './shared';

/**
 * Punk graphics: a cut-and-paste zine cover. Your words as a ransom note (every letter cut from a
 * different scrap, font and colour), on torn photocopied paper with tape, marker scribbles,
 * stencilled stars and spray specks. The letters twitch in stop-motion, a few times a second.
 */

const INK = '#111111';
const FONTS: TextStyle['font'][] = ['sans', 'serif', 'mono', 'condensed', 'sans', 'serif'];

/** A rectangle with torn, ragged edges (in local coordinates centred on 0, 0). */
function torn(w: number, h: number, rough: number, seed: number): number[] {
  const pts: number[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, n: number, e: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / len;
    const ny = (x1 - x0) / len;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const j = (hash(seed, e * 100 + i) - 0.5) * rough;
      pts.push(x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j);
    }
  };
  const n = (len: number) => Math.max(4, Math.round(len / (rough * 1.6 + 1e-3)));
  edge(-w / 2, -h / 2, w / 2, -h / 2, n(w), 1);
  edge(w / 2, -h / 2, w / 2, h / 2, n(h), 2);
  edge(w / 2, h / 2, -w / 2, h / 2, n(w), 3);
  edge(-w / 2, h / 2, -w / 2, -h / 2, n(h), 4);
  return pts;
}

function tape(s: Surface, x: number, y: number, w: number, h: number, a: number, seed: number) {
  const L = new Local(s, x, y, a);
  const pts = torn(w, h, h * 0.12, seed);
  L.poly(pts, { fill: '#e9e2c8', opacity: 0.82 });
}

export const generators = [
  defineVector({
    id: 'retro.punk',
    name: 'Punk zine',
    palette: { mode: 'discrete', min: 2, max: 5, default: ['#ff2e88', '#ffe600', '#111111', '#f1efe6'], moods: ['vivid', 'warm'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'NO RULES', maxLength: 20, rand: ['NO RULES', 'DIY OR DIE', 'RIOT', 'LOUD', 'NOISE', 'BORED', 'ZINE', 'STATIC'] },
      chaos: { type: 'float', label: 'Chaos', group: 'shape', hint: 'How wildly the letters are tilted, sized and scattered.', default: 1, min: 0.2, max: 2, rand: [0.7, 1.4] },
      scraps: { type: 'int', label: 'Torn scraps', group: 'shape', default: 4, min: 0, max: 8, rand: [3, 6], animatable: false },
      scribbles: { type: 'bool', label: 'Scribbles', group: 'shape', default: true, rand: 0.8 },
      fps: { type: 'float', label: 'Twitch rate', group: 'motion', hint: 'How many times a second the letters jump.', default: 3, min: 0, max: 8, rand: [2, 5] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const rng = f.rng;
      const cols = f.colors;
      const bg = cols[0];
      const loud = byChroma(cols.filter((c) => c !== bg))[0] ?? '#ffe600';
      if (p.ground) ground(s, bg);
      const chaos = Number(p.chaos);
      const frames = cycles(Number(p.fps), f.duration);
      const step = frames > 0 ? Math.floor(f.phase * frames) % frames : 0;
      const sd = Math.floor(f.seed % 9973);

      // Torn photocopied scraps with a halftone patch, taped down.
      for (let i = 0; i < Number(p.scraps); i++) {
        const w = rng.range(0.28, 0.5) * m;
        const h = rng.range(0.16, 0.34) * m;
        const x = rng.range(0.05, 0.95) * W;
        const y = rng.range(0.08, 0.92) * H;
        const a = rng.range(-0.5, 0.5);
        const L = new Local(s, x, y, a);
        const dark = rng.next() < 0.35;
        L.poly(torn(w, h, 0.012 * m, sd + i * 7), { fill: dark ? INK : '#efede6' });
        // Halftone patch: rows of dots shrinking across the scrap.
        const g = 0.018 * m;
        const ink = dark ? '#efede6' : INK;
        for (let yy = -h / 2 + g; yy < h / 2 - g / 2; yy += g)
          for (let xx = -w / 2 + g; xx < w / 2 - g / 2; xx += g) {
            const t = (xx + w / 2) / w;
            const r = g * 0.48 * (1 - t) * (0.7 + 0.3 * Math.sin(yy * 0.05 + i));
            if (r > g * 0.06) L.circle(xx, yy, r, { fill: ink });
          }
        tape(s, x + Math.cos(a) * w * 0.45, y + Math.sin(a) * w * 0.45, 0.12 * m, 0.035 * m, a + 0.9, sd + i);
      }

      // Spray specks.
      for (let i = 0; i < 90; i++) {
        const cx = W * (0.7 + 0.2 * Math.sin(sd));
        const cy = H * 0.25;
        const a = rng.range(0, TAU);
        const r = Math.abs(rng.range(-1, 1) * rng.range(0, 1)) * 0.25 * m;
        disc(s, cx + Math.cos(a) * r, cy + Math.sin(a) * r, rng.range(0.6, 2.6) * u, { fill: INK });
      }

      // Marker scribbles and stencilled stars.
      if (p.scribbles) {
        const pts: number[] = [];
        const sx = rng.range(0.05, 0.4) * W;
        const sy = rng.range(0.7, 0.9) * H;
        for (let i = 0; i < 26; i++) pts.push(sx + i * 0.012 * m + rng.range(-0.004, 0.004) * m, sy + (i % 2 ? -1 : 1) * 0.04 * m + rng.range(-0.01, 0.01) * m);
        s.poly(pts, { stroke: INK, width: 0.008 * m, join: 'round', cap: 'round' });
        for (let i = 0; i < 3; i++) {
          const x = rng.range(0.1, 0.9) * W;
          const y = rng.range(0.1, 0.9) * H;
          const r = rng.range(0.03, 0.05) * m;
          const L = new Local(s, x, y, rng.range(0, 1));
          const star: number[] = [];
          for (let k = 0; k < 10; k++) star.push(Math.cos(-Math.PI / 2 + (k * Math.PI) / 5) * (k % 2 ? r * 0.42 : r), Math.sin(-Math.PI / 2 + (k * Math.PI) / 5) * (k % 2 ? r * 0.42 : r));
          L.poly(star, { fill: i === 0 ? loud : INK });
        }
        // A big marker X.
        const xx = rng.range(0.7, 0.92) * W;
        const xy = rng.range(0.65, 0.88) * H;
        const xr = 0.06 * m;
        s.line(xx - xr, xy - xr, xx + xr, xy + xr, { stroke: INK, width: 0.016 * m, cap: 'round' });
        s.line(xx + xr, xy - xr, xx - xr, xy + xr, { stroke: INK, width: 0.016 * m, cap: 'round' });
      }

      // The ransom note.
      const text = cleanText(p.text, 'NO RULES');
      const words = text.split(' ');
      const lines: string[] = [];
      let cur = '';
      for (const w of words) {
        if ((cur + ' ' + w).trim().length > 10 && cur) {
          lines.push(cur);
          cur = w;
        } else cur = (cur + ' ' + w).trim();
      }
      if (cur) lines.push(cur);
      const longest = Math.max(...lines.map((l) => l.length));
      const size = Math.min((W * 0.86) / (longest * 0.78), (H * 0.62) / (lines.length * 1.35));
      const scrapFills = ['#ffffff', INK, '#f1efe6', loud, '#ffffff', '#d8d4c8'];
      lines.forEach((line, li) => {
        const chars = [...line];
        const y0 = H / 2 + (li - (lines.length - 1) / 2) * size * 1.35;
        let x = W / 2 - (chars.length * size * 0.78) / 2;
        chars.forEach((ch, i) => {
          const id = li * 100 + i;
          const r = (k: number) => hash(id, k + sd * 13, 0);
          const j = (k: number) => hash(id, k + sd * 13, step + 1) - 0.5;
          const sz = size * (0.82 + 0.36 * r(1)) * (1 + 0.06 * j(2) * chaos);
          const adv = size * 0.78;
          if (ch === ' ') {
            x += adv * 0.6;
            return;
          }
          const font = FONTS[Math.floor(r(3) * FONTS.length)];
          const weight = [400, 700, 900][Math.floor(r(4) * 3)];
          const upper = r(5) < 0.7;
          const glyph = upper ? ch.toUpperCase() : ch.toLowerCase();
          const fill = scrapFills[Math.floor(r(6) * scrapFills.length)];
          const ink = lightness(fill) > 0.5 ? (r(7) < 0.25 ? '#d7001e' : INK) : '#ffffff';
          const a = (r(8) - 0.5) * 0.35 * chaos + j(9) * 0.12 * chaos;
          const cx = x + adv / 2 + j(10) * size * 0.06 * chaos;
          const cy = y0 + (r(11) - 0.5) * size * 0.16 * chaos + j(12) * size * 0.05 * chaos;
          const style: TextStyle = { size: sz, font, weight, italic: r(13) < 0.2, align: 'center', baseline: 'middle', fill: ink };
          const gw = Math.max(s.measure(glyph, style), sz * 0.45);
          const L = new Local(s, cx, cy, a);
          L.poly(torn(gw + sz * 0.3, sz * 1.15, sz * 0.035, id + sd), { fill: INK, opacity: 0.35 });
          const scrap = new Local(s, cx - sz * 0.03, cy - sz * 0.03, a);
          scrap.poly(torn(gw + sz * 0.3, sz * 1.15, sz * 0.035, id + sd), { fill });
          s.group({ translate: [cx - sz * 0.03, cy - sz * 0.03], rotate: a }, () => s.text(glyph, 0, sz * 0.04, style));
          x += adv;
        });
      });
    },
  }),
];
