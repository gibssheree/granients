import { textOutlines } from '@/engine/text';
import { defineVector } from '@/engine/vector';
import { cleanText, clamp01, easeInOut, fract, ground, loopsPath, readable } from './shared';

/**
 * Rows of the repeated word that move on a beat: each move slides a row by exactly one word,
 * eases to a stop and holds, so the poster ticks like a choreographed marquee. Rows alternate
 * direction; in "cascade" the moves ripple down the rows, in "accordion" the moving row swells
 * while its neighbours squeeze. A tilt turns the whole poster.
 */

const SEPARATORS: Record<string, string> = { space: '   ', dot: ' • ', slash: ' / ', dash: ' — ', plus: ' + ' };

export const generators = [
  defineVector({
    id: 'type.kinetic',
    name: 'Kinetic rows',
    palette: { mode: 'discrete', min: 1, max: 5, default: ['#f6efe3', '#ffd23f'], moods: ['soft', 'warm', 'vivid', 'cool'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'MOVE', maxLength: 32, rand: ['MOVE', 'TEMPO', 'RHYTHM', 'BEAT', 'GO GO', 'KINETIC', 'LOOP', 'STEP'] },
      rhythm: {
        type: 'select',
        label: 'Rhythm',
        group: 'motion',
        hint: 'How the rows take turns.',
        default: 'cascade',
        options: [
          { value: 'cascade', label: 'Cascade' },
          { value: 'unison', label: 'All together' },
          { value: 'accordion', label: 'Accordion' },
        ],
        rand: ['cascade', 'unison', 'accordion'],
      },
      rows: { type: 'int', label: 'Rows', group: 'shape', default: 6, min: 3, max: 10, rand: [4, 8], animatable: false },
      moves: { type: 'int', label: 'Moves per loop', group: 'motion', hint: '0 holds still.', default: 4, min: 0, max: 8, rand: [3, 6] },
      hold: { type: 'float', label: 'Pause between moves', group: 'motion', default: 0.35, min: 0, max: 0.8, rand: [0.2, 0.5] },
      outline: { type: 'bool', label: 'Outlined rows', group: 'shape', hint: 'Every other row drawn as an outline.', default: true, rand: 0.6 },
      separator: {
        type: 'select',
        label: 'Between words',
        group: 'shape',
        default: 'dot',
        options: [
          { value: 'space', label: 'Space' },
          { value: 'dot', label: 'Dot' },
          { value: 'slash', label: 'Slash' },
          { value: 'dash', label: 'Dash' },
          { value: 'plus', label: 'Plus' },
        ],
        rand: ['space', 'dot', 'slash', 'dash', 'plus'],
      },
      tilt: { type: 'angle', label: 'Tilt', group: 'shape', default: -8, rand: [-14, 14] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#ff4d1f' },
      ink: { type: 'color', label: 'Ink', group: 'color', default: '#141110' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      const ink = String(p.ink);
      ground(s, bg);
      const text = cleanText(p.text, 'MOVE');
      const rows = Math.max(1, Math.round(Number(p.rows)));
      const tilt = (Number(p.tilt) * Math.PI) / 180;
      const rhythm = String(p.rhythm);
      const beats = Math.max(0, Math.round(Number(p.moves)));
      const hold = Math.min(0.9, Math.max(0, Number(p.hold)));
      const accent = readable(f.colors, bg, 0.12)[0];

      // The rotated poster must still cover the canvas: work in a box that holds the turned artwork.
      const reach = Math.abs(Math.cos(tilt)) * W + Math.abs(Math.sin(tilt)) * H;
      const span = Math.abs(Math.sin(tilt)) * W + Math.abs(Math.cos(tilt)) * H;
      const rowH = H / rows;
      const count = Math.ceil(span / rowH) + 2;
      const size = rowH * 1.16;
      const style = { size, font: 'sans' as const, weight: 900, baseline: 'middle' as const, letterSpacing: -0.035 * size };
      const unit = text + (SEPARATORS[String(p.separator)] ?? '   ');
      const U = Math.max(1, s.measure(unit + unit, style) - s.measure(unit, style));
      const copies = Math.ceil(reach / U) + 2;
      const line = unit.repeat(copies);
      // Outlined rows use traced outlines: stroking the font itself would show where its strokes overlap.
      const traceSize = 0.6;
      const unitW = s.measure(unit, style);
      const traceAspect = (unitW / size) * traceSize + 0.5;
      const loops = Boolean(p.outline) ? textOutlines({ text: unit, size: traceSize, weight: 900, letterSpacing: -0.035 }, traceAspect, 420) : [];
      const k = size / traceSize;
      const hollowRow = (x0: number) => {
        let d = '';
        for (let c = 0; c < copies; c++) d += loopsPath(loops, traceAspect * k, k, x0 + c * U + unitW / 2 - (traceAspect * k) / 2, -k / 2);
        return d;
      };

      const t = fract(f.phase) * beats;
      const moveLen = Math.max(0.05, 1 - hold);
      // Progress of a move that started `delay` beats late: whole moves done plus the eased part of the current one.
      const progress = (delay: number) => {
        const u = t - delay;
        const k = Math.floor(u);
        const e = easeInOut(clamp01((u - k) / moveLen));
        return { k, e, moving: e > 0 && e < 1 };
      };

      // Accordion: the row under the travelling crest swells, the rest share what is left.
      const heights = new Array<number>(count).fill(1);
      if (rhythm === 'accordion' && beats > 0) {
        const g = progress(0);
        const crest = (((g.k + g.e) * count) / beats) % count;
        for (let i = 0; i < count; i++) {
          let d = Math.abs(i - crest);
          d = Math.min(d, count - d);
          heights[i] = 1 + 1.8 * Math.exp(-d * d * 0.9);
        }
      }
      const total = heights.reduce((a, b) => a + b, 0);
      const scaleH = (count * rowH) / total;

      s.group({ translate: [W / 2, H / 2], rotate: tilt }, () => {
        let y = (-count * rowH) / 2;
        for (let i = 0; i < count; i++) {
          const h = heights[i] * scaleH;
          const yc = y + h / 2;
          y += h;
          const dir = i % 2 === 0 ? 1 : -1;
          const delay = rhythm === 'cascade' ? (i / count) * 0.75 : 0;
          const g = progress(delay);
          const pos = beats > 0 ? g.k + g.e : 0;
          const offset = (((pos * U) % U) + U) % U;
          const x0 = dir > 0 ? -reach / 2 - U + offset : -reach / 2 - offset;
          const lead = ((((i + (beats > 0 ? g.k : 0)) % 4) + 4) % 4) === 0;
          const hollow = Boolean(p.outline) && i % 2 === 1 && !lead;
          const sy = h / rowH;
          s.group({ translate: [0, yc], scale: [1, sy] }, () => {
            if (hollow) s.path(hollowRow(x0), { stroke: ink, width: size * 0.026, join: 'round' });
            else s.text(line, x0, 0, { ...style, fill: lead ? accent : ink });
          });
        }
      });
    },
  }),
];
