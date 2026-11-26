import { defineVector } from '@/engine/vector';
import { TAU, cycles, ground, lightness } from './shared';

/**
 * A grid of letters set by rule: a word is repeated along the rows with a seeded shift, and a
 * wave (straight, circular or noisy) runs through the grid setting each letter's weight and size.
 * Letters on the crest of the wave pick up the palette colours.
 */

const WORDS = ['GENERATE', 'PATTERN', 'RANDOM', 'SYSTEM', 'ORDER', 'NOISE', 'FORM', 'SIGNAL', 'CHANCE', 'GRID', 'RULES', 'SEED'];

export const generators = [
  defineVector({
    id: 'generative.typography',
    name: 'Letter grid',
    palette: { mode: 'discrete', min: 1, max: 6, default: ['#ff4f1a', '#2f5bff', '#ffb000'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Paper', group: 'color', default: '#f2efe8' },
      ink: { type: 'color', label: 'Ink', group: 'color', default: '#141414' },
      word: {
        type: 'select',
        label: 'Word',
        group: 'shape',
        hint: '"By seed" lets the seed choose the word.',
        default: 'seed',
        options: [{ value: 'seed', label: 'By seed' }, ...WORDS.map((w) => ({ value: w, label: w[0] + w.slice(1).toLowerCase() }))],
        rand: ['seed'],
      },
      rule: {
        type: 'select',
        label: 'Rule',
        group: 'shape',
        hint: 'How the weight changes across the grid.',
        default: 'ripple',
        options: [
          { value: 'wave', label: 'Straight wave' },
          { value: 'ripple', label: 'Ripple' },
          { value: 'noise', label: 'Noise' },
        ],
        rand: ['wave', 'ripple', 'noise'],
      },
      columns: { type: 'int', label: 'Columns', group: 'shape', default: 14, min: 4, max: 32, rand: [10, 18], animatable: false },
      contrast: { type: 'float', label: 'Weight range', group: 'shape', hint: 'How far the letters swing between thin and black.', default: 0.95, min: 0, max: 1, rand: [0.7, 1] },
      grow: { type: 'float', label: 'Size change', group: 'shape', hint: 'How much the heavy letters also grow.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.7] },
      frequency: { type: 'float', label: 'Wave length', group: 'shape', hint: 'Small values give one broad wave, large values many.', default: 1.3, min: 0.3, max: 4, rand: [0.8, 2] },
      accent: { type: 'float', label: 'Colour', group: 'color', hint: 'How many letters near the crest take the palette colours.', default: 0.25, min: 0, max: 1, rand: [0.12, 0.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    draw(s, f) {
      const p = f.params;
      ground(s, String(p.background));
      const rng = f.rng;
      const word = p.word === 'seed' || !WORDS.includes(String(p.word)) ? rng.pick(WORDS) : String(p.word);
      const shift = rng.int(1, Math.max(1, word.length - 1));
      const cols = Number(p.columns);
      const margin = 56 * s.unit;
      const cw = (s.width - 2 * margin) / cols;
      const ch = cw * 1.12;
      const rows = Math.max(1, Math.floor((s.height - 2 * margin) / ch));
      const ox = (s.width - cols * cw) / 2;
      const oy = (s.height - rows * ch) / 2;
      const ink = String(p.ink);
      const contrast = Number(p.contrast);
      const grow = Number(p.grow);
      const freq = Number(p.frequency);
      const accent = Number(p.accent);
      const rule = String(p.rule);
      const cyc = cycles(0.1 * Number(p.speed), f.duration);
      // Wrapped, so the last frame matches the first exactly (weights are rounded to whole numbers).
      const phase = TAU * ((f.phase * cyc) % 1);
      // Seeded direction and centre for the rule.
      const ang = rng.range(0, TAU);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const cx = rng.range(0.25, 0.75);
      const cy = rng.range(0.25, 0.75);
      const asp = s.width / s.height;
      const colorOffset = rng.int(0, 11);
      // Only colours that stand out from the paper are used for the accents.
      const paperL = lightness(String(p.background));
      const readable = f.colors.filter((c) => Math.abs(lightness(c) - paperL) > 0.28);
      const accents = readable.length ? readable : [ink];

      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const u = ((i + 0.5) / cols) * asp;
          const v = (j + 0.5) / rows;
          let w: number;
          if (rule === 'wave') w = 0.5 + 0.5 * Math.sin((u * dx + v * dy) * TAU * freq - phase);
          else if (rule === 'ripple') w = 0.5 + 0.5 * Math.sin(Math.hypot(u - cx * asp, v - cy) * TAU * freq * 1.4 - phase);
          else w = 0.5 + 0.9 * f.noise.loop2(u * freq * 1.6, v * freq * 1.6, f.phase, cyc > 0 ? 1.2 * cyc : 0);
          w = Math.min(1, Math.max(0, w));
          const t = 0.5 + (w - 0.5) * contrast;
          const weight = 100 + 800 * t;
          const size = ch * (0.9 + grow * 0.45 * (t - 0.5) * 2);
          const crest = w > 1 - accent;
          const fill = crest ? accents[(i + j + colorOffset) % accents.length] : ink;
          const letter = word[(i + j * shift) % word.length];
          s.text(letter, ox + (i + 0.5) * cw, oy + (j + 0.5) * ch, { size, font: 'sans', weight, align: 'center', baseline: 'middle', fill });
        }
      }
    },
  }),
];
