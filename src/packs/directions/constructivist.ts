import { defineVector } from '@/engine/vector';
import { Local, circlePath, cleanText, cycles, disc, fitSize, ground, lightness, polyPath } from './shared';

/**
 * Russian Constructivism: a propaganda poster built on a hard diagonal. A red wedge drives into a
 * black circle, heavy bars cross at forty-five degrees, a megaphone beam carries the slogan in
 * condensed capitals, a dot-screened disc stands in for the photomontage, and blocks of small
 * Cyrillic type sit square to the diagonal. The wedge pushes and the beam slides in a slow rhythm.
 */
export const generators = [
  defineVector({
    id: 'directions.constructivist',
    name: 'Constructivist poster',
    palette: { mode: 'discrete', min: 2, max: 4, default: ['#d22a1e', '#161412', '#8a8378'], moods: ['vivid', 'warm', 'dark'] },
    params: {
      text: { type: 'text', label: 'Slogan', group: 'shape', default: 'ВПЕРЁД', maxLength: 14, rand: ['ВПЕРЁД', 'КИНО', 'ТРУД', 'РАДИО', 'ЛЕФ', 'КНИГИ', 'СТРОЙ'] },
      sub: { type: 'text', label: 'Small print', group: 'shape', default: 'Книги по всем отраслям знаний', maxLength: 40 },
      tilt: { type: 'angle', label: 'Diagonal', group: 'shape', default: -32, rand: [-40, -24] },
      mirror: { type: 'bool', label: 'Mirror', group: 'shape', default: false, rand: 0.4 },
      screen: { type: 'bool', label: 'Dot-screen disc', group: 'texture', default: true, rand: 0.8 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#e9dfc8', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      if (p.ground) ground(s, paper);
      const sorted = [...f.colors].sort((a, b) => lightness(a) - lightness(b));
      const black = sorted[0] ?? '#161412';
      const red = f.colors.find((c) => c !== black && lightness(c) < 0.75) ?? '#d22a1e';
      const grey = f.colors.find((c) => c !== black && c !== red) ?? '#8a8378';
      const mir = Boolean(p.mirror);
      const X = (x: number) => (mir ? W - x : x);
      const t = (Number(p.tilt) * Math.PI) / 180;
      // A direction mirrored left-right: angle θ becomes π − θ. Text keeps reading left to right.
      const dirA = (v: number) => (mir ? Math.PI - v : v);
      const textA = (v: number) => (mir ? -v : v);
      const k = cycles(0.1 * Number(p.speed), f.duration);
      const pulse = Math.sin(f.turn(k));
      const beat = Math.max(0, Math.sin(f.turn(k * 2)));

      // The black circle, upper right, with the red wedge driving into it.
      const R = 0.26 * m;
      const cx = X(W * 0.7);
      const cy = H * 0.36;
      disc(s, cx, cy, R, { fill: black });
      disc(s, cx, cy, R * 0.55, { fill: null, stroke: paper, width: 2 * u, opacity: 0.6 });
      const wedge = new Local(s, cx, cy, (mir ? Math.PI : 0) + 2.55 * (mir ? -1 : 1));
      const push = R * (0.15 + 0.1 * pulse);
      wedge.poly([-push, 0, R * 1.9, -R * 0.38, R * 1.9, R * 0.38], { fill: red });

      // Heavy bars crossing on the diagonal.
      const bar = new Local(s, X(W * 0.04), H * 0.78, dirA(t));
      const len = Math.hypot(W, H) * 1.1;
      bar.rect(-len * 0.1, -0.035 * m, len, 0.07 * m, { fill: black });
      bar.rect(len * 0.08, 0.06 * m, len * 0.55, 0.018 * m, { fill: red });
      const cross = new Local(s, X(W * 0.22), H * 0.1, dirA(t + Math.PI / 2));
      cross.rect(-0.02 * m, -0.012 * m, H * 0.75, 0.024 * m, { fill: red });

      // The dot-screened disc: a halftone sphere standing in for the photograph.
      if (p.screen) {
        const hx = X(W * 0.2);
        const hy = H * 0.36;
        const hr = 0.17 * m;
        const step = 0.016 * m;
        let d = '';
        for (let y = -hr; y <= hr; y += step) {
          for (let x = -hr; x <= hr; x += step) {
            const rr = Math.hypot(x, y) / hr;
            if (rr > 1) continue;
            // Lit from the upper left: dots grow towards the shadow side.
            const shade = Math.min(1, Math.max(0.08, 0.35 + 0.45 * ((x * (mir ? -1 : 1) + y) / hr) + 0.35 * rr * rr));
            const dr = step * 0.52 * Math.sqrt(shade);
            d += circlePath(hx + x, hy + y, dr);
          }
        }
        s.path(d, { fill: black });
        s.path(circlePath(hx, hy, hr * 1.06), { fill: null, stroke: red, width: 3 * u });
      }

      // Megaphone beam from the lower left, carrying the slogan.
      const word = cleanText(p.text, 'ВПЕРЁД').toUpperCase();
      const ba = dirA(t * 0.55);
      const beam = new Local(s, X(W * 0.02), H * 0.97, ba);
      const bl = Math.hypot(W, H) * 0.8;
      beam.poly([0, -0.02 * m, bl, -0.17 * m, bl, 0.17 * m, 0, 0.02 * m], { fill: red, opacity: 0.92 });
      const ws = { font: 'sans' as const, weight: 900 };
      const cond = 0.62;
      const size = fitSize(s, word, ws, (bl * 0.62) / cond, 0.26 * m, -0.02);
      const along = 0.6 + 0.02 * beat;
      s.group({ translate: [X(W * 0.02) + Math.cos(ba) * bl * along, H * 0.97 + Math.sin(ba) * bl * along], rotate: textA(t * 0.55) }, () =>
        s.group({ scale: [cond, 1] }, () => s.text(word, 0, 0, { ...ws, size, letterSpacing: -0.02 * size, fill: paper, align: 'center', baseline: 'middle' })),
      );

      // Small Cyrillic type set square to the diagonal, and a block of rules.
      const small = Math.max(5 * u, 0.02 * m);
      const sub = cleanText(p.sub, 'Книги по всем отраслям знаний');
      s.group({ translate: [X(W * 0.48), H * 0.62], rotate: textA(t) }, () => {
        s.text(sub.toUpperCase(), 0, 0, { size: small, font: 'sans', weight: 800, fill: black, align: mir ? 'right' : 'left' });
        s.text('ГОСИЗДАТ  ·  1924', 0, small * 1.5, { size: small * 0.8, font: 'sans', weight: 500, fill: black, align: mir ? 'right' : 'left' });
      });
      const rules = new Local(s, X(W * 0.62), H * 0.9, dirA(t));
      for (let i = 0; i < 4; i++) rules.rect(0, i * 0.018 * m, (0.12 + 0.05 * i) * m, 0.008 * m, { fill: i === 1 ? red : grey });
      void polyPath;
    },
  }),
];
