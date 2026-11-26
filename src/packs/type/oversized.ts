import { defineVector, type Surface, type TextStyle } from '@/engine/vector';
import { TAU, cleanText, contrast, cycles, ground } from './shared';

/**
 * A bold poster: the word set so large that the canvas crops its letters, drifting slowly past
 * like a giant marquee (or running vertically, or panning in close). Letters alternate palette
 * colours; small print, hairline rules and a running letter index give it a Swiss-poster frame.
 */

const CAP = 0.727; // Inter's cap height, in ems

/** Draw `word` letter by letter from `x`, colouring letters in turn. Returns where each letter starts. */
function giantWord(s: Surface, word: string, x: number, baseline: number, style: TextStyle, colors: string[], first: number) {
  const chars = [...word];
  const ls = style.letterSpacing ?? 0;
  let prefix = '';
  chars.forEach((ch, i) => {
    const at = x + (i > 0 ? s.measure(prefix, style) + ls : 0);
    prefix += ch;
    if (ch.trim()) s.text(ch, at, baseline, { ...style, fill: colors[(first + i) % colors.length] });
  });
}

export const generators = [
  defineVector({
    id: 'type.oversized',
    name: 'Oversized poster',
    palette: { mode: 'discrete', min: 1, max: 4, default: ['#f3ede2', '#ff5aa0'], moods: ['soft', 'warm', 'vivid', 'cool'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'BIG', maxLength: 16, rand: ['BIG', 'BOLD', 'LOUD', 'HUGE', 'MEGA', 'POSTER', 'XXL', 'WIDE'] },
      layout: {
        type: 'select',
        label: 'Layout',
        group: 'shape',
        default: 'drift',
        options: [
          { value: 'drift', label: 'Drifting across' },
          { value: 'vertical', label: 'Running up' },
          { value: 'zoom', label: 'Close pan' },
        ],
        rand: ['drift', 'drift', 'vertical', 'zoom'],
      },
      scale: { type: 'float', label: 'Letter size', group: 'shape', hint: 'Capital height compared with the canvas.', default: 1.2, min: 0.8, max: 2, rand: [1.05, 1.45] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      print: { type: 'bool', label: 'Small print', group: 'shape', default: true, rand: 0.8 },
      background: { type: 'color', label: 'Background', group: 'color', default: '#2236ff' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      ground(s, bg);
      const word = cleanText(p.text, 'BIG');
      const layout = String(p.layout);
      const vertical = layout === 'vertical';
      // Small print lives in bands above and below; the giant letters are cropped to the panel between.
      const print = Boolean(p.print);
      const m = 0.045 * Math.min(W, H);
      const small = Math.max(7 * s.unit, 0.028 * Math.min(W, H));
      const band = print ? m + small * 2.3 : 0;
      const panelH = H - 2 * band;
      // Along the reading direction the panel is `long` wide and `short` tall.
      const long = vertical ? panelH : W;
      const short = vertical ? W : panelH;
      const cap = Number(p.scale) * short;
      const size = cap / CAP;
      const style: TextStyle = { size, font: 'sans', weight: 900, letterSpacing: -0.045 * size };
      const wordW = s.measure(word, style);
      const gap = 0.2 * size;
      const period = wordW + gap;
      const cyc = cycles(0.06 * Number(p.speed), f.duration);
      const ph = (f.phase * cyc) % 1;
      const colors = f.colors;
      const nLetters = [...word].length;
      let index = 0;

      s.group({ clip: [0, band, W, panelH] }, () => s.group({ translate: [W / 2, H / 2], rotate: vertical ? -Math.PI / 2 : 0 }, () => {
        const baseline = cap / 2;
        if (layout === 'zoom') {
          // Pan along the giant word and back, breathing in and out.
          const travel = Math.max(0, wordW - long * 0.8) / 2;
          const k = 0.5 - 0.5 * Math.cos(TAU * ph);
          const pan = -travel + 2 * travel * k;
          const z = 1 + 0.18 * Math.sin(TAU * ph * 2);
          s.group({ scale: z, translate: [-pan * z, 0] }, () => giantWord(s, word, -wordW / 2, baseline, style, colors, 0));
          index = Math.min(nLetters - 1, Math.floor(k * nLetters));
        } else {
          const shift = ph * period;
          const copies = Math.ceil(long / period) + 2;
          const start = -long / 2 - shift;
          // Every copy starts on the first colour, so colours never jump when the marquee wraps.
          for (let c = 0; c < copies; c++) giantWord(s, word, start + c * period, baseline, style, colors, 0);
          index = Math.floor(((shift + long / 2) % period) / (period / nLetters)) % nLetters;
        }
      }));

      if (print) {
        const ink = contrast([], bg);
        const rule = { stroke: ink, width: 1.1 * s.unit };
        s.line(m, band, W - m, band, rule);
        s.line(m, H - band, W - m, H - band, rule);
        s.text(word, m, m + small, { size: small, font: 'sans', weight: 800, fill: ink });
        s.text(`${String(index + 1).padStart(2, '0')} / ${String(nLetters).padStart(2, '0')}`, W - m, m + small, { size: small, font: 'sans', weight: 500, align: 'right', fill: ink });
        s.text([...word].join(' · '), m, H - m, { size: small * 0.9, font: 'sans', weight: 500, fill: ink });
        s.text(`${Math.round(Number(p.scale) * 100)}%`, W - m, H - m, { size: small * 0.9, font: 'sans', weight: 500, align: 'right', fill: ink });
      }
    },
  }),
];
