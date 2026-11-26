import { defineVector } from '@/engine/vector';
import { TAU, cleanText, cycles, fitSize, fract, ground, hash, loopsPath, mix, outline, rectPath } from './shared';

/**
 * A headline to lay over a composition: the letters traced as real outlines, then dressed in one of
 * several period styles — banded chrome, neon tubes, a pop sticker with a hard shadow, a solid band,
 * or wavy letters ringed in colour. Transparent around the letters unless the ground is on.
 */
export const generators = [
  defineVector({
    id: 'directions.title',
    name: 'Styled headline',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#1b2a6b', '#a7d8ff', '#ff8a3d', '#3a0f2e'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      text: { type: 'text', label: 'Headline', group: 'shape', default: 'HEADLINE', maxLength: 24 },
      style: {
        type: 'select',
        label: 'Style',
        group: 'shape',
        default: 'chrome',
        options: [
          { value: 'chrome', label: 'Banded chrome' },
          { value: 'neon', label: 'Neon tube' },
          { value: 'pop', label: 'Pop sticker' },
          { value: 'band', label: 'Solid band' },
          { value: 'wave', label: 'Wavy rings' },
        ],
      },
      size: { type: 'float', label: 'Size', group: 'shape', hint: 'Letter height as a share of the picture height.', default: 0.22, min: 0.06, max: 0.5, rand: [0.18, 0.26] },
      width: { type: 'float', label: 'Widest', group: 'shape', hint: 'Long words shrink to fit this share of the width.', default: 0.82, min: 0.3, max: 1, rand: [0.7, 0.88] },
      x: { type: 'float', label: 'Across', group: 'shape', default: 0.5, min: 0, max: 1, rand: [0.46, 0.54] },
      y: { type: 'float', label: 'Height', group: 'shape', default: 0.5, min: 0, max: 1, rand: [0.42, 0.58] },
      tilt: { type: 'angle', label: 'Tilt', group: 'shape', default: 0 },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 300, max: 900, rand: [750, 900], animatable: false },
      italic: { type: 'bool', label: 'Italic', group: 'shape', default: false },
      lower: { type: 'bool', label: 'Lower case', group: 'shape', default: false },
      rings: { type: 'int', label: 'Rings', group: 'shape', hint: 'Wavy style: colour rings around the letters.', default: 5, min: 1, max: 9, rand: [4, 7], when: (p) => p.style === 'wave' },
      wave: { type: 'float', label: 'Waviness', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.35, 0.75], when: (p) => p.style === 'wave' },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Off leaves everything around the letters transparent.', default: false },
      background: { type: 'color', label: 'Background colour', group: 'color', default: '#101018', when: (p) => p.ground === true },
      ink: { type: 'color', label: 'Ink', group: 'color', hint: 'Outlines and shadows.', default: '#141414' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const u = s.unit;
      if (p.ground) ground(s, String(p.background));
      const c = f.colors;
      const col = (i: number) => c[((i % c.length) + c.length) % c.length];
      const ink = String(p.ink);
      const style = String(p.style);
      const speed = Number(p.speed);
      let word = cleanText(p.text, 'HEADLINE');
      if (p.lower) word = word.toLowerCase();
      const size = Number(p.size);
      const cx = Number(p.x) * W;
      const cy = Number(p.y) * H;
      const tilt = (Number(p.tilt) * Math.PI) / 180;

      if (style === 'band') {
        // A solid bar right across, the word knocked out of it in the second colour.
        const tstyle = { font: 'sans' as const, weight: Number(p.weight), italic: Boolean(p.italic) };
        const ts = fitSize(s, word, tstyle, Number(p.width) * W, size * H * 1.3, -0.03);
        const bh = ts * 1.05;
        const slide = Math.sin(f.turn(cycles(0.1 * speed, f.duration))) * 0.012 * W;
        s.group({ translate: [cx, cy], rotate: tilt }, () => {
          s.path(rectPath(-W * 1.2, -bh / 2, W * 2.4, bh), { fill: col(0) });
          s.text(word, slide, ts * 0.02, { ...tstyle, size: ts, align: 'center', baseline: 'middle', letterSpacing: -0.03 * ts, fill: col(1) });
        });
        return;
      }

      const spec = {
        text: word,
        font: 'sans' as const,
        weight: Number(p.weight),
        italic: Boolean(p.italic),
        size,
        letterSpacing: style === 'neon' ? 0.04 : -0.02,
        align: 'center' as const,
        x: 0.5,
        y: 0.5,
        fitWidth: Number(p.width),
      };
      const o = outline(spec, W, H);
      const [bx, by, bw, bh] = o.box;
      const ox = bx + bw / 2;
      const oy = by + bh / 2;
      const cs = Math.cos(tilt);
      const sn = Math.sin(tilt);
      // Letters are traced at the centre; move and turn them into place.
      const place = (x: number, y: number): [number, number] => {
        const dx = x - ox;
        const dy = y - oy;
        return [cx + dx * cs - dy * sn, cy + dx * sn + dy * cs];
      };
      const P = loopsPath(o.loops, place);
      const ph = f.phase;

      if (style === 'chrome') {
        // Solid extrusion, then sky-and-ground bands with a hard horizon, a sweeping glint and a bright rim.
        const depth = 10;
        for (let k = depth; k >= 1; k--) {
          const d = k * 1.1 * u;
          s.path(loopsPath(o.loops, (x, y) => {
            const [a, b] = place(x, y);
            return [a + d, b + d];
          }), { fill: mix(ink, col(3), 0.35 * (1 - k / depth)) });
        }
        s.path(P, { stroke: ink, width: 6 * u, join: 'round' });
        // Bands in the letters' own (turned) frame, from the top of the letters to the bottom.
        const local = (x: number, y: number): [number, number] => [cx + x * cs - y * sn, cy + x * sn + y * cs];
        const band = (y0: number, y1: number, fill: string, opacity = 1) =>
          s.path(loopsPath([[-bw, y0, bw, y0, bw, y1, -bw, y1]], local), { fill, opacity });
        s.group({ clip: P }, () => {
          const n = 26;
          const top = -bh / 2;
          band(-bh * 1.5, top + 1, col(0));
          band(bh / 2 - 1, bh * 1.5, col(3));
          for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n;
            const colour = t < 0.56 ? mix(col(0), col(1), Math.pow(t / 0.56, 1.3)) : mix(col(2), col(3), (t - 0.56) / 0.44);
            band(top + (bh * i) / n, top + (bh * (i + 1)) / n + 0.8, colour);
          }
          // The horizon line itself.
          const hy = top + bh * 0.56;
          band(hy - 0.7 * u, hy + 1.1 * u, '#ffffff', 0.85);
          const k = cycles(0.1 * speed, f.duration);
          if (k) {
            const gx = -bw * 0.9 + fract(ph * k) * bw * 1.9;
            const g = 0.05 * bw;
            s.path(loopsPath([[gx, -bh, gx + g, -bh, gx + g - bh * 0.6, bh, gx - bh * 0.6, bh]], local), { fill: '#ffffff', opacity: 0.5 });
          }
        });
        s.path(P, { stroke: '#ffffff', width: 1.3 * u, opacity: 0.75, join: 'round' });
        return;
      }

      if (style === 'neon') {
        // Glass tubes: a wide soft halo, a coloured tube and a white-hot core. Now and then it stutters.
        const step = Math.floor(fract(ph) * Math.max(1, Math.round(f.duration * 6)));
        const flick = speed > 0 && hash(step, 7) < 0.08 ? 0.35 : 1;
        const tube = col(0);
        s.path(P, { stroke: tube, width: 30 * u, opacity: 0.07 * flick, join: 'round' });
        s.path(P, { stroke: tube, width: 17 * u, opacity: 0.14 * flick, join: 'round' });
        s.path(P, { stroke: tube, width: 9 * u, opacity: 0.6 * flick, join: 'round' });
        s.path(P, { stroke: mix(tube, '#ffffff', 0.7), width: 3.2 * u, opacity: 0.65 + 0.35 * flick, join: 'round' });
        return;
      }

      if (style === 'pop') {
        // A sticker: hard offset shadow, flat fill, heavy keyline. It bobs a little.
        const bob = Math.sin(f.turn(cycles(0.2 * speed, f.duration))) * 0.006 * H;
        const shift = (dx: number, dy: number) => (x: number, y: number): [number, number] => {
          const [a, b] = place(x, y);
          return [a + dx, b + dy + bob];
        };
        const sh = 0.018 * Math.min(W, H);
        s.path(loopsPath(o.loops, shift(sh, sh)), { fill: ink, stroke: ink, width: 7 * u, join: 'round' });
        s.path(loopsPath(o.loops, shift(0, 0)), { fill: col(0), stroke: ink, width: 7 * u, join: 'round' });
        return;
      }

      // Wavy: letters warped by travelling sine waves, ringed with bands of colour.
      const amp = Number(p.wave) * 0.025 * Math.min(W, H);
      const k1 = cycles(0.1 * speed, f.duration);
      const freq = TAU / (0.35 * Math.min(W, H));
      const warp = (x: number, y: number): [number, number] => {
        const [a, b] = place(x, y);
        return [a + amp * Math.sin(b * freq + TAU * k1 * ph), b + amp * 0.8 * Math.sin(a * freq * 0.8 - TAU * k1 * ph)];
      };
      const D = loopsPath(o.loops, warp);
      const rings = Number(p.rings);
      const rw = 0.014 * Math.min(W, H);
      for (let i = rings; i >= 1; i--) s.path(D, { stroke: col(i), width: i * rw * 2, join: 'round' });
      s.path(D, { fill: col(0), stroke: ink, width: 1.6 * u, join: 'round' });
    },
  }),
];
