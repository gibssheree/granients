import { defineVector } from '@/engine/vector';
import { cleanText, cycles, fitSize, groundWithHoles, inkOn, lightness, rectPath } from './shared';

/**
 * Swiss Design, image-led: a sheet of paper on an eight-column grid with a large window cut into it,
 * so the picture beneath shows through like a photograph on a poster. The headline straddles the
 * edge of the picture, knocked out in paper colour where it crosses it; small type sits in columns,
 * with registration crosses, hairline grid rules and one red accent.
 */

type Rect4 = [number, number, number, number];

export const generators = [
  defineVector({
    id: 'directions.swiss',
    name: 'Swiss image poster',
    palette: { mode: 'discrete', min: 2, max: 3, default: ['#141414', '#e3241b'], moods: ['vivid', 'warm', 'dark'] },
    params: {
      text: { type: 'text', label: 'Headline', group: 'shape', default: 'Photographie', maxLength: 24, rand: ['Photographie', 'Der Film', 'Plakate', 'Sehen', 'Bild und Form', 'Neue Räume', 'Architektur'] },
      sub: { type: 'text', label: 'Small print', group: 'shape', default: 'Kunstgewerbemuseum Zürich', maxLength: 40, rand: ['Kunstgewerbemuseum Zürich', 'Kunsthalle Basel', 'Ausstellung im Helmhaus', 'Gewerbemuseum Bern'] },
      layout: {
        type: 'select',
        label: 'Layout',
        group: 'shape',
        default: 'right',
        options: [
          { value: 'right', label: 'Picture right' },
          { value: 'top', label: 'Picture above' },
          { value: 'left', label: 'Picture left' },
          { value: 'bleed', label: 'Full bleed' },
        ],
        rand: ['right', 'right', 'top', 'left', 'bleed'],
      },
      crosses: { type: 'bool', label: 'Registration marks', group: 'shape', default: true, rand: 0.7 },
      rules: { type: 'bool', label: 'Grid rules', group: 'shape', default: true, rand: 0.6 },
      accent: { type: 'bool', label: 'Red accent', group: 'color', default: true, rand: 0.85 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Off shows the picture beneath everywhere.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#f1efe9', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      const lp = lightness(paper);
      const ink = [...f.colors].sort((a, b) => Math.abs(lightness(b) - lp) - Math.abs(lightness(a) - lp))[0] ?? inkOn(paper);
      const red = f.colors.find((c) => c !== ink) ?? '#e3241b';
      const speed = Number(p.speed);

      // An 8 × 6 module grid inside the margins.
      const mg = 0.06 * m;
      const g = 0.014 * m;
      const cw = (W - 2 * mg - 7 * g) / 8;
      const rh = (H - 2 * mg - 5 * g) / 6;
      const colX = (i: number) => mg + i * (cw + g);
      const rowY = (j: number) => mg + j * (rh + g);
      const span = (c0: number, r0: number, c1: number, r1: number): Rect4 => [colX(c0), rowY(r0), colX(c1) - g - colX(c0), rowY(r1) - g - rowY(r0)];

      const layout = String(p.layout);
      let win: Rect4;
      if (layout === 'top') win = span(0, 0, 8, 4);
      else if (layout === 'left') win = span(0, 0, 5, 6);
      else if (layout === 'bleed') win = [0, 0, W, rowY(4) - g];
      else win = span(2, 0, 8, 4);
      const [wx, wy, ww, wh] = win;

      if (p.ground) s.path(groundWithHoles(W, H, [win]), { fill: paper });
      const outside = groundWithHoles(W, H, [win]);
      const inside = rectPath(wx, wy, ww, wh);

      // Hairline rules along the columns, on the paper only.
      if (p.rules) {
        s.group({ clip: outside }, () => {
          // On the left edge of each column (not the middle of the gutters, which would put one
          // exactly on the centre line of the page, where tiled exports split it).
          for (let i = 0; i <= 8; i++) {
            const x = i === 8 ? W - mg : colX(i);
            s.path(rectPath(x, mg, Math.max(0.6, 0.7 * u), H - 2 * mg), { fill: ink, opacity: 0.12 });
          }
        });
      }

      // The headline, crossing the edge of the picture.
      const word = cleanText(p.text, 'Photographie');
      const hs = { font: 'sans' as const, weight: 700 };
      let size: number;
      let hx: number;
      let base: number;
      if (layout === 'left') {
        size = fitSize(s, word, hs, W - 2 * mg - colX(3) + mg, 0.2 * H, -0.04);
        hx = colX(3);
        base = rowY(3) + size * 0.36;
      } else {
        size = fitSize(s, word, hs, W - 2 * mg, 0.21 * H, -0.04);
        hx = mg - size * 0.04;
        base = wy + wh + size * 0.5;
      }
      const ts = { ...hs, size, letterSpacing: -0.04 * size };
      s.group({ clip: outside }, () => s.text(word, hx, base, { ...ts, fill: ink }));
      s.group({ clip: inside }, () => s.text(word, hx, base, { ...ts, fill: paper }));

      // Registration crosses where grid lines meet over the picture.
      if (p.crosses) {
        const arm = 0.012 * m;
        const wdt = Math.max(0.6, 0.9 * u);
        let d = '';
        for (let i = 1; i < 8; i++) {
          for (let j = 1; j < 6; j++) {
            const x = colX(i) - g / 2;
            const y = rowY(j) - g / 2;
            if (x < wx + arm || x > wx + ww - arm || y < wy + arm || y > wy + wh - arm) continue;
            d += `M${x - arm} ${y}L${x + arm} ${y}M${x} ${y - arm}L${x} ${y + arm}`;
          }
        }
        if (d) s.path(d, { stroke: paper, width: wdt, opacity: 0.7 });
      }

      // Small type in columns on the paper.
      const small = Math.max(5 * u, 0.019 * m);
      const sub = cleanText(p.sub, 'Kunstgewerbemuseum Zürich');
      const info = [
        [sub, 'Ausstellung'],
        ['14. März —', '30. Mai'],
        ['Di — So', '10 — 18 Uhr'],
        ['Eintritt frei', 'Führungen Do'],
      ];
      const infoTop = H - mg - small * 2.4;
      let startCol = 0;
      let cols = [0, 3, 5, 6];
      if (layout === 'left') {
        startCol = 5;
        cols = [5, 5, 6, 7];
      }
      info.forEach((lines, i) => {
        const x = colX(cols[i]);
        const y = layout === 'left' ? rowY(4 + (i > 1 ? 1 : 0)) + small * (i % 2 === 1 ? 3 : 0) + small : infoTop;
        lines.forEach((t, k) => s.text(t, x, y + k * small * 1.3, { size: small, font: 'sans', weight: k === 0 ? 700 : 400, fill: ink }));
      });

      // Small print running up beside the picture, and a number.
      const sideX = layout === 'left' ? wx + ww + g * 0.9 + small : wx - g * 0.9;
      if (layout !== 'bleed') {
        s.group({ translate: [sideX, wy + wh], rotate: -Math.PI / 2 }, () => s.text(`${sub} — ${word}`, 0, 0, { size: small * 0.9, font: 'sans', weight: 500, fill: ink }));
      }
      const numSize = small * 3.4;
      const numX = layout === 'left' ? W - mg : layout === 'right' ? colX(0) : W - mg;
      const numY = layout === 'right' ? mg + numSize * 0.78 : layout === 'left' ? mg + numSize * 0.78 : rowY(5) + numSize * 0.2;
      s.text('03', numX, numY, { size: numSize, font: 'sans', weight: 700, fill: ink, align: layout === 'right' ? 'left' : 'right', letterSpacing: -0.03 * numSize });

      // The red accent: a module and a bar that breathes along the edge of the picture.
      if (p.accent) {
        const k = cycles(0.1 * speed, f.duration);
        const breathe = 0.5 + 0.5 * Math.sin(f.turn(k));
        if (layout === 'right') s.path(rectPath(colX(0), rowY(1), cw, cw), { fill: red });
        else if (layout === 'left') s.path(rectPath(colX(startCol), rowY(1), cw, cw), { fill: red });
        else s.path(rectPath(W - mg - cw * 0.5, infoTop - small * 0.9, cw * 0.5, cw * 0.5), { fill: red });
        const barH = Math.max(1.5, 3 * u);
        s.path(rectPath(wx, wy + wh - barH, ww * (0.25 + 0.5 * breathe), barH), { fill: red });
      }
      void startCol;
    },
  }),
];
