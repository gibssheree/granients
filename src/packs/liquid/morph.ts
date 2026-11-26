import { defineVector } from '@/engine/vector';

/**
 * One shape that changes form through the loop: circle to triangle to flower to star and back to
 * where it started. It is drawn as a stack of nested copies, each a little behind the one outside
 * it, so every change ripples inward. All paths are plain polygons, so it exports as SVG.
 */

type Form = (angle: number) => number;

/** A regular polygon with `n` sides, as a radius for each angle (corners at radius 1). */
const polygon =
  (n: number, round = 0.12): Form =>
  (a) => {
    const sector = (Math.PI * 2) / n;
    const local = ((((a + sector / 2) % sector) + sector) % sector) - sector / 2;
    const r = Math.cos(Math.PI / n) / Math.cos(local);
    return r * (1 - round) + round;
  };

const star =
  (n: number, inner: number, sharp: number): Form =>
  (a) =>
    inner + (1 - inner) * Math.pow(0.5 + 0.5 * Math.cos(n * a), sharp);

/** Every form the shape can take. Radii stay within about 0.45..1, so all of them are similar in size. */
const FORMS: Form[] = [
  () => 0.9,
  polygon(3, 0.2),
  polygon(4),
  polygon(5),
  polygon(6),
  star(5, 0.5, 1.6),
  star(8, 0.62, 1),
  star(3, 0.52, 0.8),
  star(4, 0.5, 0.7),
  star(6, 0.72, 0.6),
  (a) => 0.72 + 0.14 * Math.cos(2 * a) + 0.12 * Math.cos(3 * a + 0.9) + 0.06 * Math.cos(5 * a + 2.1),
  (a) => 0.74 + 0.2 * Math.pow(Math.abs(Math.cos(2 * a)), 1.2),
];

const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export const generators = [
  defineVector({
    id: 'liquid.morph',
    name: 'Morphing shape',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#3a1c71', '#d76d77', '#ffaf7b', '#fff3c4'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0e0b1f' },
      forms: { type: 'int', label: 'Forms', group: 'shape', hint: 'How many different shapes it passes through in one loop.', default: 4, min: 2, max: 6, rand: [3, 5], animatable: false },
      size: { type: 'float', label: 'Size', group: 'shape', default: 0.4, min: 0.15, max: 0.55, rand: [0.36, 0.44] },
      layers: { type: 'int', label: 'Layers', group: 'shape', hint: 'Nested copies, from the outside in.', default: 10, min: 1, max: 20, rand: [7, 13], animatable: false },
      style: {
        type: 'select',
        label: 'Style',
        group: 'render',
        default: 'filled',
        options: [
          { value: 'filled', label: 'Filled' },
          { value: 'outline', label: 'Outlines' },
        ],
      },
      lineWidth: { type: 'float', label: 'Line width', group: 'render', default: 2.5, min: 0.5, max: 8, rand: [1.5, 3.5], when: (p) => p.style === 'outline' },
      echo: { type: 'float', label: 'Echo', group: 'motion', hint: 'How far the inner layers lag behind the outer one.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      hold: { type: 'float', label: 'Pause', group: 'motion', hint: 'How long it rests on each form before changing.', default: 0.3, min: 0, max: 0.8, rand: [0.15, 0.45] },
      turns: { type: 'int', label: 'Turns', group: 'motion', hint: 'Whole turns per loop. Negative turns the other way.', default: 1, min: -3, max: 3, rand: [-1, 1] },
      rounds: { type: 'int', label: 'Rounds', group: 'motion', hint: 'Times it runs through all its forms per loop. 0 holds still.', default: 1, min: 0, max: 4, rand: [1, 1] },
    },
    draw(s, f) {
      const p = f.params;
      s.background(String(p.background));
      const count = Number(p.forms);
      const layers = Number(p.layers);
      const echo = Number(p.echo);
      const hold = Number(p.hold);
      const rounds = Number(p.rounds);
      const turns = Number(p.turns);
      const short = Math.min(s.width, s.height);
      const R = short * Number(p.size);
      const cx = s.width / 2;
      const cy = s.height / 2;
      const outline = p.style === 'outline';

      // Pick the forms for this seed: always start from the circle, then a shuffled choice of the rest.
      const forms = [FORMS[0], ...f.rng.shuffle(FORMS.slice(1)).slice(0, count - 1)];

      const SAMPLES = 180;
      for (let j = 0; j < layers; j++) {
        const depth = layers > 1 ? j / (layers - 1) : 0;
        // Inner layers see an earlier moment, by up to most of one change.
        const lag = (echo * 0.85 * depth) / count;
        const u = (((rounds * (f.phase - lag)) % 1) + 1) % 1;
        const at = u * count;
        const i = Math.floor(at) % count;
        const local = at - Math.floor(at);
        const mix = smoother(Math.min(1, Math.max(0, (local - hold / 2) / Math.max(1e-6, 1 - hold))));
        const a = forms[i];
        const b = forms[(i + 1) % count];
        const spin = Math.PI * 2 * turns * (f.phase - lag) - Math.PI / 2;
        const scale = R * (1 - 0.9 * depth * (layers > 1 ? (layers - 1) / layers : 0));
        const pts: number[] = [];
        for (let k = 0; k < SAMPLES; k++) {
          const ang = (k / SAMPLES) * Math.PI * 2;
          const r = (a(ang) * (1 - mix) + b(ang) * mix) * scale;
          pts.push(cx + Math.cos(ang + spin) * r, cy + Math.sin(ang + spin) * r);
        }
        const color = f.ramp(depth);
        if (outline) s.poly(pts, { stroke: color, width: Number(p.lineWidth) * s.unit, join: 'round' }, true);
        else s.poly(pts, { fill: color }, true);
      }
    },
  }),
];
