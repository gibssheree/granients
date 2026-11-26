import { defineVector } from '@/engine/vector';
import { TAU, cleanText, cycles, ground, readable } from './shared';

/**
 * A type specimen for a variable font. Each line sets the word letter by letter, and a wave runs
 * through the letters driving Inter's weight axis (100 to 900, continuously) and a width axis
 * (drawn as horizontal stretch). The lines stay justified, so as letters fatten their neighbours
 * give way. Small axis readouts and hairlines finish the specimen sheet.
 */
export const generators = [
  defineVector({
    id: 'type.variable',
    name: 'Variable font specimen',
    palette: { mode: 'discrete', min: 1, max: 4, default: ['#e8432e', '#2f4cff'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'Variable', maxLength: 18, rand: ['Variable', 'Weight', 'Breathe', 'Elastic', 'Gradual', 'Fluid', 'Axis', 'Inter'] },
      lines: { type: 'int', label: 'Lines', group: 'shape', default: 4, min: 2, max: 8, rand: [3, 6], animatable: false },
      weightRange: { type: 'float', label: 'Weight swing', group: 'shape', hint: 'How far the letters travel between hairline and black.', default: 1, min: 0, max: 1, rand: [0.75, 1] },
      widthRange: { type: 'float', label: 'Width swing', group: 'shape', hint: 'How much the letters narrow and widen.', default: 0.25, min: 0, max: 0.5, rand: [0.12, 0.35] },
      waves: { type: 'float', label: 'Waves across the word', group: 'shape', default: 0.8, min: 0.2, max: 3, rand: [0.5, 1.3] },
      lag: { type: 'float', label: 'Line lag', group: 'motion', hint: 'How far each line trails the one above.', default: 0.14, min: 0, max: 0.5, rand: [0.06, 0.25] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      labels: { type: 'bool', label: 'Axis readouts', group: 'shape', default: true, rand: 0.7 },
      accent: { type: 'bool', label: 'Colour the boldest letter', group: 'color', default: true, rand: 0.6 },
      background: { type: 'color', label: 'Paper', group: 'color', default: '#efe9df' },
      ink: { type: 'color', label: 'Ink', group: 'color', default: '#151515' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      const ink = String(p.ink);
      ground(s, bg);
      const text = cleanText(p.text, 'Variable');
      const chars = [...text];
      const n = Math.max(1, Math.round(Number(p.lines)));
      const wr = Number(p.weightRange);
      const dr = Number(p.widthRange);
      const waves = Number(p.waves);
      const lag = Number(p.lag);
      const labels = Boolean(p.labels);
      const accent = readable(f.colors, bg, 0.15)[0];
      const cyc = cycles(0.1 * Number(p.speed), f.duration);
      // Wrapped, so the last frame matches the first exactly (weights are rounded to whole numbers).
      const ph = (f.phase * cyc) % 1;

      const m = 0.065 * Math.min(W, H);
      const labelW = labels ? Math.max(0.1 * W, 0.16 * H) : 0;
      const areaX = m + labelW;
      const areaW = W - 2 * m - labelW;
      const lineH = (H - 2 * m) / n;
      // Size from the line height, reduced if the word would have to squeeze too far to fit.
      let size = lineH * 0.95;
      const natural = s.measure(text, { size: 100, weight: 500 }) * (size / 100);
      if (natural > areaW / 0.85) size *= areaW / 0.85 / natural;
      // Short words are not stretched beyond 1.25×: they sit left with air to the right.
      const lineW = Math.min(areaW, natural * (size / (lineH * 0.95)) * 1.25);
      const label = { size: Math.max(lineH * 0.11, 7 * s.unit), font: 'sans' as const, weight: 500, fill: accent };

      for (let L = 0; L < n; L++) {
        const top = m + L * lineH;
        const baseline = top + lineH * 0.8;
        const weights: number[] = [];
        const widths: number[] = [];
        const adv: number[] = [];
        let sum = 0;
        chars.forEach((ch, i) => {
          const a = TAU * (ph - L * lag - (i / Math.max(1, chars.length)) * waves);
          const w = Math.min(900, Math.max(100, 500 + 400 * wr * Math.sin(a)));
          const wd = 1 + dr * Math.sin(a + 1.3);
          const adv0 = s.measure(ch, { size, weight: w }) * wd;
          weights.push(w);
          widths.push(wd);
          adv.push(adv0);
          sum += adv0;
        });
        const sx = sum > 0 ? lineW / sum : 1;
        let boldest = 0;
        weights.forEach((w, i) => {
          if (w > weights[boldest]) boldest = i;
        });
        let x = areaX;
        chars.forEach((ch, i) => {
          const fill = Boolean(p.accent) && i === boldest ? accent : ink;
          if (ch.trim()) s.group({ translate: [x, baseline], scale: [widths[i] * sx, 1] }, () => s.text(ch, 0, 0, { size, font: 'sans', weight: weights[i], fill }));
          x += adv[i] * sx;
        });
        if (L > 0) s.line(m, top, W - m, top, { stroke: ink, width: 0.8 * s.unit, opacity: 0.25 });
        if (labels) {
          const avgW = weights.reduce((a, b) => a + b, 0) / weights.length;
          const avgD = (widths.reduce((a, b) => a + b, 0) / widths.length) * sx;
          s.text(`wght ${Math.round(avgW)}`, m, top + lineH * 0.42, label);
          s.text(`wdth ${Math.round(avgD * 100)}`, m, top + lineH * 0.42 + label.size * 1.35, { ...label, fill: ink, weight: 400 });
        }
      }
      s.line(m, H - m, W - m, H - m, { stroke: ink, width: 0.8 * s.unit, opacity: 0.25 });
    },
  }),
];
