import { FlowGrid, defineParticles, wrap, type ParticleCtx } from '@/engine/particles';
import { GLOW_MOODS, SpatialGrid, TAU, clamp, keepFor, latticeDims, smoothstep, spreadPoints } from './util';

/* --------------------------------------------------------- vector field */

interface FieldCentre {
  bx: number;
  by: number;
  ax: number;
  ay: number;
  wx: number;
  wy: number;
  px: number;
  py: number;
  sign: number;
}

/** Four slowly circling centres: whirlpools, or springs and drains, depending on the field. Cached per reset. */
function fieldCentres(ctx: ParticleCtx): { list: FieldCentre[]; pos: Float32Array } {
  let list = ctx.state.centres as FieldCentre[] | undefined;
  if (!list) {
    const { rng, aspect } = ctx;
    list = spreadPoints(rng.next, 4, aspect * 0.18, 0.2, aspect * 0.82, 0.8).map(([bx, by], k) => ({
      bx,
      by,
      ax: rng.range(0.08, 0.16),
      ay: rng.range(0.06, 0.13),
      wx: rng.range(0.16, 0.3) * (rng.chance(0.5) ? 1 : -1),
      wy: rng.range(0.16, 0.3),
      px: rng.next() * TAU,
      py: rng.next() * TAU,
      sign: k % 2 === 0 ? 1 : -1,
    }));
    ctx.state.centres = list;
  }
  const pos = (ctx.state.centrePos ??= new Float32Array(8)) as Float32Array;
  const t = ctx.time * Number(ctx.params.speed);
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    pos[k * 2] = c.bx + c.ax * Math.sin(t * c.wx + c.px);
    pos[k * 2 + 1] = c.by + c.ay * Math.sin(t * c.wy + c.py);
  }
  return { list, pos };
}

/** The field at a point. Strong places come out with a length near 1. */
function fieldAt(ctx: ParticleCtx, kind: unknown, list: FieldCentre[], pos: Float32Array, x: number, y: number, out: [number, number]) {
  if (kind === 'wind') {
    const z = ctx.time * 0.12 * Number(ctx.params.speed);
    const angle = ctx.noise.n3(x * 1.3, y * 1.3, z) * TAU * 1.1;
    const strength = 0.6 + 0.75 * ctx.noise.n3(x * 1.1 + 7.3, y * 1.1 + 3.1, z * 0.8 + 4);
    out[0] = Math.cos(angle) * strength;
    out[1] = Math.sin(angle) * strength;
    return;
  }
  let vx = 0;
  let vy = 0;
  const core = 0.02;
  for (let k = 0; k < list.length; k++) {
    const dx = x - pos[k * 2];
    const dy = y - pos[k * 2 + 1];
    const w = (0.24 * list[k].sign) / (dx * dx + dy * dy + core);
    if (kind === 'poles') {
      vx += dx * w;
      vy += dy * w;
    } else {
      vx -= dy * w;
      vy += dx * w;
    }
  }
  out[0] = vx;
  out[1] = vy;
}

/* --------------------------------------------------------------- springs */

interface Cloth {
  key: string;
  cols: number;
  rows: number;
  fx: Float32Array;
  fy: Float32Array;
  pinned: Uint8Array;
  restX: number;
  restY: number;
  gust: number;
  gx: number;
  gy: number;
  gdx: number;
  gdy: number;
}

function clothDims(ctx: ParticleCtx): { cols: number; rows: number } {
  const cols = clamp(Math.round(Number(ctx.params.cols)), 2, 80);
  const rows = clamp(Math.round(Number(ctx.params.rows)), 2, 60);
  return { cols, rows };
}

/** Where the net hangs: left edge, top edge, and the gaps between neighbours when it is laid out flat. */
function clothLayout(ctx: ParticleCtx, cols: number, rows: number) {
  const width = ctx.aspect * 0.84;
  return { left: (ctx.aspect - width) * 0.5, top: 0.1, stepX: width / (cols - 1), stepY: 0.58 / (rows - 1) };
}

function clothState(ctx: ParticleCtx): Cloth {
  const { cols, rows } = clothDims(ctx);
  const chains = ctx.params.weave === 'chains';
  const pins = clamp(Math.round(Number(ctx.params.pins)), 2, cols);
  const slack = Number(ctx.params.slack);
  const key = `${cols}|${rows}|${chains}|${pins}|${slack}`;
  let cloth = ctx.state.cloth as Cloth | undefined;
  if (cloth && cloth.key === key) return cloth;
  const { stepX, stepY } = clothLayout(ctx, cols, rows);
  const pinned = new Uint8Array(cols);
  if (chains) pinned.fill(1);
  else for (let k = 0; k < pins; k++) pinned[Math.round((k * (cols - 1)) / (pins - 1))] = 1;
  cloth = {
    key,
    cols,
    rows,
    fx: cloth?.fx.length === cols * rows ? cloth.fx : new Float32Array(cols * rows),
    fy: cloth?.fy.length === cols * rows ? cloth.fy : new Float32Array(cols * rows),
    pinned,
    // A little spare length between the pins lets the top edge hang in swags.
    restX: stepX * (1 + 0.3 * slack),
    restY: stepY,
    gust: cloth?.gust ?? -1,
    gx: cloth?.gx ?? 0,
    gy: cloth?.gy ?? 0,
    gdx: cloth?.gdx ?? 0,
    gdy: cloth?.gdy ?? 0,
  };
  ctx.state.cloth = cloth;
  return cloth;
}

export const generators = [
  /* Plexus: drifting nodes, joined by a line whenever two come close. */
  defineParticles({
    id: 'particles.network',
    name: 'Particle network',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#22d3ee', '#5b8cff', '#a855f7', '#ff4fa8'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#060913' },
      colorBy: {
        type: 'select',
        label: 'Colour by',
        group: 'color',
        default: 'position',
        options: [
          { value: 'position', label: 'Position' },
          { value: 'links', label: 'Number of links' },
          { value: 'random', label: 'Random' },
        ],
        rand: ['position', 'links', 'random'],
      },
      lineGlow: { type: 'float', label: 'Line brightness', group: 'light', default: 0.65, min: 0, max: 1, rand: [0.5, 0.85] },
      reach: { type: 'float', label: 'Link distance', group: 'shape', hint: 'Nodes closer than this are joined.', default: 0.17, min: 0.05, max: 0.35, rand: [0.14, 0.2] },
      weight: { type: 'float', label: 'Line weight', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      size: { type: 'float', label: 'Node size', group: 'shape', default: 1, min: 0, max: 4, rand: [0.7, 1.5] },
      speed: { type: 'float', label: 'Drift', group: 'motion', default: 1, min: 0, max: 4, rand: [0.6, 1.6] },
      count: { type: 'int', label: 'Nodes', group: 'render', default: 170, min: 20, max: 600, rand: [130, 220], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 2,
    look: (p) => ({ trail: 0, blend: 'add', sprite: 'glow', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      p.x[i] = rng.range(-0.2, aspect + 0.2);
      p.y[i] = rng.range(-0.2, 1.2);
      p.a[i] = rng.next() * TAU; // heading
      p.b[i] = rng.range(-0.25, 0.25); // how fast the heading turns
      p.c[i] = rng.next();
      p.d[i] = rng.range(0.5, 1.5); // own pace
    },
    update(ctx) {
      const { p, params, aspect, dt } = ctx;
      const speed = 0.028 * Number(params.speed);
      const margin = Number(params.reach) + 0.03;
      for (let i = 0; i < p.count; i++) {
        p.a[i] += p.b[i] * dt * Number(params.speed);
        p.x[i] += Math.cos(p.a[i]) * speed * p.d[i] * dt;
        p.y[i] += Math.sin(p.a[i]) * speed * p.d[i] * dt;
        // Wrap far enough outside the frame that a node never jumps while one of its links is in view.
        wrap(p, i, aspect, margin);
      }
    },
    lines(ctx) {
      const { p, params, aspect, state } = ctx;
      const n = p.count;
      const reach = Math.max(0.02, Number(params.reach));
      const reach2 = reach * reach;
      const margin = reach + 0.05;
      const key = `${n}|${reach}`;
      if (state.gridKey !== key) {
        state.grid = new SpatialGrid(-margin, -margin, aspect + 2 * margin, 1 + 2 * margin, reach, n);
        state.degree = new Uint16Array(n);
        state.gridKey = key;
      }
      const grid = state.grid as SpatialGrid;
      const degree = state.degree as Uint16Array;
      degree.fill(0);
      grid.build(p.x, p.y, n);
      const { start, items, cols, rows } = grid;
      const colorBy = params.colorBy;
      const glow = Number(params.lineGlow);
      const width = 0.0017 * Number(params.weight);
      // Colour comes from position (or is fixed), so it is known before the links are found.
      for (let i = 0; i < n; i++) p.tone[i] = colorBy === 'random' ? p.c[i] : clamp((p.x[i] / aspect) * 0.75 + p.y[i] * 0.25, 0, 1);
      let budget = 9000;
      for (let i = 0; i < n && budget > 0; i++) {
        const gx = grid.cx(p.x[i]);
        const gy = grid.cy(p.y[i]);
        for (let oy = -1; oy <= 1; oy++) {
          const cy = gy + oy;
          if (cy < 0 || cy >= rows) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const cx = gx + ox;
            if (cx < 0 || cx >= cols) continue;
            const cell = cy * cols + cx;
            for (let s = start[cell]; s < start[cell + 1]; s++) {
              const j = items[s];
              // Each pair once.
              if (j <= i) continue;
              const dx = p.x[j] - p.x[i];
              const dy = p.y[j] - p.y[i];
              const d2 = dx * dx + dy * dy;
              if (d2 >= reach2) continue;
              degree[i]++;
              degree[j]++;
              const near = 1 - Math.sqrt(d2) / reach;
              const alpha = glow * near * Math.sqrt(near);
              const tone = (p.tone[i] + p.tone[j]) * 0.5;
              // A thin bright core inside a wide faint one, so links stay visible at any output size.
              ctx.line(p.x[i], p.y[i], p.x[j], p.y[j], width * 3.4, tone, alpha * 0.2);
              ctx.line(p.x[i], p.y[i], p.x[j], p.y[j], width, tone, alpha * 0.85);
              budget--;
            }
          }
        }
      }
      // Busy nodes are bigger and brighter.
      const size = 0.0052 * Number(params.size);
      for (let i = 0; i < n; i++) {
        const busy = Math.min(1, degree[i] / 9);
        if (colorBy === 'links') p.tone[i] = busy;
        p.size[i] = size * (0.75 + 0.5 * p.c[i]) * (0.8 + 1.1 * busy);
        p.alpha[i] = 0.5 + 0.5 * busy;
      }
    },
  }),

  /* A regular lattice of dots. A travelling field pulls them toward its crests and swells them there. */
  defineParticles({
    id: 'particles.lattice',
    name: 'Breathing dot lattice',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#27338f', '#3f6bff', '#22d3ee', '#f9f871', '#ff7a59'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07070d' },
      pattern: {
        type: 'select',
        label: 'Arrangement',
        group: 'shape',
        default: 'hex',
        options: [
          { value: 'hex', label: 'Honeycomb' },
          { value: 'square', label: 'Square grid' },
        ],
        rand: ['hex', 'square'],
      },
      scale: { type: 'float', label: 'Wave size', group: 'shape', hint: 'Small values give broad swells, large values many small ones.', default: 1.7, min: 0.5, max: 5, rand: [1.2, 2.4] },
      size: { type: 'float', label: 'Dot size', group: 'shape', default: 1, min: 0.3, max: 1.6, rand: [0.85, 1.15] },
      breathe: { type: 'float', label: 'Size change', group: 'distort', hint: 'How much dots shrink in the troughs.', default: 0.82, min: 0, max: 1, rand: [0.6, 0.95] },
      push: { type: 'float', label: 'Displacement', group: 'distort', hint: 'How far dots are pulled toward the crests.', default: 1, min: 0, max: 2.5, rand: [0.6, 1.5] },
      speed: { type: 'float', label: 'Wave speed', group: 'motion', default: 1, min: 0, max: 4, rand: [0.6, 1.5] },
      direction: { type: 'angle', label: 'Travel direction', group: 'motion', default: 25, rand: [-180, 180] },
      count: { type: 'int', label: 'Dots', group: 'render', default: 2600, min: 200, max: 14000, rand: [1800, 3600], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 2,
    look: (p) => ({ trail: 0, blend: 'normal', sprite: 'hard', background: String(p.background) }),
    init(ctx, i) {
      ctx.p.x[i] = -1;
      ctx.p.y[i] = -1;
      ctx.p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, time, noise, state } = ctx;
      // Two coarse grids: the field's height, and which way is uphill.
      const height = (state.height ??= new FlowGrid(aspect, 22)) as FlowGrid;
      const slope = (state.slope ??= new FlowGrid(aspect, 22)) as FlowGrid;
      if (ctx.step % 2 === 1 || !state.filled) {
        const scale = Number(params.scale);
        const direction = (Number(params.direction) * Math.PI) / 180;
        const travel = time * 0.09 * Number(params.speed);
        const ox = -Math.cos(direction) * travel;
        const oy = -Math.sin(direction) * travel;
        const z = time * 0.05 * Number(params.speed);
        const e = 0.02;
        const f = (x: number, y: number) => noise.n3((x + ox) * scale, (y + oy) * scale, z);
        height.fill((x, y, out) => {
          out[0] = f(x, y);
        });
        slope.fill((x, y, out) => {
          out[0] = (f(x + e, y) - f(x - e, y)) / (2 * e);
          out[1] = (f(x, y + e) - f(x, y - e)) / (2 * e);
        });
        state.filled = true;
      }
      const { cols, rows } = latticeDims(p.count, aspect);
      const hex = params.pattern === 'hex';
      const gap = Math.min(aspect / cols, 1 / rows);
      const radius = gap * 0.47 * Number(params.size);
      const breathe = Number(params.breathe);
      const push = gap * 0.42 * Number(params.push);
      const limit = gap * 0.85;
      const used = cols * rows;
      const h: [number, number] = [0, 0];
      const s: [number, number] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        if (i >= used) {
          p.alpha[i] = 0;
          continue;
        }
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = ((col + 0.5 + (hex ? (row % 2 === 0 ? -0.25 : 0.25) : 0)) / cols) * aspect;
        const y = (row + 0.5) / rows;
        height.sample(x, y, h);
        slope.sample(x, y, s);
        const level = clamp(0.5 + h[0] * 0.95, 0, 1);
        let dx = s[0] * push;
        let dy = s[1] * push;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > limit) {
          dx *= limit / d;
          dy *= limit / d;
        }
        p.x[i] = x + dx;
        p.y[i] = y + dy;
        p.size[i] = radius * (1 - breathe + breathe * level * (0.4 + 0.6 * level)) + gap * 0.03;
        p.tone[i] = level;
        p.alpha[i] = 1;
      }
    },
  }),

  /* Rows of beads on a rolling surface seen in perspective, fading toward the horizon. */
  defineParticles({
    id: 'particles.waves',
    name: 'Wave of particles',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#1e2a8a', '#3b6cff', '#27d3f5', '#b8fff0', '#ffffff'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#050814' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.7, min: 0.05, max: 1, rand: [0.55, 0.85] },
      height: { type: 'float', label: 'Wave height', group: 'shape', default: 1, min: 0, max: 2.5, rand: [0.7, 1.4] },
      length: { type: 'float', label: 'Wave length', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      chop: { type: 'float', label: 'Cross waves', group: 'distort', hint: 'A second set of waves running across the first.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
      horizon: { type: 'float', label: 'Horizon', group: 'shape', hint: 'How far down the frame the surface ends.', default: 0.14, min: 0, max: 0.5, rand: [0.08, 0.24] },
      size: { type: 'float', label: 'Dot size', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.8, 1.3] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 4, rand: [0.6, 1.5] },
      rows: { type: 'int', label: 'Rows', group: 'render', default: 46, min: 8, max: 90, rand: [38, 56], animatable: false },
      cols: { type: 'int', label: 'Dots per row', group: 'render', default: 96, min: 16, max: 180, rand: [80, 116], animatable: false },
    },
    count: (p) => Math.round(Number(p.rows)) * Math.round(Number(p.cols)),
    warmup: 2,
    look: (p) => ({ trail: 0, blend: 'add', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      ctx.p.x[i] = -1;
      ctx.p.y[i] = -1;
      ctx.p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, time } = ctx;
      const rows = Math.max(2, Math.round(Number(params.rows)));
      const cols = Math.max(2, Math.round(Number(params.cols)));
      const horizon = Number(params.horizon);
      // The nearest row sits just below the bottom edge; rows get closer together toward the horizon.
      const drop = 1.07 - horizon;
      const far = 9;
      const amp = 0.1 * Number(params.height);
      const k = TAU / (1.25 * Number(params.length));
      const w = time * 0.9 * Number(params.speed);
      const chop = Number(params.chop);
      const total = 1 + 0.55 * chop + 0.22;
      const size = 0.0105 * Number(params.size);
      const brightness = Number(params.brightness);
      const span = aspect * 1.1;
      for (let i = 0; i < p.count; i++) {
        const row = Math.floor(i / cols);
        if (row >= rows) {
          p.alpha[i] = 0;
          continue;
        }
        const col = i % cols;
        const depth = row / (rows - 1);
        const z = Math.pow(far, depth);
        // Every other row is shifted half a step, so the beads never line up in columns.
        const u = (col + (row % 2 === 0 ? 0.25 : 0.75)) / cols - 0.5;
        const wx = u * span * z;
        const lift =
          Math.sin(k * (z * 0.92 + wx * 0.39) + w) + chop * 0.55 * Math.sin(k * 1.7 * (wx * 0.8 - z * 0.6) + w * 1.3) + 0.22 * Math.sin(k * 2.9 * (wx * 0.3 + z) + w * 2.1);
        const level = 0.5 + (0.5 * lift) / total;
        p.x[i] = aspect * 0.5 + u * span;
        p.y[i] = horizon + (drop - amp * lift) / z;
        p.tone[i] = level;
        p.size[i] = (size * (0.6 + 0.7 * level)) / Math.pow(z, 0.72);
        // Fade into the distance, and brighten the crests.
        p.alpha[i] = brightness * (1 - smoothstep(0.55, 1, depth)) * (0.3 + 0.7 * level * level);
      }
    },
  }),

  /* A textbook picture of a field: an arrow at every grid point, plus a few tracers carried along by it. */
  defineParticles({
    id: 'particles.vectors',
    name: 'Vector field arrows',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#3b4cc0', '#5fa8ff', '#9ff0d0', '#ffd166', '#ff5a5f'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#080a10' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.7, min: 0.05, max: 1, rand: [0.55, 0.85] },
      field: {
        type: 'select',
        label: 'Field',
        group: 'shape',
        default: 'swirls',
        options: [
          { value: 'swirls', label: 'Whirlpools' },
          { value: 'poles', label: 'Springs and drains' },
          { value: 'wind', label: 'Wind' },
        ],
        rand: ['swirls', 'poles', 'wind'],
      },
      rows: { type: 'int', label: 'Grid rows', group: 'shape', default: 17, min: 6, max: 40, rand: [14, 21] },
      length: { type: 'float', label: 'Arrow length', group: 'shape', default: 0.92, min: 0.3, max: 1.6, rand: [0.8, 1.05] },
      weight: { type: 'float', label: 'Line weight', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.85, 1.3] },
      heads: { type: 'bool', label: 'Arrow heads', group: 'shape', default: true, rand: 0.75 },
      tail: { type: 'float', label: 'Tracer tails', group: 'texture', default: 0.6, min: 0.05, max: 1, rand: [0.4, 0.8] },
      speed: { type: 'float', label: 'Field change', group: 'motion', hint: 'How quickly the field itself shifts.', default: 1, min: 0, max: 4, rand: [0.6, 1.5] },
      flow: { type: 'float', label: 'Tracer speed', group: 'motion', default: 1, min: 0.1, max: 3, rand: [0.7, 1.4] },
      tracers: { type: 'int', label: 'Tracers', group: 'render', hint: 'Bright points that ride the field.', default: 260, min: 0, max: 3000, rand: [160, 420], animatable: false },
    },
    count: (p) => Math.max(1, Number(p.tracers)),
    warmup: 120,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.86, 0.975), blend: 'add', sprite: 'soft', streak: 1 / 100, background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      p.x[i] = rng.range(0, aspect);
      p.y[i] = rng.range(0, 1);
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.life[i] = rng.range(2, 5);
      p.a[i] = rng.range(0.75, 1.3);
      p.alpha[i] = 0;
      p.age[i] = rng.next() * p.life[i];
    },
    update(ctx) {
      const { p, params, aspect, dt } = ctx;
      const { list, pos } = fieldCentres(ctx);
      const kind = params.field;
      const flow = 0.2 * Number(params.flow);
      const visible = Number(params.tracers) >= 1 ? Number(params.brightness) * 0.5 : 0;
      const v: [number, number] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        fieldAt(ctx, kind, list, pos, p.x[i], p.y[i], v);
        const m = Math.sqrt(v[0] * v[0] + v[1] * v[1]);
        // Slow the fastest places down so tracers do not shoot through the middle of a whirlpool.
        const ease = flow / (1 + 0.55 * m);
        p.vx[i] = v[0] * ease;
        p.vy[i] = v[1] * ease;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const t = p.age[i] / p.life[i];
        if (t >= 1 || p.x[i] < -0.03 || p.x[i] > aspect + 0.03 || p.y[i] < -0.03 || p.y[i] > 1.03) {
          ctx.respawn(i);
          continue;
        }
        p.tone[i] = clamp(0.25 + 0.75 * (m / (m + 0.6)), 0, 1);
        p.size[i] = 0.0032 * p.a[i];
        p.alpha[i] = visible * Math.min(1, t * 8) * Math.min(1, (1 - t) * 4);
      }
    },
    lines(ctx) {
      const { params, aspect } = ctx;
      const { list, pos } = fieldCentres(ctx);
      const kind = params.field;
      const rows = clamp(Math.round(Number(params.rows)), 2, 60);
      const cols = Math.max(2, Math.round(rows * aspect));
      const cell = Math.min(1 / rows, aspect / cols);
      const reach = 0.5 * cell * Number(params.length);
      const width = 0.0036 * Number(params.weight);
      const heads = params.heads === true;
      // Lines are painted every step onto a fading buffer, so each step adds only its share.
      const keep = keepFor(Number(params.tail), 0.86, 0.975);
      const alpha = Number(params.brightness) * (1 - keep) * 1.5;
      const v: [number, number] = [0, 0];
      const c = Math.cos(0.5);
      const s = Math.sin(0.5);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const x = ((i + 0.5) / cols) * aspect;
          const y = (j + 0.5) / rows;
          fieldAt(ctx, kind, list, pos, x, y, v);
          const m = Math.sqrt(v[0] * v[0] + v[1] * v[1]) + 1e-6;
          const strength = m / (m + 0.6);
          const ux = v[0] / m;
          const uy = v[1] / m;
          const h = reach * (0.28 + 0.72 * strength);
          const a = alpha * (0.3 + 0.7 * strength);
          const tx = x + ux * h;
          const ty = y + uy * h;
          ctx.line(x - ux * h, y - uy * h, tx, ty, width, strength, a);
          if (heads) {
            const hl = h * 0.62;
            ctx.line(tx, ty, tx - (ux * c - uy * s) * hl, ty - (uy * c + ux * s) * hl, width, strength, a);
            ctx.line(tx, ty, tx - (ux * c + uy * s) * hl, ty - (uy * c - ux * s) * hl, width, strength, a);
          }
        }
      }
    },
  }),

  /* A net of masses joined by springs, hung from pins. Gusts push it about and it rings until it settles. */
  defineParticles({
    id: 'particles.springs',
    name: 'Spring net',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#3857ff', '#27c7f5', '#b6ffd8', '#ffe066', '#ff5d6c'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07090f' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.75, min: 0.05, max: 1, rand: [0.6, 0.9] },
      weave: {
        type: 'select',
        label: 'Weave',
        group: 'shape',
        default: 'net',
        options: [
          { value: 'net', label: 'Net' },
          { value: 'chains', label: 'Bead chains' },
        ],
        rand: ['net', 'net', 'chains'],
      },
      pins: { type: 'int', label: 'Pins', group: 'shape', hint: 'How many points along the top hold the net up.', default: 5, min: 2, max: 12, rand: [4, 7], when: (p) => p.weave !== 'chains' },
      slack: { type: 'float', label: 'Slack', group: 'shape', hint: 'How loosely the net hangs between its pins.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8], when: (p) => p.weave !== 'chains' },
      weight: { type: 'float', label: 'Line weight', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.8, 1.3] },
      beads: { type: 'float', label: 'Bead size', group: 'shape', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      stiffness: { type: 'float', label: 'Stiffness', group: 'motion', default: 1, min: 0.3, max: 3, rand: [0.7, 1.6] },
      damping: { type: 'float', label: 'Settling', group: 'motion', hint: 'How quickly the bouncing dies away.', default: 1, min: 0.2, max: 3, rand: [0.6, 1.5] },
      gravity: { type: 'float', label: 'Gravity', group: 'motion', default: 1, min: 0, max: 2.5, rand: [0.7, 1.3] },
      gust: { type: 'float', label: 'Gust strength', group: 'motion', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
      interval: { type: 'float', label: 'Time between gusts', group: 'motion', unit: 's', default: 3.2, min: 1, max: 10, rand: [2.4, 4] },
      cols: { type: 'int', label: 'Columns', group: 'render', default: 34, min: 6, max: 60, rand: [28, 40], animatable: false },
      rows: { type: 'int', label: 'Rows', group: 'render', default: 20, min: 4, max: 40, rand: [16, 24], animatable: false },
    },
    count: (p) => Math.round(Number(p.cols)) * Math.round(Number(p.rows)),
    warmup: 300,
    look: (p) => ({ trail: 0, blend: 'add', sprite: 'glow', background: String(p.background) }),
    init(ctx, i) {
      const { p } = ctx;
      const { cols, rows } = clothDims(ctx);
      const { left, top, stepX, stepY } = clothLayout(ctx, cols, rows);
      // Laid out flat; the warm-up lets it drop and settle.
      p.x[i] = left + (i % cols) * stepX;
      p.y[i] = top + Math.floor(i / cols) * stepY;
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, rng, params, aspect, time } = ctx;
      const cloth = clothState(ctx);
      const { cols, rows, fx, fy, pinned, restX, restY } = cloth;
      const n = Math.min(p.count, cols * rows);
      const { left, top, stepX } = clothLayout(ctx, cols, rows);
      const net = params.weave !== 'chains';

      // A new gust on the timetable: somewhere on the net, blowing mostly sideways.
      const interval = Math.max(0.5, Number(params.interval));
      const index = Math.floor(time / interval);
      if (cloth.gust !== index) {
        cloth.gust = index;
        cloth.gx = aspect * rng.range(0.2, 0.8);
        cloth.gy = rng.range(0.3, 0.75);
        const angle = (rng.chance(0.5) ? 0 : Math.PI) + rng.range(-0.5, 0.5);
        cloth.gdx = Math.cos(angle);
        cloth.gdy = Math.sin(angle) * 0.7 - 0.25;
      }
      const since = time - index * interval;
      const blow = since < 0.5 ? Math.sin((since / 0.5) * Math.PI) : 0;
      const gust = 34 * Number(params.gust) * blow * blow;

      const stiff = 26000 * Number(params.stiffness);
      const inner = 14 * Math.sqrt(Number(params.stiffness));
      const g = 2.1 * Number(params.gravity);
      const steps = 8;
      const h = ctx.dt / steps;
      const keep = Math.exp(-1.5 * Number(params.damping) * h);
      const breeze = 0.5 + 0.5 * Number(params.gust);
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i < n; i++) {
          const dx = p.x[i] - cloth.gx;
          const dy = p.y[i] - cloth.gy;
          const local = gust / (1 + (dx * dx + dy * dy) * 22);
          // A light, always-moving breeze keeps the net from ever hanging dead still.
          const air = breeze * 0.55 * Math.sin(time * 0.9 + p.y[i] * 4 - p.x[i] * 2.2) * (0.6 + 0.4 * Math.sin(time * 0.37 + p.x[i] * 3));
          fx[i] = cloth.gdx * local + air;
          fy[i] = g + cloth.gdy * local;
        }
        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            const i = row * cols + col;
            for (let dir = net ? 0 : 1; dir < 2; dir++) {
              if (dir === 0 ? col + 1 >= cols : row + 1 >= rows) continue;
              const j = dir === 0 ? i + 1 : i + cols;
              const dx = p.x[j] - p.x[i];
              const dy = p.y[j] - p.y[i];
              const d = Math.sqrt(dx * dx + dy * dy) + 1e-9;
              const rest = dir === 0 ? restX : restY;
              // Spring pull plus a damper along the spring, which stops the fine jitter.
              const f = (stiff * (d - rest) + (inner * ((p.vx[j] - p.vx[i]) * dx + (p.vy[j] - p.vy[i]) * dy)) / d) / d;
              fx[i] += dx * f;
              fy[i] += dy * f;
              fx[j] -= dx * f;
              fy[j] -= dy * f;
            }
          }
        }
        for (let i = 0; i < n; i++) {
          if (i < cols && pinned[i] === 1) {
            p.x[i] = left + i * stepX;
            p.y[i] = top;
            p.vx[i] = 0;
            p.vy[i] = 0;
            continue;
          }
          p.vx[i] = (p.vx[i] + fx[i] * h) * keep;
          p.vy[i] = (p.vy[i] + fy[i] * h) * keep;
          p.x[i] += p.vx[i] * h;
          p.y[i] += p.vy[i] * h;
        }
      }
    },
    lines(ctx) {
      const { p, params } = ctx;
      const cloth = clothState(ctx);
      const { cols, rows, restX, restY } = cloth;
      const n = Math.min(p.count, cols * rows);
      const net = params.weave !== 'chains';
      const brightness = Number(params.brightness);
      const width = 0.0019 * Number(params.weight);
      const bead = 0.0042 * Number(params.beads);
      for (let i = 0; i < p.count; i++) {
        if (i >= n) {
          p.alpha[i] = 0;
          continue;
        }
        const pace = Math.min(1, Math.sqrt(p.vx[i] * p.vx[i] + p.vy[i] * p.vy[i]) * 2.2);
        p.c[i] = pace;
        p.tone[i] = 0.12 + 0.88 * pace;
        p.size[i] = bead * (1 + 0.8 * pace);
        p.alpha[i] = bead > 0 ? brightness * (0.55 + 0.45 * pace) : 0;
      }
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const i = row * cols + col;
          for (let dir = net ? 0 : 1; dir < 2; dir++) {
            if (dir === 0 ? col + 1 >= cols : row + 1 >= rows) continue;
            const j = dir === 0 ? i + 1 : i + cols;
            const dx = p.x[j] - p.x[i];
            const dy = p.y[j] - p.y[i];
            const strain = Math.sqrt(dx * dx + dy * dy) / (dir === 0 ? restX : restY) - 1;
            // Colour shows how hard each spring is pulled and how fast its ends are moving.
            const tone = clamp(0.1 + Math.max(0, strain) * 1.3 + 0.6 * Math.max(p.c[i], p.c[j]), 0, 1);
            const a = brightness * (0.5 + 0.5 * tone);
            ctx.line(p.x[i], p.y[i], p.x[j], p.y[j], width * 3.2, tone, a * 0.22);
            ctx.line(p.x[i], p.y[i], p.x[j], p.y[j], width, tone, a * 0.9);
          }
        }
      }
    },
  }),
];
