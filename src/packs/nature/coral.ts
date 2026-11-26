import { defineParticles, type ParticleCtx } from '@/engine/particles';

/**
 * Coral grown by diffusion-limited aggregation. Specks of plankton drift and tumble through the
 * water, sinking slowly; when one touches the coral it sticks there and becomes part of it. Tips
 * reach further into the drifting specks than the hollows between them, so they catch more and
 * grow faster, and the coral branches into fans. Colour follows the order things stuck, so the
 * growth rings show, and the finished branches sway gently in the current. Starts again each loop.
 */

const SLOTS = 9000;
const ROWS = 240;

interface CoralState {
  cols: number;
  grid: Int32Array;
  stuck: number;
  top: number;
}

function stateOf(ctx: ParticleCtx): CoralState {
  let s = ctx.state.coral as CoralState | undefined;
  if (!s) {
    const cols = Math.ceil(ctx.aspect * ROWS);
    s = { cols, grid: new Int32Array(cols * ROWS).fill(-1), stuck: 0, top: 1 };
    ctx.state.coral = s;
  }
  return s;
}

const walkersOf = (p: Record<string, unknown>) => Math.round(Number(p.plankton));

function stick(ctx: ParticleCtx, s: CoralState, x: number, y: number) {
  if (s.stuck >= SLOTS) return;
  const { p } = ctx;
  const i = s.stuck++;
  const gx = Math.floor((x / ctx.aspect) * s.cols);
  const gy = Math.floor(y * ROWS);
  if (gx >= 0 && gx < s.cols && gy >= 0 && gy < ROWS) s.grid[gy * s.cols + gx] = i;
  p.a[i] = x;
  p.b[i] = y;
  p.x[i] = x;
  p.y[i] = y;
  p.c[i] = 1;
  p.d[i] = i;
  p.size[i] = (1.7 / ROWS) * Number(ctx.params.thickness);
  p.alpha[i] = 1;
  p.tone[i] = 0.12 + 0.85 * Math.pow(i / SLOTS, 0.6);
  s.top = Math.min(s.top, y);
}

export const generators = [
  defineParticles({
    id: 'nature.coral',
    name: 'Coral',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#7a1f3d', '#d2454f', '#ff8a5c', '#ffc98a', '#fff0d8'], moods: ['warm', 'vivid', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Water', group: 'color', default: '#071c2e' },
      colonies: { type: 'int', label: 'Colonies', group: 'shape', hint: 'How many corals start on the sea floor.', default: 4, min: 1, max: 8, rand: [2, 6], animatable: false },
      plankton: { type: 'int', label: 'Drifting specks', group: 'render', hint: 'More specks make the coral grow faster.', default: 550, min: 200, max: 2000, rand: [400, 800], animatable: false },
      sinking: { type: 'float', label: 'Sinking', group: 'motion', hint: 'How strongly the specks sink: more gives taller, straighter branches.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      current: { type: 'float', label: 'Current', group: 'motion', hint: 'Sideways drift, which leans the coral over.', default: 0.15, min: -1, max: 1, rand: [-0.3, 0.3] },
      stickiness: { type: 'float', label: 'Stickiness', group: 'shape', hint: 'Lower values give denser, bushier coral.', default: 0.8, min: 0.1, max: 1, rand: [0.45, 1] },
      thickness: { type: 'float', label: 'Branch thickness', group: 'shape', default: 1.1, min: 0.6, max: 2.5, rand: [0.9, 1.5] },
      sway: { type: 'float', label: 'Sway', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
    },
    count: (p) => SLOTS + walkersOf(p),
    warmup: 160,
    look: (p) => ({ trail: 0, blend: 'normal', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect, params } = ctx;
      const s = stateOf(ctx);
      if (i < SLOTS) {
        // A slot for a stuck speck, unused until something sticks. The first few are the seeds.
        p.x[i] = -1;
        p.y[i] = -1;
        p.alpha[i] = 0;
        p.size[i] = 0;
        p.c[i] = 0;
        // The seeds: a short foot on the sea floor for each colony, in the first slots.
        const colonies = Number(params.colonies);
        if (i === 0) {
          const xs: number[] = [];
          for (let k = 0; k < colonies; k++) xs.push(aspect * (0.5 + ((k - (colonies - 1) / 2) / Math.max(colonies, 1)) * 0.85 + (rng.next() - 0.5) * 0.08));
          ctx.state.colonyX = xs;
        }
        if (i < colonies * 5) {
          const xs = ctx.state.colonyX as number[];
          stick(ctx, s, xs[Math.floor(i / 5)] + ((i % 5) - 2) / ROWS, 0.97);
        }
        return;
      }
      // A drifting speck, released just above the tallest coral.
      p.x[i] = rng.range(0, aspect);
      p.y[i] = Math.max(0.0, Math.min(s.top, 0.97) - rng.range(0.04, 0.22));
      p.c[i] = 2;
      p.size[i] = 0.0035;
      p.alpha[i] = 0.3;
      p.tone[i] = 0.95;
      p.life[i] = Infinity;
    },
    update(ctx) {
      const { p, rng, aspect, params } = ctx;
      const s = stateOf(ctx);
      const stepLen = 1 / ROWS;
      const sink = Number(params.sinking) * 0.55 * stepLen;
      const drift = Number(params.current) * 0.35 * stepLen;
      const stickiness = Number(params.stickiness);
      const cols = s.cols;
      const grid = s.grid;
      const total = p.count;
      for (let i = SLOTS; i < total; i++) {
        let x = p.x[i];
        let y = p.y[i];
        let done = false;
        for (let k = 0; k < 5 && !done; k++) {
          x += (rng.next() - 0.5) * 2 * stepLen + drift;
          y += (rng.next() - 0.5) * 2 * stepLen + sink;
          if (x < 0) x += aspect;
          else if (x >= aspect) x -= aspect;
          if (y < 0) y = 0;
          if (y > 0.985) {
            done = true;
            ctx.respawn(i);
            break;
          }
          const gx = Math.floor((x / aspect) * cols);
          const gy = Math.floor(y * ROWS);
          if (grid[gy * cols + gx] >= 0) continue;
          // Touching the coral? Check the eight neighbouring cells.
          let touch = false;
          for (let dy = -1; dy <= 1 && !touch; dy++) {
            const yy = gy + dy;
            if (yy < 0 || yy >= ROWS) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = (gx + dx + cols) % cols;
              if (grid[yy * cols + xx] >= 0) {
                touch = true;
                break;
              }
            }
          }
          if (touch && rng.next() < stickiness) {
            stick(ctx, s, x, y);
            done = true;
            ctx.respawn(i);
          }
        }
        if (!done) {
          p.x[i] = x;
          p.y[i] = y;
        }
      }
      // Sway: the coral bends in the current, more toward its tips.
      const sway = Number(params.sway) * 0.012;
      const t = ctx.time;
      for (let i = 0; i < s.stuck; i++) {
        const above = 0.97 - p.b[i];
        p.x[i] = p.a[i] + sway * above * above * 6 * Math.sin(t * 0.9 + p.a[i] * 3.0);
      }
    },
  }),
];
