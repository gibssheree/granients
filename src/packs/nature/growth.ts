import { defineParticles, type ParticleCtx } from '@/engine/particles';

/**
 * Differential growth: a closed loop of living tissue that keeps adding cells. Neighbours along the
 * loop hold together like springs and smooth out kinks, every cell pushes away any other part of the
 * loop that comes too close, and cells divide wherever the tissue is stretched and here and there at
 * random. With more and more length to fit into the same space, the loop buckles into folds and
 * frills, like a lettuce leaf, a brain coral or the gills of a mushroom. A fading trail keeps the
 * ghost of earlier stages. Starts again each loop.
 */

const MAXN = 3000;

interface Growth {
  n: number;
  /** Spatial hash: head of each cell, and the next node in the same cell. */
  head: Int32Array;
  link: Int32Array;
  cols: number;
  rows: number;
  fx: Float32Array;
  fy: Float32Array;
}

function growthOf(ctx: ParticleCtx): Growth {
  let g = ctx.state.growth as Growth | undefined;
  if (!g) {
    const cell = 0.02;
    const cols = Math.ceil(ctx.aspect / cell) + 1;
    const rows = Math.ceil(1 / cell) + 1;
    g = { n: 0, head: new Int32Array(cols * rows), link: new Int32Array(MAXN), cols, rows, fx: new Float32Array(MAXN), fy: new Float32Array(MAXN) };
    ctx.state.growth = g;
  }
  return g;
}

export const generators = [
  defineParticles({
    id: 'nature.growth',
    name: 'Differential growth',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#3b1d5e', '#a23b72', '#f18f6b', '#ffd59e'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0d0a12' },
      seeds: { type: 'int', label: 'Starting loops', group: 'shape', default: 1, min: 1, max: 4, rand: [1, 3], animatable: false },
      growth: { type: 'float', label: 'Growth rate', group: 'motion', default: 1, min: 0.3, max: 2, rand: [0.7, 1.4] },
      spacing: { type: 'float', label: 'Fold size', group: 'shape', hint: 'How far apart neighbouring folds stay.', default: 1.3, min: 0.6, max: 2, rand: [1, 1.6] },
      smooth: { type: 'float', label: 'Smoothness', group: 'distort', hint: 'Stiff, rounded folds at 1; crinkled at 0.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      line: { type: 'float', label: 'Line weight', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.8, 1.6] },
      trail: { type: 'float', label: 'Growth rings', group: 'texture', hint: 'How long earlier outlines stay visible.', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
    },
    count: () => MAXN,
    warmup: 120,
    look: (p) => {
      const t = Number(p.trail);
      return { trail: t <= 0 ? 0 : 0.9 + 0.095 * t, blend: 'normal', sprite: 'soft', background: String(p.background) };
    },
    init(ctx, i) {
      const { p, aspect, params, rng } = ctx;
      const g = growthOf(ctx);
      p.alpha[i] = 0;
      p.size[i] = 0;
      p.c[i] = 0;
      const seeds = Number(params.seeds);
      const per = 36;
      if (i < seeds * per) {
        // Small starting rings, spread out across the middle.
        const k = Math.floor(i / per);
        const j = i % per;
        if (j === 0) {
          const a = (k / seeds) * Math.PI * 2 + rng.range(0, 0.5);
          const spread = seeds > 1 ? 0.22 : 0;
          ctx.state[`cx${k}`] = aspect / 2 + Math.cos(a) * spread * aspect * 0.5;
          ctx.state[`cy${k}`] = 0.5 + Math.sin(a) * spread;
        }
        const cx = ctx.state[`cx${k}`] as number;
        const cy = ctx.state[`cy${k}`] as number;
        const ang = (j / per) * Math.PI * 2;
        const r = 0.035;
        p.x[i] = cx + Math.cos(ang) * r;
        p.y[i] = cy + Math.sin(ang) * r;
        p.a[i] = k * per + ((j + 1) % per);
        p.b[i] = k * per + ((j + per - 1) % per);
        p.c[i] = 1;
        p.d[i] = 0;
        p.tone[i] = 0;
        g.n = Math.max(g.n, i + 1);
      } else {
        p.x[i] = -1;
        p.y[i] = -1;
      }
    },
    update(ctx) {
      const { p, aspect, params, rng } = ctx;
      const g = growthOf(ctx);
      const n = g.n;
      const sp = Number(params.spacing);
      const R = 0.016 * sp;           // repulsion reach
      const L = 0.006 * sp;           // rest length between neighbours
      const smooth = Number(params.smooth);
      const cell = 0.02;
      // Spatial hash of every node.
      g.head.fill(-1);
      for (let i = 0; i < n; i++) {
        const cx = Math.min(g.cols - 1, Math.max(0, Math.floor(p.x[i] / cell)));
        const cy = Math.min(g.rows - 1, Math.max(0, Math.floor(p.y[i] / cell)));
        const k = cy * g.cols + cx;
        g.link[i] = g.head[k];
        g.head[k] = i;
      }
      const fx = g.fx;
      const fy = g.fy;
      const reach = Math.ceil(R / cell);
      for (let i = 0; i < n; i++) {
        let ax = 0;
        let ay = 0;
        const nx = p.a[i];
        const pv = p.b[i];
        // Springs to both neighbours.
        for (const j of [nx, pv]) {
          const dx = p.x[j] - p.x[i];
          const dy = p.y[j] - p.y[i];
          const d = Math.hypot(dx, dy) + 1e-9;
          const f = (d - L) / d;
          ax += dx * f * 0.5;
          ay += dy * f * 0.5;
        }
        // Straighten toward the midpoint of the neighbours.
        ax += ((p.x[nx] + p.x[pv]) * 0.5 - p.x[i]) * (0.1 + 0.4 * smooth);
        ay += ((p.y[nx] + p.y[pv]) * 0.5 - p.y[i]) * (0.1 + 0.4 * smooth);
        // Push away from every other part of the loop that comes near.
        const cx = Math.floor(p.x[i] / cell);
        const cy = Math.floor(p.y[i] / cell);
        for (let yy = cy - reach; yy <= cy + reach; yy++) {
          if (yy < 0 || yy >= g.rows) continue;
          for (let xx = cx - reach; xx <= cx + reach; xx++) {
            if (xx < 0 || xx >= g.cols) continue;
            for (let j = g.head[yy * g.cols + xx]; j >= 0; j = g.link[j]) {
              if (j === i || j === nx || j === pv) continue;
              const dx = p.x[i] - p.x[j];
              const dy = p.y[i] - p.y[j];
              const d2 = dx * dx + dy * dy;
              if (d2 >= R * R || d2 < 1e-12) continue;
              const d = Math.sqrt(d2);
              const f = ((R - d) / R) * 0.5;
              ax += (dx / d) * f * R;
              ay += (dy / d) * f * R;
            }
          }
        }
        // Stay inside the frame, with a margin.
        const m = 0.06;
        if (p.x[i] < m) ax += (m - p.x[i]) * 0.2;
        if (p.x[i] > aspect - m) ax -= (p.x[i] - aspect + m) * 0.2;
        if (p.y[i] < m) ay += (m - p.y[i]) * 0.2;
        if (p.y[i] > 1 - m) ay -= (p.y[i] - 1 + m) * 0.2;
        fx[i] = ax;
        fy[i] = ay;
      }
      // Move, but never further than a fraction of a link in one step, so the loop cannot fly apart.
      const maxMove = L * 0.35;
      for (let i = 0; i < n; i++) {
        let dx = fx[i];
        let dy = fy[i];
        const m = Math.hypot(dx, dy);
        if (m > maxMove) {
          dx *= maxMove / m;
          dy *= maxMove / m;
        }
        p.x[i] = Math.min(aspect, Math.max(0, p.x[i] + dx));
        p.y[i] = Math.min(1, Math.max(0, p.y[i] + dy));
      }
      // Growth: divide stretched links, and a few at random, a limited number per step.
      const rate = 0.004 * Number(params.growth);
      let count = g.n;
      let budget = Math.max(1, Math.ceil(n * 0.01 * Number(params.growth)));
      const start = Math.floor(rng.next() * n);
      for (let k = 0; k < n && count < MAXN && budget > 0; k++) {
        const i = (start + k) % n;
        const j = p.a[i];
        const d = Math.hypot(p.x[j] - p.x[i], p.y[j] - p.y[i]);
        if (d > L * 1.5 || rng.next() < rate) {
          budget--;
          const m = count++;
          p.x[m] = (p.x[i] + p.x[j]) * 0.5 + (rng.next() - 0.5) * L * 0.1;
          p.y[m] = (p.y[i] + p.y[j]) * 0.5 + (rng.next() - 0.5) * L * 0.1;
          p.a[m] = j;
          p.b[m] = i;
          p.a[i] = m;
          p.b[j] = m;
          p.c[m] = 1;
          p.d[m] = ctx.time;
        }
      }
      g.n = count;
    },
    lines(ctx) {
      const { p, params } = ctx;
      const g = growthOf(ctx);
      const w = 0.0022 * Number(params.line);
      const span = Math.max(ctx.time, 1e-3);
      for (let i = 0; i < g.n; i++) {
        const j = p.a[i];
        // Colour by age: the oldest tissue is the deepest colour, the newest the lightest.
        const tone = 0.15 + 0.85 * Math.min(1, p.d[i] / span);
        ctx.line(p.x[i], p.y[i], p.x[j], p.y[j], w, tone, 1);
      }
    },
  }),
];
