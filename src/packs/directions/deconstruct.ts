import { defineVector } from '@/engine/vector';
import { COPY_EN, Local, at, cleanText, fitSize, fract, ground, hash, lightness, rectPath, setColumn } from './shared';

/**
 * Deconstructivism, in the manner of nineties grunge typography: the grid is there but tilted and
 * broken. A huge word is cut into strips that slip sideways in jolts, some bands inverted; a second
 * word runs up the side in outline; slabs of colour overlap at odd angles; columns of text are set
 * askew and run off the page; crop marks, rules and numbers float free.
 */
export const generators = [
  defineVector({
    id: 'directions.deconstruct',
    name: 'Deconstructed layout',
    palette: { mode: 'discrete', min: 2, max: 5, default: ['#111111', '#e94f37', '#3f88c5', '#f2c14e'], moods: ['vivid', 'warm', 'cool', 'dark'] },
    params: {
      text: { type: 'text', label: 'Main word', group: 'shape', default: 'NOISE', maxLength: 14, rand: ['NOISE', 'RAYGUN', 'ERASE', 'FRAGMENT', 'STATIC', 'UNREAD', 'CHAOS'] },
      side: { type: 'text', label: 'Side word', group: 'shape', default: 'end of print', maxLength: 20, rand: ['end of print', 'out of order', 'no grid', 'misread', 'beyond words'] },
      strips: { type: 'int', label: 'Strips', group: 'shape', default: 7, min: 3, max: 14, rand: [5, 9], animatable: false },
      slip: { type: 'float', label: 'Slip', group: 'distort', hint: 'How far the strips jump sideways.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.75] },
      skew: { type: 'float', label: 'Tilt', group: 'shape', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      slabs: { type: 'int', label: 'Colour slabs', group: 'shape', default: 3, min: 0, max: 6, rand: [2, 4], animatable: false },
      rate: { type: 'float', label: 'Jolts per second', group: 'motion', default: 1.2, min: 0, max: 6, rand: [0.8, 2] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#eceae3', when: (p) => p.ground === true },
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
      const sorted = [...f.colors].sort((a, b) => lightness(a) - lightness(b));
      const ink = lightness(sorted[0] ?? '#111') < 0.3 ? sorted[0] : '#111111';
      const hues = f.colors.filter((c) => c !== ink);
      if (!hues.length) hues.push('#e94f37');
      const tilt = Number(p.skew) * 0.09;
      // A jolt clock that comes round exactly at the loop point.
      const ticks = Math.max(0, Math.round(Number(p.rate) * f.duration));
      const tick = ticks ? Math.floor(fract(f.phase) * ticks) : 0;

      // A ghost grid, kept square to the page (long hairlines at a slant anti-alias unevenly
      // between tiles of a large export) and off the centre lines, where tiles are split.
      const gs = 0.09 * m;
      const gw = Math.max(1, 0.9 * u);
      let gd = '';
      for (let x = W / 2 + gs * 0.37 - gs * 14; x < W; x += gs) if (x > -gw) gd += rectPath(x, 0, gw, H);
      for (let y = H / 2 + gs * 0.29 - gs * 9; y < H; y += gs) if (y > -gw) gd += rectPath(0, y, W, gw);
      s.path(gd, { fill: ink, opacity: 0.07 });

      // Slabs of colour at odd angles.
      for (let i = 0; i < Number(p.slabs); i++) {
        const loc = new Local(s, rng.range(0.1, 0.9) * W, rng.range(0.15, 0.85) * H, (rng.next() - 0.5) * tilt * 4);
        const w = rng.range(0.18, 0.42) * W;
        const h = rng.range(0.08, 0.3) * H;
        loc.rect(-w / 2, -h / 2, w, h, { fill: at(hues, i), opacity: 0.88 });
      }

      // Columns of text set askew, running off the page.
      const small = Math.max(4.2 * u, 0.0145 * m);
      const body = { size: small, font: 'mono' as const, weight: 400, fill: ink };
      s.group({ translate: [W * 0.62, H * 0.08], rotate: tilt * 1.4 }, () => setColumn(s, COPY_EN, 0, 0, W * 0.3, small * 1.3, body, 9, 5));
      s.group({ translate: [W * 0.05, H * 0.66], rotate: -tilt * 0.8 }, () => setColumn(s, COPY_EN, 0, 0, W * 0.22, small * 1.25, { ...body, font: 'sans', weight: 600 }, 7, 31));

      // The main word, cut into strips that jump sideways; some bands inverted.
      const word = cleanText(p.text, 'NOISE').toUpperCase();
      const ws = { font: 'sans' as const, weight: 900 };
      const size = fitSize(s, word, ws, W * 0.92, 0.42 * H, -0.05);
      const bx = W * 0.04;
      const by = H * 0.53 + size * 0.36;
      const top = by - size * 0.76;
      const n = Number(p.strips);
      const sh = (size * 0.82) / n;
      const slip = Number(p.slip) * 0.06 * W;
      for (let i = 0; i < n; i++) {
        const y0 = top + i * sh;
        const jump = (hash(i, tick, Math.abs(f.seed) % 997) - 0.5) * 2 * slip * (hash(i, 99, tick) < 0.55 ? 1 : 0.15);
        const invert = hash(i, 7, Math.abs(f.seed) % 991) < 0.22;
        s.group({ clip: [0, y0, W, sh + 0.5] }, () => {
          if (invert) s.path(rectPath(0, y0, W, sh + 0.5), { fill: ink });
          s.text(word, bx + jump, by, { ...ws, size, letterSpacing: -0.05 * size, fill: invert ? paper : ink });
        });
      }
      // A ghost of the word, offset in colour.
      s.text(word, bx + 0.012 * W, by + 0.02 * H, { ...ws, size, letterSpacing: -0.05 * size, fill: null, stroke: at(hues, 1), width: 1.4 * u, opacity: 0.9 });

      // The side word, running up the right edge in outline.
      const side = cleanText(p.side, 'end of print');
      const ss = fitSize(s, side, { font: 'sans', weight: 800 }, H * 0.92, 0.16 * W, -0.02);
      s.group({ translate: [W - 0.02 * W, H * 0.96], rotate: -Math.PI / 2 }, () =>
        s.text(side, 0, 0, { size: ss, font: 'sans', weight: 800, letterSpacing: -0.02 * ss, fill: null, stroke: ink, width: 1.2 * u }),
      );

      // Rules, crop marks and loose numbers.
      const rule = new Local(s, W * 0.08, H * 0.22, -tilt * 2.2);
      rule.rect(0, 0, W * 0.55, 0.012 * m, { fill: ink });
      rule.rect(W * 0.3, 0.025 * m, W * 0.4, 0.005 * m, { fill: at(hues, 0) });
      const cm = 0.03 * m;
      const off = 0.025 * m;
      let d = '';
      for (const [x, y, sx, sy] of [
        [off, off, 1, 1],
        [W - off, off, -1, 1],
        [off, H - off, 1, -1],
        [W - off, H - off, -1, -1],
      ]) d += `M${x} ${y + sy * cm}L${x} ${y}L${x + sx * cm} ${y}`;
      s.path(d, { stroke: ink, width: 1 * u, fill: null });
      s.text(`0${(tick % 9) + 1}/09`, W * 0.07, H * 0.12, { size: small * 2.2, font: 'mono', weight: 700, fill: ink });
      s.text('×', W * 0.46, H * 0.16, { size: small * 3.5, font: 'sans', weight: 300, fill: at(hues, 2) });
      s.text('→ p. 112', W * 0.74, H * 0.93, { size: small * 1.4, font: 'sans', weight: 700, fill: ink });
    },
  }),
];
