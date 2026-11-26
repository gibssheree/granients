import { defineVector } from '@/engine/vector';
import { TAU, byChroma, cleanText, cycles, fitSize, fmt, ground, lightness, spin } from './shared';

/**
 * Swiss International Style: an asymmetric poster on a strict grid. One dominant figure (concentric
 * arcs turning at different speeds, or a rhythm of bars) and flush-left sans-serif type: a large
 * headline and small information set in columns.
 */

function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const span = Math.min(a1 - a0, TAU - 0.001);
  const x0 = cx + Math.cos(a0) * r;
  const y0 = cy + Math.sin(a0) * r;
  const x1 = cx + Math.cos(a0 + span) * r;
  const y1 = cy + Math.sin(a0 + span) * r;
  return `M${fmt(x0)} ${fmt(y0)}A${fmt(r)} ${fmt(r)} 0 ${span > Math.PI ? 1 : 0} 1 ${fmt(x1)} ${fmt(y1)}`;
}

export const generators = [
  defineVector({
    id: 'retro.swiss',
    name: 'Swiss poster',
    palette: { mode: 'discrete', min: 2, max: 4, default: ['#e3241b', '#111111'], moods: ['vivid', 'warm', 'cool', 'dark'] },
    params: {
      text: { type: 'text', label: 'Headline', group: 'shape', default: 'musik', maxLength: 16, rand: ['musik', 'konzert', 'grafik', 'zürich', 'basel', 'typografie', 'form', 'film'] },
      figure: {
        type: 'select',
        label: 'Figure',
        group: 'shape',
        default: 'arcs',
        options: [
          { value: 'arcs', label: 'Turning arcs' },
          { value: 'bars', label: 'Rhythm of bars' },
        ],
        rand: ['arcs', 'arcs', 'bars'],
      },
      rings: { type: 'int', label: 'Rings', group: 'shape', default: 9, min: 3, max: 16, rand: [7, 11], animatable: false },
      accent: { type: 'float', label: 'Accent colour', group: 'color', hint: 'How many rings or bars are in the accent colour.', default: 0.3, min: 0, max: 1, rand: [0.2, 0.45] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Paper', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Paper colour', group: 'color', default: '#ece8df', when: (p) => p.ground === true },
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
      // The ink is the palette colour that reads best on the paper; the accent is the most colourful other one.
      const sorted = [...f.colors].sort((a, b) => Math.abs(lightness(b) - lp) - Math.abs(lightness(a) - lp));
      const ink = Math.abs(lightness(sorted[0]) - lp) > 0.35 ? sorted[0] : lp > 0.5 ? '#111111' : '#f2efe8';
      const accent = byChroma(f.colors.filter((c) => c !== ink))[0] ?? '#e3241b';
      const rng = f.rng;
      const speed = Number(p.speed);
      const mg = 0.065 * m;
      const col = (W - 2 * mg) / 6;

      // Headline at the foot of the sheet, flush left.
      const word = cleanText(p.text, 'musik');
      const hs = { font: 'sans' as const, weight: 700 };
      const size = fitSize(s, word, hs, W - 2 * mg, 0.2 * H, -0.045);
      const small = Math.max(6 * u, 0.022 * m);
      const infoTop = H - mg - small * 3.6;
      const base = infoTop - small * 1.6;
      const figureBottom = base - size * 0.95;

      // The figure: top-right, filling the space above the headline.
      const n = Number(p.rings);
      if (p.figure === 'bars') {
        // Bars hang from a column line, lengths breathing on the grid.
        const left = mg + col * 2;
        const span = W - mg - left;
        const top = mg;
        const bh = (figureBottom - size * 0.25 - top) / (n * 1.5);
        for (let i = 0; i < n; i++) {
          const k = cycles((0.05 + 0.025 * (i % 3)) * speed, f.duration);
          const len = span * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(f.turn(k, i * 0.9))));
          const c = rng.next() < Number(p.accent) ? accent : ink;
          s.rect(left, top + i * bh * 1.5, len, bh, { fill: c });
        }
      } else {
        const R = Math.min(W - 2 * mg - col, figureBottom - mg) * 0.55;
        const cx = W - mg - R * 1.02;
        const cy = mg + R * 1.02;
        const gap = R / (n + 0.5);
        for (let i = 0; i < n; i++) {
          const r = gap * (i + 1);
          const k = cycles((0.04 + 0.03 * rng.int(0, 3)) * speed, f.duration) * (rng.next() < 0.5 ? 1 : -1);
          const a0 = spin(f.phase, Math.abs(k), rng.range(0, TAU)) * Math.sign(k || 1);
          const len = rng.range(0.7, 1.6) * Math.PI;
          const c = rng.next() < Number(p.accent) ? accent : ink;
          s.path(arc(cx, cy, r, a0, a0 + len), { stroke: c, width: gap * 0.62, cap: 'butt' });
        }
        s.path(`M${fmt(cx - gap * 0.3)} ${fmt(cy)}A${fmt(gap * 0.3)} ${fmt(gap * 0.3)} 0 1 0 ${fmt(cx + gap * 0.3)} ${fmt(cy)}A${fmt(gap * 0.3)} ${fmt(gap * 0.3)} 0 1 0 ${fmt(cx - gap * 0.3)} ${fmt(cy)}Z`, { fill: accent });
      }

      s.text(word, mg - size * 0.04, base, { ...hs, size, letterSpacing: -0.045 * size, fill: ink });
      s.rect(mg, infoTop - small * 0.7, W - 2 * mg, Math.max(1, 1.2 * u), { fill: ink });
      const info = [
        ['12. — 28. März', '20.00 Uhr'],
        ['Grosser Saal', 'Eintritt frei'],
        ['Programm 1 — 4', 'Werke für Orchester'],
      ];
      info.forEach((lines, i) =>
        lines.forEach((t, j) => s.text(t, mg + col * 2 * i, infoTop + small * (0.9 + j * 1.3), { size: small, font: 'sans', weight: j === 0 ? 700 : 400, fill: ink })),
      );
    },
  }),
];
