import { defineVector } from '@/engine/vector';
import { COPY_EN, cleanText, fitSize, groundWithHoles, inkOn, lightness, rectPath, setColumn } from './shared';

/**
 * Editorial design: a magazine feature spread. The picture beneath shows through a full-bleed
 * window on one page; the other carries a kicker, a large serif headline, an italic standfirst,
 * a byline, two columns of text with a drop cap, a pull quote and the folio.
 */

const QUOTES = ['“The best rooms are the ones that let the light do the talking.”', '“Nothing here is loud, and yet you cannot look away.”', '“We wanted the quiet to be the point.”'];

export const generators = [
  defineVector({
    id: 'directions.editorial',
    name: 'Magazine spread',
    animated: false,
    palette: { mode: 'discrete', min: 2, max: 3, default: ['#1a1a1a', '#b5452b'], moods: ['warm', 'dark', 'vivid'] },
    params: {
      text: { type: 'text', label: 'Headline', group: 'shape', default: 'The Light Between Rooms', maxLength: 48, rand: ['The Light Between Rooms', 'A House That Listens', 'Slow Mornings', 'The Shape of Quiet', 'After the Rain'] },
      kicker: { type: 'text', label: 'Kicker', group: 'shape', default: 'Interiors', maxLength: 24, rand: ['Interiors', 'Feature', 'Architecture', 'Portfolio', 'Travel'] },
      magazine: { type: 'text', label: 'Magazine', group: 'shape', default: 'ATLAS', maxLength: 18 },
      layout: {
        type: 'select',
        label: 'Picture',
        group: 'shape',
        default: 'left',
        options: [
          { value: 'left', label: 'Left page' },
          { value: 'right', label: 'Right page' },
        ],
        rand: ['left', 'left', 'right'],
      },
      share: { type: 'float', label: 'Picture width', group: 'shape', default: 0.5, min: 0.35, max: 0.62, rand: [0.44, 0.56] },
      quote: { type: 'bool', label: 'Pull quote', group: 'shape', default: true, rand: 0.7 },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Off shows the picture beneath everywhere.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#f6f3ec', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      const lp = lightness(paper);
      const ink = f.colors.find((c) => Math.abs(lightness(c) - lp) > 0.45) ?? inkOn(paper);
      const accent = f.colors.find((c) => c !== ink) ?? '#b5452b';
      const left = p.layout !== 'right';
      const pw = Math.round(W * Number(p.share));
      const win: [number, number, number, number] = left ? [0, 0, pw, H] : [W - pw, 0, pw, H];
      if (p.ground) s.path(groundWithHoles(W, H, [win]), { fill: paper });

      // The text page.
      const mg = 0.065 * m;
      const x0 = left ? pw + mg : mg;
      const x1 = left ? W - mg : W - pw - mg;
      const tw = x1 - x0;
      const small = Math.max(4.5 * u, 0.0155 * m);
      const lead = small * 1.45;
      const serif = 'serif' as const;

      // Kicker and rule.
      const kicker = cleanText(p.kicker, 'Interiors').toUpperCase();
      let y = mg + small;
      s.text(kicker, x0, y, { size: small, font: 'sans', weight: 700, letterSpacing: small * 0.18, fill: accent });
      s.path(rectPath(x0 + s.measure(kicker, { size: small, font: 'sans', weight: 700, letterSpacing: small * 0.18 }) + small, y - small * 0.35, tw * 0.25, Math.max(0.6, 0.8 * u)), { fill: accent });

      // Headline in two lines, broken near the middle.
      const head = cleanText(p.text, 'The Light Between Rooms');
      const words = head.split(' ');
      let best = 1;
      let bestDiff = Infinity;
      for (let i = 1; i < words.length; i++) {
        const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
        if (d < bestDiff) {
          bestDiff = d;
          best = i;
        }
      }
      const hl = words.length > 1 ? [words.slice(0, best).join(' '), words.slice(best).join(' ')] : [head];
      const hstyle = { font: serif, weight: 400 };
      const hsize = Math.min(...hl.map((l) => fitSize(s, l, hstyle, tw, 0.11 * H, -0.02)));
      y += small * 1.2;
      hl.forEach((l, i) => s.text(l, x0 - hsize * 0.03, y + hsize * (0.82 + i * 0.98), { ...hstyle, italic: i === 1, size: hsize, letterSpacing: -0.02 * hsize, fill: ink }));
      y += hsize * (0.82 + (hl.length - 1) * 0.98) + hsize * 0.45;

      // Standfirst and byline.
      const stand = { size: small * 1.55, font: serif, italic: true, weight: 400, fill: ink };
      y = setColumn(s, 'An architect’s family home on the edge of the lake is a study in restraint: plaster, oak and a great deal of sky.', x0, y + small, tw * 0.9, small * 2.1, stand, 3, 0, { wrap: false });
      s.text('Words by Ana Ruiz  ·  Photographs by Theo Lind', x0, y + small * 0.2, { size: small * 0.85, font: 'sans', weight: 600, letterSpacing: small * 0.06, fill: ink, opacity: 0.75 });
      y += lead * 1.4;
      s.path(rectPath(x0, y - small * 0.6, tw, Math.max(0.5, 0.6 * u)), { fill: ink, opacity: 0.4 });

      // Two columns of text with a drop cap; a pull quote breaks the second.
      const foot = H - mg - small * 1.6;
      const gut = 0.03 * m;
      const colW = (tw - gut) / 2;
      const body = { size: small, font: serif, weight: 400, fill: ink };
      const lines = Math.max(2, Math.floor((foot - y - lead) / lead));
      const capSize = lead * 3.2;
      const capital = COPY_EN[0];
      const copy = COPY_EN.slice(1);
      s.text(capital, x0, y + lead * 2.15, { size: capSize, font: serif, weight: 400, fill: accent });
      const capW = s.measure(capital, { size: capSize, font: serif }) + small * 0.5;
      const yy = y + lead * 0.15;
      const run = { k: 0 };
      setColumn(s, copy, x0 + capW, yy, colW - capW, lead, body, Math.min(3, lines), 0, { state: run });
      setColumn(s, copy, x0, yy + lead * 3, colW, lead, body, Math.max(0, lines - 3), run.k, { state: run });
      const x2 = x0 + colW + gut;
      if (p.quote && lines > 6) {
        const qs = small * 1.7;
        const qText = QUOTES[Math.abs(f.seed) % QUOTES.length];
        s.path(rectPath(x2, yy - small * 0.7, colW, Math.max(1, 1.4 * u)), { fill: accent });
        const after = setColumn(s, qText, x2, yy + qs * 1.1, colW, qs * 1.25, { size: qs, font: serif, italic: true, weight: 400, fill: accent }, 4, 0, { wrap: false });
        const rest = Math.max(0, Math.floor((foot - after) / lead));
        setColumn(s, copy, x2, after + lead * 0.4, colW, lead, body, rest, run.k);
      } else {
        setColumn(s, copy, x2, yy, colW, lead, body, lines, run.k);
      }

      // Folio, and a caption on the picture.
      const mag = cleanText(p.magazine, 'ATLAS');
      s.text(`${mag}  —  Winter 2026`, x0, H - mg * 0.55, { size: small * 0.8, font: 'sans', weight: 600, letterSpacing: small * 0.12, fill: ink, opacity: 0.7 });
      s.text('48', x1, H - mg * 0.55, { size: small * 0.9, font: 'sans', weight: 700, fill: ink, align: 'right' });
      const capX = left ? mg * 0.6 : W - pw + mg * 0.6;
      s.text('The living room at nine in the morning.', capX, H - mg * 0.55, { size: small * 0.8, font: 'sans', weight: 500, fill: '#ffffff', opacity: 0.85 });
    },
  }),
];
