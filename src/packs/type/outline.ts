import { textOutlines, type TextSpec } from '@/engine/text';
import { defineVector } from '@/engine/vector';
import { TAU, cleanText, cycles, fieldLines, ground, linesPath, loopsPath, smoothstep, textField } from './shared';

/**
 * The word drawn only as lines. "Rings" traces true offset contours around the letters (from a
 * distance field) that ripple outward like a contour map; "Inline" draws the same contours inside
 * the strokes; "Echo" stacks copies of the outline behind the word, swinging round once per loop.
 */
export const generators = [
  defineVector({
    id: 'type.outline',
    name: 'Outline lettering',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#ff4f7b', '#ffb03a', '#58e1c1'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'OUTLINE', maxLength: 20, rand: ['OUTLINE', 'ECHO', 'HALO', 'RIPPLE', 'CONTOUR', 'SIGNAL', 'ORBIT'] },
      style: {
        type: 'select',
        label: 'Style',
        group: 'shape',
        default: 'rings',
        options: [
          { value: 'rings', label: 'Rings' },
          { value: 'inline', label: 'Inline' },
          { value: 'echo', label: 'Echo' },
        ],
        rand: ['rings', 'rings', 'inline', 'echo'],
      },
      count: { type: 'int', label: 'Lines', group: 'shape', default: 10, min: 3, max: 16, rand: [7, 12], animatable: false },
      gap: { type: 'float', label: 'Gap', group: 'shape', hint: 'Space between the lines.', default: 0.024, min: 0.008, max: 0.06, step: 0.001, rand: [0.016, 0.032] },
      stroke: { type: 'float', label: 'Line weight', group: 'shape', default: 1.6, min: 0.5, max: 5, rand: [1.1, 2.4] },
      weight: { type: 'int', label: 'Letter weight', group: 'shape', default: 800, min: 400, max: 900, rand: [700, 900], animatable: false },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#0d1024' },
      ink: { type: 'color', label: 'Letter outline', group: 'color', default: '#f6f1e7' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      const ink = String(p.ink);
      ground(s, bg);
      const style = String(p.style);
      const spec: TextSpec = { text: cleanText(p.text, 'OUTLINE'), size: 0.34, weight: Number(p.weight), fitWidth: style === 'echo' ? 0.7 : 0.66 };
      const count = Math.max(1, Math.round(Number(p.count)));
      const gap = Number(p.gap);
      const lw = Number(p.stroke) * 2 * s.unit;
      const cyc = cycles(0.1 * Number(p.speed), f.duration);
      const ph = (f.phase * cyc) % 1;

      if (style === 'echo') {
        const d = loopsPath(textOutlines(spec, W / H, 500), W, H);
        const ang = TAU * ph - 0.6;
        const step = gap * 0.55 * H;
        for (let k = count; k >= 1; k--) {
          const t = k / count;
          const swing = Math.sin(ang + t * 0.9);
          s.group({ translate: [Math.cos(ang) * step * k, swing * step * k * 0.8] }, () =>
            s.path(d, { fill: bg, stroke: f.ramp(t), width: lw, join: 'round', opacity: 0.25 + 0.75 * (1 - t) ** 0.7 }),
          );
        }
        s.path(d, { fill: bg, stroke: ink, width: lw * 1.8, join: 'round' });
        return;
      }

      const field = textField(spec, W / H, 220);
      const v = field.values;
      if (style === 'inline') {
        // Contours inside the strokes, flowing inward; a halo of three rings outside.
        const inner = gap * 0.32;
        for (let k = 0; k < count; k++) {
          const lv = -(k + ph) * inner;
          const lines = fieldLines(field, v, lv, W, H);
          if (!lines.length) continue;
          const fade = smoothstep(0, 0.8, k + ph);
          s.path(linesPath(lines, false), { stroke: f.ramp((k + ph) / count), width: lw * 0.9, opacity: fade, join: 'round' });
        }
        for (let k = 1; k <= 3; k++) {
          s.path(linesPath(fieldLines(field, v, k * gap * 0.7, W, H), false), { stroke: ink, width: lw * 0.7, opacity: 0.5 / k, join: 'round' });
        }
      } else {
        for (let k = 0; k < count; k++) {
          const t = (k + ph) / count;
          const lines = fieldLines(field, v, (k + ph) * gap, W, H);
          if (!lines.length) continue;
          const alpha = smoothstep(0, 0.7, k + ph) * (1 - t) ** 0.9;
          s.path(linesPath(lines, false), { stroke: f.ramp(t), width: lw, opacity: alpha, join: 'round' });
        }
      }
      s.path(linesPath(fieldLines(field, v, 0, W, H, 0.2), false), { stroke: ink, width: lw * 1.6, join: 'round' });
    },
  }),
];
