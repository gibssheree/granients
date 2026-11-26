import { defineVector } from '@/engine/vector';
import { COPY_DE, cleanText, cycles, fract, ground, inkOn, lightness, rectPath, setColumn } from './shared';

/**
 * International Typographic Style: a purely typographic page on a strict twelve-column grid. A
 * masthead and heavy rule, a large stacked headline set flush left, numbered columns of running
 * text on a visible baseline grid, and a single red square that steps from module to module.
 */
export const generators = [
  defineVector({
    id: 'directions.typeGrid',
    name: 'Typographic grid page',
    palette: { mode: 'discrete', min: 2, max: 3, default: ['#121212', '#e2231a'], moods: ['vivid', 'warm', 'dark'] },
    params: {
      text: {
        type: 'text',
        label: 'Headline',
        group: 'shape',
        default: 'Neue\nGrafik',
        maxLength: 40,
        multiline: true,
        rand: ['Neue\nGrafik', 'Form\nund\nFunktion', 'Typo\ngrafie', 'Raster\nsysteme', 'Ordnung\nund Mass', 'Schrift\nund Bild'],
      },
      sub: { type: 'text', label: 'Masthead', group: 'shape', default: 'Internationale Zeitschrift für Grafik', maxLength: 48 },
      contrast: { type: 'bool', label: 'Light second line', group: 'shape', hint: 'Set the headline lines in alternating weights.', default: true, rand: 0.5 },
      weight: { type: 'int', label: 'Headline weight', group: 'shape', default: 700, min: 400, max: 900, rand: [600, 800], animatable: false },
      columns: { type: 'int', label: 'Text columns', group: 'shape', default: 3, min: 2, max: 4, rand: [2, 4], animatable: false },
      baseline: { type: 'bool', label: 'Baseline grid', group: 'shape', default: true, rand: 0.6 },
      accent: { type: 'bool', label: 'Red square', group: 'color', default: true, rand: 0.85 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#f3f1ec', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const paper = String(p.paper);
      if (p.ground) ground(s, paper);
      const lp = lightness(paper);
      const sorted = [...f.colors].sort((a, b) => Math.abs(lightness(b) - lp) - Math.abs(lightness(a) - lp));
      const ink = Math.abs(lightness(sorted[0] ?? '#000') - lp) > 0.4 ? sorted[0] : inkOn(paper);
      const red = f.colors.find((c) => c !== ink) ?? '#e2231a';

      // Twelve columns, gutters and a baseline unit.
      const mg = 0.055 * m;
      const g = 0.016 * m;
      const cw = (W - 2 * mg - 11 * g) / 12;
      const colX = (i: number) => mg + i * (cw + g);
      const spanW = (n: number) => n * cw + (n - 1) * g;
      const small = Math.max(4.5 * u, 0.0165 * m);
      const lead = small * 1.42;

      // Column guides, very faint.
      for (let i = 0; i < 12; i++) s.path(rectPath(colX(i), mg, cw, H - 2 * mg), { fill: ink, opacity: 0.035 });

      // Masthead and heavy rule.
      const sub = cleanText(p.sub, 'Internationale Zeitschrift für Grafik');
      const headY = mg + small;
      s.text('Nr. 07', colX(0), headY, { size: small, font: 'sans', weight: 700, fill: ink });
      s.text(sub, colX(2), headY, { size: small, font: 'sans', weight: 400, fill: ink });
      s.text('Zürich 1959', colX(9), headY, { size: small, font: 'sans', weight: 400, fill: ink });
      s.text('Fr. 7.50', W - mg, headY, { size: small, font: 'sans', weight: 700, fill: ink, align: 'right' });
      const ruleY = headY + small * 0.9;
      s.path(rectPath(mg, ruleY, W - 2 * mg, Math.max(1.5, 3.2 * u)), { fill: ink });

      // The headline: stacked lines, flush left over seven columns.
      const lines = cleanText(String(p.text).replace(/\n/g, '\u0001'), 'Neue\u0001Grafik')
        .split('\u0001')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 4);
      const landscape = W > H * 1.15;
      const headCols = landscape ? 7 : 12;
      const top = ruleY + g * 1.6;
      const textTop = landscape ? H - mg - (lead * 7 + small * 2) : H - mg - (lead * 8 + small * 2);
      const avail = textTop - top - g * 1.5;
      const wt = Number(p.weight);
      const styleFor = (i: number) => ({ font: 'sans' as const, weight: p.contrast && i % 2 === 1 ? 300 : wt });
      let size = avail / (lines.length * 0.9);
      for (const [i, l] of lines.entries()) {
        const w = s.measure(l, { ...styleFor(i), size: 100, letterSpacing: -4 });
        size = Math.min(size, (spanW(headCols) / Math.max(1, w)) * 100);
      }
      lines.forEach((l, i) => {
        s.text(l, colX(0) - size * 0.05, top + size * (0.74 + i * 0.9), { ...styleFor(i), size, letterSpacing: -0.04 * size, fill: ink });
      });

      // Baseline grid behind the running text.
      const body = { size: small, font: 'sans' as const, weight: 400, fill: ink };
      if (p.baseline) {
        for (let y = textTop + lead; y < H - mg; y += lead) s.path(rectPath(mg, y + small * 0.25, W - 2 * mg, Math.max(0.5, 0.5 * u)), { fill: ink, opacity: 0.09 });
      }

      // Numbered columns of running text along the foot of the page.
      const n = Number(p.columns);
      const per = Math.floor(12 / n);
      const heads = ['Raster', 'Schrift', 'Farbe', 'Bild'];
      for (let i = 0; i < n; i++) {
        const x = colX(i * per);
        const wcol = spanW(per);
        s.text(`${i + 1}`, x, textTop, { ...body, weight: 700, size: small * 1.6 });
        s.text(heads[i], x + small * 2.2, textTop, { ...body, weight: 700 });
        setColumn(s, COPY_DE, x, textTop + lead * 1.6, wcol, lead, body, landscape ? 6 : 7, i * 23);
      }

      // In landscape, a narrow column of notes beside the headline.
      if (landscape) {
        const x = colX(9);
        s.path(rectPath(x, top, spanW(3), Math.max(0.8, 1.2 * u)), { fill: ink });
        s.text('Die Gestaltung', x, top + lead * 1.4, { ...body, weight: 700 });
        const room = textTop - g * 2.5 - cw - (top + lead * 2.4);
        setColumn(s, COPY_DE, x, top + lead * 2.4, spanW(3), lead, body, Math.max(2, Math.floor(room / lead)), 40);
      }

      // One red square, stepping across the modules of the top row.
      if (p.accent) {
        const k = cycles(0.1 * Number(p.speed), f.duration);
        const steps = [7, 8, 9, 10, 11];
        const i = k ? Math.floor(fract(f.phase * k) * steps.length) : 0;
        const sz = cw;
        const col = landscape ? steps[i] : 11 - i;
        const y = landscape ? textTop - g * 1.3 - sz : ruleY + g;
        s.path(rectPath(colX(col), y, sz, sz), { fill: red });
      }
    },
  }),
];
