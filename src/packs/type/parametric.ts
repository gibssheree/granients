import { textCoverage, type TextSpec } from '@/engine/text';
import { defineVector } from '@/engine/vector';
import { TAU, circlePath, cleanText, cycles, fmt, ground, inkRamp } from './shared';

/**
 * Letterforms rebuilt from a rule. The word is never drawn: lines, dots or rings run across the
 * whole canvas, and only where they cross a letter do they thicken into ink, so the word appears
 * out of the system. A travelling wave sets each mark's thickness, the lines drift by one step per
 * cycle, and faint guides outside the letters show the underlying structure.
 */

const RES = 400;

export const generators = [
  defineVector({
    id: 'type.parametric',
    name: 'Parametric letters',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#1b1b1b', '#e5402a'], moods: ['warm', 'cool', 'vivid', 'dark'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'PATTERN', maxLength: 16, rand: ['PATTERN', 'SYSTEM', 'RULES', 'VECTOR', 'INPUT', 'RATIO', 'LINES'] },
      fill: {
        type: 'select',
        label: 'Built from',
        group: 'shape',
        default: 'lines',
        options: [
          { value: 'lines', label: 'Lines' },
          { value: 'dots', label: 'Dots' },
          { value: 'rings', label: 'Rings' },
        ],
        rand: ['lines', 'lines', 'dots', 'rings'],
      },
      density: { type: 'int', label: 'Density', group: 'shape', hint: 'How many lines, dot rows or rings fit the height.', default: 52, min: 16, max: 120, rand: [38, 70], animatable: false },
      angle: { type: 'angle', label: 'Line angle', group: 'shape', default: 0, rand: [-40, 40], when: (p) => p.fill === 'lines' },
      thickness: { type: 'float', label: 'Thickness', group: 'shape', default: 0.78, min: 0.1, max: 1, rand: [0.55, 0.9] },
      modulation: { type: 'float', label: 'Variation', group: 'shape', hint: 'How much the wave thins the marks.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      frequency: { type: 'float', label: 'Waves', group: 'shape', default: 2, min: 0.3, max: 6, rand: [1, 3] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      ghost: { type: 'bool', label: 'Show the system', group: 'shape', hint: 'Faint guides outside the letters.', default: true, rand: 0.7 },
      weight: { type: 'int', label: 'Letter weight', group: 'shape', default: 900, min: 600, max: 900, rand: [800, 900], animatable: false },
      background: { type: 'color', label: 'Paper', group: 'color', default: '#efe9de' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      ground(s, String(p.background));
      const spec: TextSpec = { text: cleanText(p.text, 'PATTERN'), size: 0.5, weight: Number(p.weight), fitWidth: 0.88 };
      const cw = Math.max(8, Math.round((RES * W) / H));
      const { data } = textCoverage(spec, cw, RES);
      const cov = (x: number, y: number) => {
        const gx = (x / W) * cw - 0.5;
        const gy = (y / H) * RES - 0.5;
        if (gx < 0 || gy < 0 || gx >= cw - 1 || gy >= RES - 1) return 0;
        const i = Math.floor(gx);
        const j = Math.floor(gy);
        const u = gx - i;
        const v = gy - j;
        const k = (j * cw + i) * 4 + 3;
        return ((data[k] * (1 - u) + data[k + 4] * u) * (1 - v) + (data[k + cw * 4] * (1 - u) + data[k + cw * 4 + 4] * u) * v) / 255;
      };

      const mode = String(p.fill);
      const density = Math.max(4, Math.round(Number(p.density)));
      const spacing = H / density;
      const thick = Number(p.thickness);
      const mod = Number(p.modulation);
      const freq = Number(p.frequency);
      const cyc = cycles(0.1 * Number(p.speed), f.duration);
      const ph = (f.phase * cyc) % 1;
      const wave = (x: number, y: number) => {
        const g = 0.5 + 0.5 * Math.sin(TAU * (freq * ((x * 0.8 + y * 0.6) / H) - ph) + 1.3 * Math.sin((TAU * y) / H * 0.7));
        return 1 - mod * (1 - g);
      };
      const buckets = new Array<string>(12).fill('');
      // Colour runs left to right across the lettering.
      const bucket = (x: number) => Math.max(0, Math.min(11, Math.round(((x / W - 0.1) / 0.8) * 11)));
      let ghost = '';
      const step = Math.max(0.5, H / 320);
      const o = new Float64Array(4);

      /**
       * Walk a parametric track (point and unit normal at t in 0..1), and turn every stretch that
       * lies inside the letters into a band whose width follows the wave.
       */
      const track = (samples: number, at: (t: number, out: Float64Array) => void) => {
        const inside = (t: number) => {
          at(t, o);
          return cov(o[0], o[1]) > 0.5;
        };
        const edge = (a: number, b: number) => {
          // Bisect between an outside and an inside sample, so letter edges are exact at any size.
          let lo = a;
          let hi = b;
          const want = inside(b);
          for (let k = 0; k < 7; k++) {
            const mid = (lo + hi) / 2;
            if (inside(mid) === want) hi = mid;
            else lo = mid;
          }
          return hi;
        };
        let run: number[] = [];
        let prevIn = false;
        let prevT = 0;
        const flush = () => {
          if (run.length < 2) {
            run = [];
            return;
          }
          let top = '';
          let bottom = '';
          let sx = 0;
          for (let k = 0; k < run.length; k++) {
            at(run[k], o);
            sx += o[0];
            const h = (spacing * thick * wave(o[0], o[1])) / 2;
            top += `${k === 0 ? 'M' : 'L'}${fmt(o[0] + o[2] * h)} ${fmt(o[1] + o[3] * h)}`;
            bottom = `L${fmt(o[0] - o[2] * h)} ${fmt(o[1] - o[3] * h)}` + bottom;
          }
          buckets[bucket(sx / run.length)] += `${top}${bottom}Z`;
          run = [];
        };
        for (let k = 0; k <= samples; k++) {
          const t = k / samples;
          const isIn = inside(t);
          if (isIn && !prevIn) run.push(k > 0 ? edge(prevT, t) : t);
          if (isIn) run.push(t);
          if (!isIn && prevIn) {
            run.push(edge(t, prevT));
            flush();
          }
          prevIn = isIn;
          prevT = t;
        }
        if (prevIn) flush();
      };

      if (mode === 'dots') {
        const dy = spacing * 0.866;
        const rowsN = Math.ceil(H / dy) + 1;
        const colsN = Math.ceil(W / spacing) + 1;
        const oy = (H - (rowsN - 1) * dy) / 2;
        const ox = (W - (colsN - 1) * spacing) / 2;
        for (let j = 0; j < rowsN; j++) {
          const y = oy + j * dy;
          for (let i = 0; i < colsN; i++) {
            const x = ox + i * spacing + (j % 2 ? spacing / 2 : 0);
            const c = cov(x, y);
            if (c > 0.15) {
              const r = (spacing / 2) * thick * wave(x, y) * Math.min(1, (c - 0.15) / 0.5);
              if (r > 0.05) buckets[bucket(x)] += circlePath(x, y, r);
            } else if (p.ghost) ghost += circlePath(x, y, spacing * 0.07);
          }
        }
      } else if (mode === 'rings') {
        const cx = W / 2 + 0.06 * W * Math.cos(TAU * ph);
        const cy = H / 2 + 0.06 * H * Math.sin(TAU * ph);
        const maxR = Math.hypot(W, H) * 0.62;
        const count = Math.ceil(maxR / spacing);
        for (let k = 0; k < count; k++) {
          const r = (k + 0.25 + ph) * spacing;
          const samples = Math.max(24, Math.ceil((TAU * r) / step));
          track(
            samples,
            (t, out) => {
              const a = TAU * t;
              out[2] = Math.cos(a);
              out[3] = Math.sin(a);
              out[0] = cx + r * out[2];
              out[1] = cy + r * out[3];
            },
          );
          if (p.ghost) ghost += circlePath(cx, cy, r);
        }
      } else {
        const a = (Number(p.angle) * Math.PI) / 180;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const half = Math.hypot(W, H) / 2;
        const across = Math.abs(Math.sin(a)) * W + Math.abs(Math.cos(a)) * H;
        const count = Math.ceil(across / spacing) + 2;
        const samples = Math.ceil((2 * half) / step);
        for (let j = 0; j < count; j++) {
          const off = (j - (count - 1) / 2 + ph) * spacing;
          const bx = W / 2 - dy * off;
          const by = H / 2 + dx * off;
          track(
            samples,
            (t, out) => {
              const d = -half + 2 * half * t;
              out[0] = bx + dx * d;
              out[1] = by + dy * d;
              out[2] = -dy;
              out[3] = dx;
            },
          );
          if (p.ghost) ghost += `M${fmt(bx - dx * half)} ${fmt(by - dy * half)}L${fmt(bx + dx * half)} ${fmt(by + dy * half)}`;
        }
      }

      const tone = inkRamp(f.colors, String(p.background), 0.3);
      const ink = tone(0);
      if (ghost) s.path(ghost, mode === 'dots' ? { fill: ink, opacity: 0.16 } : { stroke: ink, width: 0.7 * s.unit, opacity: 0.16 });
      buckets.forEach((d, i) => {
        if (d) s.path(d, { fill: tone(i / 11) });
      });
    },
  }),
];
