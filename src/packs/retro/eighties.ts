import { defineVector } from '@/engine/vector';
import { Local, at, byChroma, cleanText, cycles, disc, fitSize, ground, lightness, mix, shade } from './shared';

/**
 * Eighties graphic design: a dark sheet swept by rainbow racing stripes, a chunky slanted headline
 * pushed out into solid 3D blocks, and the decade's geometric confetti (outlined triangles, dot
 * grids, zigzags and rings) bouncing to the beat.
 */
export const generators = [
  defineVector({
    id: 'retro.eighties',
    name: 'Eighties poster',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#ff3f8e', '#ffb000', '#ffe14d', '#00d1c1', '#3d5afe'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Headline', group: 'shape', default: 'RADICAL', maxLength: 14, rand: ['RADICAL', 'TURBO', 'ARCADE', 'LASER', 'MIAMI', 'POWER', 'FUTURE', 'TOTALLY'] },
      tagline: { type: 'text', label: 'Tagline', group: 'shape', default: 'SUMMER ★ 1986', maxLength: 28, rand: ['SUMMER ★ 1986', 'LIVE IN STEREO', 'HIGH SCORE', 'NIGHT EDITION', 'VOL. 2'] },
      stripes: { type: 'int', label: 'Stripes', group: 'shape', default: 5, min: 2, max: 8, rand: [4, 6] },
      depth: { type: 'float', label: '3D depth', group: 'shape', hint: 'How far the letters are pushed out.', default: 1, min: 0, max: 2, rand: [0.7, 1.4] },
      shapes: { type: 'float', label: 'Shapes', group: 'shape', default: 1, min: 0, max: 1, rand: [0.6, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      background: { type: 'color', label: 'Background colour', group: 'color', default: '#130d2e', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const bg = String(p.background);
      if (p.ground) ground(s, bg);
      const cols = byChroma(f.colors);
      const speed = Number(p.speed);
      const beat = cycles(0.4 * speed, f.duration);
      const slow = cycles(0.1 * speed, f.duration);

      // Racing stripes: a band of parallel colours sweeping diagonally across the sheet.
      const n = Number(p.stripes);
      const sw = 0.034 * m;
      const gapS = 0.012 * m;
      const ang = -0.38;
      const L = new Local(s, W / 2, H * 0.56, ang);
      const len = Math.hypot(W, H) * 1.2;
      const ordered = [...f.colors].sort((a, b) => lightness(b) - lightness(a));
      for (let i = 0; i < n; i++) {
        const y = (i - (n - 1) / 2) * (sw + gapS);
        L.rect(-len / 2, y - sw / 2, len, sw, { fill: at(ordered, i) });
        // Light dashes race along each stripe.
        const k = cycles(0.25 * speed, f.duration);
        const period = len / 5;
        const off = ((f.phase * k + i * 0.17) % 1) * period;
        for (let d = -1; d < 6; d++) {
          const x = -len / 2 + d * period + off;
          L.rect(x, y - sw * 0.12, period * 0.18, sw * 0.24, { fill: '#ffffff', opacity: 0.55 });
        }
      }

      // Geometric confetti.
      const amt = Number(p.shapes);
      if (amt > 0) {
        const bounce = (o: number) => Math.abs(Math.sin(f.turn(beat, o))) * 0.02 * m;
        // A grid of dots, top left, lighting up in a wave.
        const g = 0.03 * m;
        for (let y = 0; y < 6; y++)
          for (let x = 0; x < 6; x++) {
            const w = 0.5 + 0.5 * Math.sin(f.turn(slow, -(x + y) * 0.5));
            disc(s, W * 0.08 + x * g, H * 0.1 + y * g, g * (0.12 + 0.12 * w), { fill: at(cols, 2) });
          }
        // An outlined triangle that turns.
        const tri = new Local(s, W * 0.84, H * 0.2 - bounce(0.4), 0.3 + 0.35 * Math.sin(f.turn(slow)));
        const tr = 0.11 * m * amt + 0.02 * m;
        tri.poly([0, -tr, tr * 0.87, tr * 0.5, -tr * 0.87, tr * 0.5], { stroke: cols[0], width: 0.012 * m, join: 'miter' });
        // A zigzag and a ring.
        const zz: number[] = [];
        for (let i = 0; i <= 8; i++) zz.push(W * 0.1 + i * 0.03 * m, H * 0.86 + (i % 2 ? -1 : 1) * 0.022 * m - bounce(1.2));
        s.poly(zz, { stroke: at(cols, 1), width: 0.012 * m, join: 'miter' });
        disc(s, W * 0.88, H * 0.8 - bounce(2.1), 0.07 * m, { stroke: at(cols, 3), width: 0.016 * m });
        // Little plus signs.
        for (let i = 0; i < 5; i++) {
          const x = W * (0.25 + 0.14 * i) + Math.sin(i * 7.1) * 0.05 * W;
          const y = H * (i % 2 ? 0.12 : 0.88) + Math.cos(i * 3.3) * 0.03 * H;
          const t = 0.012 * m * (0.6 + 0.4 * Math.abs(Math.sin(f.turn(beat, i))));
          s.rect(x - t * 1.6, y - t * 0.35, t * 3.2, t * 0.7, { fill: at(cols, i) });
          s.rect(x - t * 0.35, y - t * 1.6, t * 0.7, t * 3.2, { fill: at(cols, i) });
        }
      }

      // The headline: slanted, pushed out in solid steps, with a bright face and a coloured outline.
      const word = cleanText(p.text, 'RADICAL').toUpperCase();
      const style = { font: 'sans' as const, weight: 900, italic: true };
      const size = fitSize(s, word, style, W * 0.82, H * 0.24, -0.02);
      const cx = W / 2;
      const cy = H * 0.5 + Math.sin(f.turn(slow)) * 0.012 * H;
      const depth = Number(p.depth) * 0.06 * size;
      const steps = Math.max(1, Math.round(10 * Number(p.depth)));
      const side = shade(cols[0], -0.45);
      const ts = { ...style, size, letterSpacing: -0.02 * size, align: 'center' as const, baseline: 'middle' as const };
      for (let i = steps; i >= 1; i--) {
        const t = i / steps;
        s.text(word, cx + depth * t, cy + depth * t, { ...ts, fill: mix(shade(side, -0.4), side, 1 - t) });
      }
      const face = lightness(bg) < 0.5 ? '#fff6dd' : '#141414';
      s.text(word, cx, cy, { ...ts, fill: face, stroke: cols[0], width: 0.035 * size });
      s.text(word, cx, cy, { ...ts, fill: face });
      // A highlight line across the face.
      s.group({ clip: [0, cy - size * 0.1, W, size * 0.05] }, () => s.text(word, cx, cy, { ...ts, fill: at(cols, 2) }));

      const tag = cleanText(p.tagline, 'SUMMER ★ 1986').toUpperCase();
      const tsz = Math.min(size * 0.2, fitSize(s, tag, { font: 'sans', weight: 700 }, W * 0.6, size * 0.2, 0.4));
      s.text(tag, cx, cy + size * 0.62 + depth, { size: tsz, font: 'sans', weight: 700, letterSpacing: 0.4 * tsz, align: 'center', baseline: 'middle', fill: at(cols, 3) });
    },
  }),
];
