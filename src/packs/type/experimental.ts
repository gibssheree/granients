import type { TextSpec } from '@/engine/text';
import { defineVector } from '@/engine/vector';
import { cleanText, cycles, fieldAt, fmt, ground, inkRamp, mix, smoothstep, textField } from './shared';

/**
 * The word as a landscape of signal. Dozens of horizontal lines run across the canvas like a
 * pulsar plot; where a line passes through a letter it is lifted into a plateau, and noise keeps
 * every line trembling. Each line hides the ones behind it, so the word rises out of the ridges
 * as a raised relief rather than as drawn letters.
 */
export const generators = [
  defineVector({
    id: 'type.experimental',
    name: 'Signal ridges',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#ff3d6e', '#ffb347', '#7cf0ff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'SIGNAL', maxLength: 16, rand: ['SIGNAL', 'PULSE', 'ECHO', 'NOISE', 'WAVE', 'STATIC', 'RADIO', 'ORBIT'] },
      lines: { type: 'int', label: 'Lines', group: 'shape', default: 46, min: 20, max: 100, rand: [38, 58], animatable: false },
      relief: { type: 'float', label: 'Relief', group: 'shape', hint: 'How high the letters lift the lines.', default: 1, min: 0.2, max: 2, rand: [0.75, 1.3] },
      noise: { type: 'float', label: 'Turbulence', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      detail: { type: 'float', label: 'Noise detail', group: 'distort', default: 1, min: 0.3, max: 3, rand: [0.7, 1.6] },
      colour: { type: 'float', label: 'Colour', group: 'color', hint: 'How much the palette tints the lines.', default: 0.75, min: 0, max: 1, rand: [0.4, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#08080b' },
      ink: { type: 'color', label: 'Lines', group: 'color', default: '#f4f1ea' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      const ink = String(p.ink);
      ground(s, bg);
      const spec: TextSpec = { text: cleanText(p.text, 'SIGNAL'), size: 0.36, weight: 900, fitWidth: 0.74 };
      const field = textField(spec, W / H, 180);
      // Long words are set smaller; add lines so every letter still spans about a dozen of them.
      const fitted = Math.min(1, (0.74 * W) / Math.max(1, s.measure(spec.text, { size: 0.36 * H, weight: 900 })));
      const capFrac = 0.727 * 0.36 * fitted;
      const base = Math.max(4, Math.round(Number(p.lines)));
      const N = Math.min(150, Math.max(base, Math.ceil((12 * 0.68) / capFrac) + 1));
      const mTop = 0.2 * H;
      const mBot = 0.12 * H;
      const mx = 0.08 * W;
      const gap = (H - mTop - mBot) / (N - 1);
      const lift = gap * 2.8 * Number(p.relief);
      const turb = Number(p.noise);
      const detail = Number(p.detail);
      const cyc = cycles(0.1 * Number(p.speed), f.duration);
      const travel = cyc * 1.8;
      const tint = inkRamp(f.colors, bg, 0.2);
      const amount = Number(p.colour);
      const samples = Math.max(60, Math.round(((W - 2 * mx) / H) * 110));
      const lw = 2.6 * s.unit * Math.min(1, Math.sqrt(base / N));
      const noise = f.noise;

      for (let j = 0; j < N; j++) {
        const y0 = mTop + j * gap;
        const yf = y0 / H;
        const pts: number[] = [];
        const top: boolean[] = [];
        for (let k = 0; k <= samples; k++) {
          const x = mx + ((W - 2 * mx) * k) / samples;
          const xf = x / W;
          // Plateau inside the letters, with a short slope at their edges.
          const d = fieldAt(field, xf, yf);
          const plateau = smoothstep(0.01, -0.006, d);
          // Spiky signal, strongest down the middle of the canvas like a pulsar plot.
          const c = (k / samples - 0.5) / 0.3;
          const env = Math.exp(-c * c);
          const n1 = noise.loop2((x / H) * 3 * detail, j * 0.23, f.phase, travel);
          const n2 = noise.loop2((x / H) * 11 * detail, j * 0.41 + 11, f.phase, travel * 2);
          const spikes = Math.max(0, n1 * 0.8 + n2 * 0.5 + 0.1) ** 1.4;
          const h = plateau * lift * (1 + 0.12 * n2) + gap * turb * 13 * env * spikes * (1 - 0.85 * plateau);
          pts.push(x, y0 - h);
          top.push(plateau > 0.5);
        }
        let d = `M${fmt(pts[0])} ${fmt(pts[1])}`;
        for (let k = 2; k < pts.length; k += 2) d += `L${fmt(pts[k])} ${fmt(pts[k + 1])}`;
        // Filled with the background below the line, so nearer lines hide the ones behind.
        s.path(`${d}L${fmt(W - mx)} ${fmt(y0 + gap * 2)}L${fmt(mx)} ${fmt(y0 + gap * 2)}Z`, { fill: bg });
        s.path(d, { stroke: mix(ink, tint(j / (N - 1)), amount), width: lw, join: 'round', opacity: 0.85 });
        // The stretches lifted by a letter are re-drawn in bright ink, so the word stands out.
        let lit = '';
        for (let k = 0; k <= samples; k++) {
          if (!top[k]) continue;
          const a = Math.max(0, k - 1);
          lit += `${k === 0 || !top[k - 1] ? `M${fmt(pts[a * 2])} ${fmt(pts[a * 2 + 1])}` : ''}L${fmt(pts[k * 2])} ${fmt(pts[k * 2 + 1])}`;
        }
        if (lit) s.path(lit, { stroke: ink, width: lw * 1.2, join: 'round', cap: 'round' });
      }
    },
  }),
];
