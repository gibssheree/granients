import { defineVector, type Surface } from '@/engine/vector';
import { Local, TAU, at, cleanText, cycles, disc, fitSize, ground, lerp, polyPath, wavePoints } from './shared';

/**
 * Nineties graphic design: a sheet split by a jagged edge into two loud colours, paint splats,
 * a fat squiggle, lightning bolts and confetti, and a tilted headline with a heavy black outline
 * and a hard drop shadow, like a school binder or a Saturday-morning title card.
 */

const INK = '#121212';

function splat(s: Surface, x: number, y: number, r: number, color: string, seed: number, pulse: number) {
  const pts: number[] = [];
  const n = 40;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const spike = Math.pow(Math.max(0, Math.sin(a * 5 + seed) * Math.sin(a * 3 + seed * 2.1)), 6) * 0.55;
    const k = 1 + 0.12 * Math.sin(a * 3 + seed) + 0.08 * Math.sin(a * 7 + seed * 1.7) + spike;
    pts.push(x + Math.cos(a) * r * k * pulse, y + Math.sin(a) * r * k * pulse);
  }
  s.curve(pts, { fill: color }, true, 0.6);
  for (let i = 0; i < 6; i++) {
    const a = seed * 3.1 + i * 1.13;
    const d = r * (1.45 + 0.35 * Math.sin(i * 4.7 + seed));
    disc(s, x + Math.cos(a) * d * pulse, y + Math.sin(a) * d * pulse, r * (0.09 + 0.06 * Math.sin(i * 2.3 + seed)), { fill: color });
  }
}

function bolt(s: Surface, x: number, y: number, h: number, a: number, color: string, u: number) {
  const L = new Local(s, x, y, a);
  const w = h * 0.32;
  const pts = [-w * 0.2, -h / 2, w * 0.55, -h / 2, w * 0.1, -h * 0.06, w * 0.5, -h * 0.06, -w * 0.35, h / 2, -w * 0.05, h * 0.06, -w * 0.45, h * 0.06];
  L.poly(pts.map((v) => v + h * 0.04), { fill: INK });
  L.poly(pts, { fill: color, stroke: INK, width: 3 * u, join: 'round' });
}

export const generators = [
  defineVector({
    id: 'retro.nineties',
    name: 'Nineties poster',
    palette: { mode: 'discrete', min: 4, max: 6, default: ['#15bfb3', '#6c2bd9', '#ff2fa0', '#ffd400'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      text: { type: 'text', label: 'Headline', group: 'shape', default: 'WHATEVER', maxLength: 14, rand: ['WHATEVER', 'AS IF', 'FRESH', 'DA BOMB', 'PHAT', 'ALL THAT', 'WICKED', 'DIGITAL'] },
      tagline: { type: 'text', label: 'Tagline', group: 'shape', default: 'TOTALLY 90S', maxLength: 24, rand: ['TOTALLY 90S', 'NOW ON VHS', 'NEW EPISODE', 'PLAY IT LOUD', 'EXTREME'] },
      tilt: { type: 'angle', label: 'Tilt', group: 'shape', default: -8, rand: [-12, -4] },
      splats: { type: 'int', label: 'Paint splats', group: 'shape', default: 3, min: 0, max: 6, rand: [2, 4], animatable: false },
      bolts: { type: 'int', label: 'Lightning bolts', group: 'shape', default: 2, min: 0, max: 5, rand: [1, 3], animatable: false },
      confetti: { type: 'int', label: 'Confetti', group: 'shape', default: 26, min: 0, max: 80, rand: [16, 36], animatable: false },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const c = f.colors;
      const rng = f.rng;
      const speed = Number(p.speed);
      const beat = cycles(0.5 * speed, f.duration);
      const slow = cycles(0.1 * speed, f.duration);

      // Two loud colours split by a jagged edge.
      if (p.ground) {
        ground(s, at(c, 1));
        const teeth = 9;
        const pts: number[] = [-4, -4, W + 4, -4];
        for (let i = teeth * 2; i >= 0; i--) {
          const t = i / (teeth * 2);
          const x = lerp(-4, W + 4, t);
          const y = lerp(H * 0.78, H * 0.22, t) + (i % 2 ? 1 : -1) * 0.035 * m;
          pts.push(x, y);
        }
        s.path(polyPath(pts), { fill: at(c, 0) });
        // A band of fine stripes along the edge.
        for (let k = 1; k <= 3; k++) {
          const line: number[] = [];
          for (let i = 0; i <= teeth * 2; i++) {
            const t = i / (teeth * 2);
            line.push(lerp(-4, W + 4, t), lerp(H * 0.78, H * 0.22, t) + (i % 2 ? 1 : -1) * 0.035 * m + k * 0.022 * m);
          }
          s.poly(line, { stroke: INK, width: 2.2 * u, join: 'miter', opacity: 0.85 });
        }
      }

      // Paint splats, pulsing to the beat.
      const nS = Number(p.splats);
      for (let i = 0; i < nS; i++) {
        const x = rng.range(0.05, 0.95) * W;
        const y = rng.range(0.08, 0.92) * H;
        const r = rng.range(0.07, 0.12) * m;
        const pulse = 1 + 0.05 * Math.sin(f.turn(beat, i * 1.7));
        splat(s, x, y, r, at(c, 2 + i), i * 3.7 + rng.next() * 10, pulse);
      }

      // The squiggle: a fat black wave with a colour stripe running through it.
      const sy = H * 0.2;
      const wave = wavePoints(W * 0.04, W * 0.6, sy, 0.045 * m, 3, f.turn(slow), 60);
      s.curve(wave.map((v, i) => (i % 2 ? v + 0.012 * m : v + 0.008 * m)), { stroke: INK, width: 0.045 * m, cap: 'round', join: 'round' });
      s.curve(wave, { stroke: at(c, 3), width: 0.03 * m, cap: 'round', join: 'round' });
      s.curve(wave, { stroke: INK, width: 0.007 * m, cap: 'round', join: 'round', dash: [0.02 * m, 0.03 * m] });

      for (let i = 0; i < Number(p.bolts); i++) {
        const x = rng.range(0.6, 0.95) * W;
        const y = rng.range(0.12, 0.88) * H;
        bolt(s, x, y, rng.range(0.14, 0.22) * m, rng.range(-0.5, 0.5) + 0.08 * Math.sin(f.turn(beat, i)), at(c, 3 + i), u);
      }

      // Confetti: outlined triangles, circles and dashes.
      for (let i = 0; i < Number(p.confetti); i++) {
        const x = rng.range(0, W);
        const y = rng.range(0, H);
        const r = rng.range(0.012, 0.022) * m;
        const L = new Local(s, x, y, rng.range(0, TAU) + 0.4 * Math.sin(f.turn(slow, i)));
        const kind = rng.int(0, 2);
        const col = at(c, rng.int(0, 9));
        if (kind === 0) L.poly([0, -r, r, r * 0.75, -r, r * 0.75], { fill: col, stroke: INK, width: 2 * u });
        else if (kind === 1) L.circle(0, 0, r * 0.7, { fill: col, stroke: INK, width: 2 * u });
        else L.rect(-r * 1.4, -r * 0.3, r * 2.8, r * 0.6, { fill: INK });
      }

      // The headline, tilted, with a heavy outline and a hard shadow.
      const word = cleanText(p.text, 'WHATEVER').toUpperCase();
      const style = { font: 'sans' as const, weight: 900 };
      const size = fitSize(s, word, style, W * 0.78, H * 0.24, -0.01);
      const tilt = (Number(p.tilt) * Math.PI) / 180 + 0.025 * Math.sin(f.turn(slow));
      const cy = H * 0.52;
      const face = '#ffffff';
      const sh = 0.07 * size;
      s.group({ translate: [W / 2, cy], rotate: tilt }, () => {
        const ts = { ...style, size, letterSpacing: -0.01 * size, align: 'center' as const, baseline: 'middle' as const };
        s.text(word, sh, sh, { ...ts, fill: INK, stroke: INK, width: 0.12 * size });
        s.text(word, 0, 0, { ...ts, fill: face, stroke: INK, width: 0.12 * size });
        s.text(word, 0, 0, { ...ts, fill: face });
        const tag = cleanText(p.tagline, 'TOTALLY 90S').toUpperCase();
        const tsz = size * 0.22;
        const tw = s.measure(tag, { size: tsz, font: 'sans', weight: 800, letterSpacing: 0.12 * tsz });
        s.rect(-tw / 2 - tsz * 0.6 + sh * 0.5, size * 0.62 + sh * 0.5, tw + tsz * 1.2, tsz * 1.6, { fill: INK });
        s.rect(-tw / 2 - tsz * 0.6, size * 0.62, tw + tsz * 1.2, tsz * 1.6, { fill: at(c, 2), stroke: INK, width: 3 * u });
        s.text(tag, 0, size * 0.62 + tsz * 0.8, { size: tsz, font: 'sans', weight: 800, letterSpacing: 0.12 * tsz, align: 'center', baseline: 'middle', fill: '#ffffff' });
      });
    },
  }),
];
