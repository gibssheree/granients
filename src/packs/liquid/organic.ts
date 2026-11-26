import { defineVector } from '@/engine/vector';

/**
 * A composition of soft, pebble-like shapes in flat colour: a few large ones reaching in from
 * the edges, smaller ones between them, some with echoing outlines, plus a few dot grids as
 * accents. Every shape is a smooth closed curve, so the picture exports as clean SVG.
 */

/** Whole cycles per loop for a rate in cycles per second (0 stays 0, so speed 0 is a still picture). */
const cycles = (rate: number, duration: number) => (rate <= 0 ? 0 : Math.max(1, Math.round(rate * duration)));

interface Wave {
  amp: number;
  phase: number;
  breath: number;
  sway: number;
}

export const generators = [
  defineVector({
    id: 'liquid.organic',
    name: 'Organic shapes',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#e07a5f', '#3d405b', '#81b29a', '#f2cc8f', '#c8553d'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#f4f1de' },
      count: { type: 'int', label: 'Shapes', group: 'shape', default: 8, min: 3, max: 16, rand: [6, 11], animatable: false },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.8, rand: [0.8, 1.25] },
      irregularity: { type: 'float', label: 'Irregularity', group: 'distort', hint: '0 gives circles; higher gives lumpier pebbles.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      outlines: { type: 'int', label: 'Outlined shapes', group: 'texture', hint: 'How many shapes get echoing outlines.', default: 3, min: 0, max: 8, rand: [2, 4], animatable: false },
      accents: { type: 'int', label: 'Dot accents', group: 'texture', default: 2, min: 0, max: 5, rand: [1, 3], animatable: false },
      wobble: { type: 'float', label: 'Wobble', group: 'motion', hint: 'How much the outlines breathe and sway.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    draw(s, f) {
      const p = f.params;
      const { rng } = f;
      const W = s.width;
      const H = s.height;
      const short = Math.min(W, H);
      const count = Number(p.count);
      const size = Number(p.size);
      const irregular = Number(p.irregularity);
      const wobble = Number(p.wobble);
      const speed = Number(p.speed);
      const colors = f.colors;
      s.background(String(p.background));

      // Layout: the first shapes are large and sit on the border; later ones get smaller and move
      // inward. Each new centre is the candidate farthest from the ones already placed.
      const placed: { x: number; y: number; r: number }[] = [];
      const shapes: { x: number; y: number; r: number; color: string; waves: Wave[]; drift: number; driftPhase: number; rate: number }[] = [];
      for (let i = 0; i < count; i++) {
        const t = count > 1 ? i / (count - 1) : 0;
        const r = short * size * (0.34 - 0.24 * Math.sqrt(t)) * rng.range(0.85, 1.15);
        let best = { x: W / 2, y: H / 2 };
        let bestScore = -Infinity;
        for (let k = 0; k < 18; k++) {
          const onEdge = i < 4;
          let x = rng.range(0.08, 0.92) * W;
          let y = rng.range(0.08, 0.92) * H;
          if (onEdge) {
            // Push to one of the four sides, a little outside the frame.
            const side = (i + (k % 2 === 0 ? 0 : 2)) % 4;
            if (side === 0) x = rng.range(-0.04, 0.1) * W;
            else if (side === 1) y = rng.range(-0.06, 0.1) * H;
            else if (side === 2) x = rng.range(0.9, 1.04) * W;
            else y = rng.range(0.9, 1.06) * H;
          }
          let score = Infinity;
          for (const q of placed) score = Math.min(score, Math.hypot(q.x - x, q.y - y) - (q.r + r) * 0.72);
          if (score > bestScore) {
            bestScore = score;
            best = { x, y };
          }
        }
        placed.push({ ...best, r });
        const waves: Wave[] = [];
        for (let m = 2; m <= 5; m++) {
          waves.push({ amp: (irregular * 0.3 * rng.range(0.5, 1)) / (m - 0.9), phase: rng.range(0, Math.PI * 2), breath: rng.range(0, Math.PI * 2), sway: rng.range(0, Math.PI * 2) });
        }
        shapes.push({ ...best, r, color: colors[i % colors.length], waves, drift: rng.range(0.006, 0.02) * short, driftPhase: rng.range(0, Math.PI * 2), rate: rng.range(0.07, 0.14) });
      }

      const SAMPLES = 40;
      const outline = (shape: (typeof shapes)[number], scale: number): number[] => {
        const turn = f.turn(cycles(shape.rate * speed, f.duration));
        const cx = shape.x + shape.drift * wobble * Math.cos(turn + shape.driftPhase);
        const cy = shape.y + shape.drift * wobble * Math.sin(turn + shape.driftPhase);
        const pts: number[] = [];
        for (let k = 0; k < SAMPLES; k++) {
          const a = (k / SAMPLES) * Math.PI * 2;
          let radius = 1;
          shape.waves.forEach((w, j) => {
            const m = j + 2;
            // Each lobe swells and shifts back and forth rather than spinning round the shape.
            const amp = w.amp * (1 + 0.45 * wobble * Math.sin(turn + w.breath));
            radius += amp * Math.cos(m * a + w.phase + 0.5 * wobble * Math.sin(turn + w.sway));
          });
          pts.push(cx + Math.cos(a) * shape.r * radius * scale, cy + Math.sin(a) * shape.r * radius * scale);
        }
        return pts;
      };

      // Which shapes carry echo outlines: spread through the stack, never the very largest.
      const outlined = new Set<number>();
      const wanted = Math.min(Number(p.outlines), Math.max(0, count - 1));
      for (let k = 0; k < wanted; k++) outlined.add(1 + Math.floor(((k + 0.5) * (count - 1)) / wanted));

      shapes.forEach((shape, i) => {
        s.curve(outline(shape, 1), { fill: shape.color }, true);
        if (outlined.has(i)) {
          const stroke = colors[(i + 1) % colors.length];
          for (let k = 1; k <= 3; k++) {
            s.curve(outline(shape, 1 + k * 0.11), { stroke, width: 2.4 * s.unit, opacity: 1 - k * 0.22 }, true);
          }
        }
      });

      // Dot grids: small, regular, and in a colour that is not the one beneath them.
      const dots = Number(p.accents);
      for (let d = 0; d < dots; d++) {
        const cols = rng.int(3, 5);
        const rows = rng.int(3, 4);
        const gap = short * 0.03;
        const x0 = rng.range(0.1, 0.9) * W - ((cols - 1) * gap) / 2;
        const y0 = rng.range(0.12, 0.88) * H - ((rows - 1) * gap) / 2;
        const color = colors[(d * 2 + 1) % colors.length];
        const pulse = f.turn(cycles(0.1 * speed, f.duration), d * 1.7);
        for (let j = 0; j < rows; j++) {
          for (let i = 0; i < cols; i++) {
            const r = short * 0.006 * (1 + 0.25 * wobble * Math.sin(pulse + (i + j) * 0.9));
            s.circle(x0 + i * gap, y0 + j * gap, r, { fill: color });
          }
        }
      }
    },
  }),
];
