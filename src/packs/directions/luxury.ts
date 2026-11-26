import { defineVector } from '@/engine/vector';
import { cleanText, cycles, fitSize, fract, ground, polyPath, rectPath } from './shared';

/**
 * Minimalist luxury: the frame and wordmark of a fashion or perfume campaign, to lay over a dark
 * picture. A fine double rule inset from the edges with small diamonds at the corners, a widely
 * tracked serif wordmark, a short gold rule and quiet small capitals. A glint travels round the frame.
 */
export const generators = [
  defineVector({
    id: 'directions.luxury',
    name: 'Luxury frame and wordmark',
    palette: { mode: 'discrete', min: 1, max: 2, default: ['#c9a45c', '#efe6d2'], moods: ['warm', 'soft', 'mono'] },
    params: {
      text: { type: 'text', label: 'Wordmark', group: 'shape', default: 'MAISON ÉLAN', maxLength: 24, rand: ['MAISON ÉLAN', 'AURÈLE', 'NOIR & OR', 'VESPER', 'L’ATELIER', 'OBSIDIAN'] },
      sub: { type: 'text', label: 'Line beneath', group: 'shape', default: 'Collection Nº 07', maxLength: 32, rand: ['Collection Nº 07', 'Eau de Parfum', 'Haute Joaillerie', 'Automne — Hiver', 'Édition Limitée'] },
      place: {
        type: 'select',
        label: 'Wordmark',
        group: 'shape',
        default: 'top',
        options: [
          { value: 'top', label: 'Top' },
          { value: 'bottom', label: 'Bottom' },
        ],
        rand: ['top', 'bottom'],
      },
      inset: { type: 'float', label: 'Frame inset', group: 'shape', default: 0.045, min: 0.015, max: 0.1, rand: [0.035, 0.06] },
      glint: { type: 'float', label: 'Glint', group: 'light', default: 0.8, min: 0, max: 1, rand: [0.5, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Off leaves the frame over whatever is beneath.', default: false },
      background: { type: 'color', label: 'Background colour', group: 'color', default: '#121110', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      if (p.ground) ground(s, String(p.background));
      const gold = f.colors[0] ?? '#c9a45c';
      const ivory = f.colors[1] ?? '#efe6d2';
      const ins = Number(p.inset) * m;
      const hair = Math.max(0.6, 0.9 * u);

      // Double rule, with diamonds where the corners would meet.
      const gap = 0.008 * m;
      s.path(rectPath(ins, ins, W - 2 * ins, H - 2 * ins), { stroke: gold, width: hair * 1.4, fill: null });
      s.path(rectPath(ins + gap, ins + gap, W - 2 * (ins + gap), H - 2 * (ins + gap)), { stroke: gold, width: hair * 0.8, fill: null, opacity: 0.7 });
      const dm = 0.008 * m;
      for (const [x, y] of [
        [ins, ins],
        [W - ins, ins],
        [W - ins, H - ins],
        [ins, H - ins],
      ]) {
        s.path(polyPath([x, y - dm, x + dm, y, x, y + dm, x - dm, y]), { fill: gold });
      }

      // A glint travelling round the outer rule.
      const k = cycles(0.1 * Number(p.speed), f.duration);
      if (k && Number(p.glint) > 0) {
        const per = 2 * (W - 2 * ins) + 2 * (H - 2 * ins);
        const at = fract(f.phase * k) * per;
        const len = 0.12 * m;
        const pos = (d: number): [number, number] => {
          let t = ((d % per) + per) % per;
          const a = W - 2 * ins;
          const b = H - 2 * ins;
          if (t < a) return [ins + t, ins];
          t -= a;
          if (t < b) return [W - ins, ins + t];
          t -= b;
          if (t < a) return [W - ins - t, H - ins];
          t -= a;
          return [ins, H - ins - t];
        };
        for (let i = 0; i < 6; i++) {
          const [xa, ya] = pos(at - (len * i) / 6);
          const [xb, yb] = pos(at - (len * (i + 1)) / 6);
          s.path(`M${xa} ${ya}L${xb} ${yb}`, { stroke: ivory, width: hair * 2.2, opacity: Number(p.glint) * (1 - i / 6), cap: 'round' });
        }
      }

      // Wordmark: serif capitals with very wide tracking, a short rule and small capitals.
      const word = cleanText(p.text, 'MAISON ÉLAN').toUpperCase();
      const track = 0.32;
      const ws = { font: 'serif' as const, weight: 400 };
      const size = fitSize(s, word, ws, W * 0.56, 0.072 * H, track);
      const top = p.place === 'bottom';
      const wy = top ? H - ins - 0.12 * H : ins + 0.1 * H + size * 0.7;
      s.text(word, W / 2 + (size * track) / 2, wy, { ...ws, size, letterSpacing: size * track, fill: ivory, align: 'center' });
      const ry = wy + size * 0.55;
      s.path(rectPath(W / 2 - 0.035 * m, ry, 0.07 * m, hair * 1.2), { fill: gold });
      const small = Math.max(4.5 * u, 0.017 * m);
      const sub = cleanText(p.sub, 'Collection Nº 07').toUpperCase();
      s.text(sub, W / 2 + small * 0.2, ry + small * 2.2, { size: small, font: 'sans', weight: 400, letterSpacing: small * 0.4, fill: gold, align: 'center' });
      const foot = top ? ins + 0.06 * H : H - ins - 0.05 * H;
      s.text('PARIS  ·  MILANO  ·  TOKYO', W / 2 + small * 0.2, foot, { size: small * 0.8, font: 'sans', weight: 400, letterSpacing: small * 0.45, fill: ivory, opacity: 0.6, align: 'center' });
    },
  }),
];
