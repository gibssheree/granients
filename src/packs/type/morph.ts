import type { TextSpec } from '@/engine/text';
import { defineVector } from '@/engine/vector';
import { blurredField, cleanText, clamp01, contrast, easeInOut, fieldLines, fmt, fract, ground, linesPath, mix, readable, textField } from './shared';

/**
 * One word melting into the next. Each word becomes a signed distance field; blending two fields
 * and tracing where the blend crosses zero gives in-between letterforms that split, merge and
 * open counters naturally, which plain point-to-point tweens cannot do. The shape swells slightly
 * mid-morph to keep its weight, and faint halo outlines trail around it.
 */

const ROWS = 260;

export const generators = [
  defineVector({
    id: 'type.morph',
    name: 'Morphing words',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#ff6b3d', '#ffd23f', '#3ad1c9', '#b26bff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      text: {
        type: 'text',
        label: 'Words',
        group: 'shape',
        hint: 'Two or more words separated by spaces. One word morphs between capitals and small letters.',
        default: 'DAY NIGHT',
        maxLength: 48,
        rand: ['DAY NIGHT', 'ORDER CHAOS', 'HELLO WORLD', 'RISE FALL', 'SOFT HARD', 'YES NO', 'CAT DOG', 'FIRE ICE'],
      },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 800, min: 400, max: 900, rand: [700, 900], animatable: false },
      hold: { type: 'float', label: 'Pause on each word', group: 'motion', default: 0.3, min: 0, max: 0.8, rand: [0.15, 0.45] },
      swell: { type: 'float', label: 'Swell while morphing', group: 'shape', hint: 'Keeps the in-between shapes from thinning out.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.65] },
      halo: { type: 'int', label: 'Halo lines', group: 'shape', default: 2, min: 0, max: 4, rand: [1, 3] },
      rounds: { type: 'int', label: 'Rounds per loop', group: 'motion', hint: 'How many times the words cycle in one loop. 0 holds still.', default: 1, min: 0, max: 3, rand: [1, 2] },
      caption: { type: 'bool', label: 'Caption', group: 'shape', default: true, rand: 0.7 },
      background: { type: 'color', label: 'Background', group: 'color', default: '#15111f' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      ground(s, bg);
      let words = cleanText(p.text, 'DAY NIGHT').split(' ').slice(0, 6);
      if (words.length === 1) {
        const w = words[0];
        words = [w.toUpperCase(), w.toUpperCase() === w ? w.toLowerCase() : w];
        if (words[0] === words[1]) words = [w, `${w}.`];
      }
      const n = words.length;
      const weight = Number(p.weight);
      const specs: TextSpec[] = words.map((text) => ({ text, size: 0.4, weight, fitWidth: 0.82 }));
      const rounds = Math.max(0, Math.round(Number(p.rounds)));
      const pos = (rounds > 0 ? fract(f.phase * rounds) : 0) * n;
      const i = Math.floor(pos) % n;
      const j = (i + 1) % n;
      const local = pos - Math.floor(pos);
      const hold = Number(p.hold);
      // Hold the word for the first part of its slot, then morph into the next.
      const t = easeInOut(clamp01((local - hold) / Math.max(0.05, 1 - hold)));
      const aspect = W / H;
      const A = textField(specs[i], aspect, ROWS);
      const B = textField(specs[j], aspect, ROWS);
      // Mid-morph, blend toward softened copies of both fields: the in-between shapes stay smooth and
      // gooey, while the words themselves keep their crisp corners.
      const bend = Math.sin(Math.PI * t);
      const soft = bend;
      const As = soft > 0 ? blurredField(A, ROWS * 0.011) : A.values;
      const Bs = soft > 0 ? blurredField(B, ROWS * 0.011) : B.values;
      const swell = Number(p.swell) * 0.022 * bend;
      const values = new Float32Array(A.values.length);
      for (let k = 0; k < values.length; k++) {
        const a = A.values[k] + (As[k] - A.values[k]) * soft;
        const b = B.values[k] + (Bs[k] - B.values[k]) * soft;
        values[k] = a * (1 - t) + b * t - swell;
      }

      const colors = readable(f.colors, bg, 0.2);
      const col = mix(colors[i % colors.length], colors[j % colors.length], t);
      const halo = Math.max(0, Math.round(Number(p.halo)));
      for (let k = halo; k >= 1; k--) {
        const lines = fieldLines(A, values, k * 0.018, W, H, 0.4);
        s.path(linesPath(lines, false), { stroke: col, width: 1.3 * s.unit, opacity: 0.55 / k, join: 'round' });
      }
      s.path(linesPath(fieldLines(A, values, 0, W, H, 0.25), false), { fill: col });

      if (p.caption) {
        const small = Math.max(6 * s.unit, 0.03 * Math.min(W, H));
        const m = 0.05 * Math.min(W, H);
        const sep = '  →  ';
        const label = `${words[i]}${sep}${words[j]}`;
        const style = { size: small, font: 'sans' as const, weight: 600, align: 'center' as const };
        const fg = contrast([], bg);
        s.text(label, W / 2, H - m, { ...style, fill: mix(bg, fg, 0.7) });
        const lw = Math.min(W * 0.3, s.measure(label, style));
        const ly = H - m - small * 1.5;
        s.path(`M${fmt((W - lw) / 2)} ${fmt(ly)}h${fmt(lw)}`, { stroke: mix(bg, fg, 0.25), width: 1.2 * s.unit });
        if (t > 0) s.path(`M${fmt((W - lw) / 2)} ${fmt(ly)}h${fmt(lw * t)}`, { stroke: col, width: 1.2 * s.unit });
      }
    },
  }),
];
