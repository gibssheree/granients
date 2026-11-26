import { FlowGrid, defineParticles, type ParticleCtx } from '@/engine/particles';
import { GLOW_MOODS, TAU, clamp, keepFor, latticeDims, spreadPoints } from './util';

/* --------------------------------------------------------- moving points */

/** A point that circles its base position on its own slow clock (a repeller, an attractor, a source). */
interface Mover {
  bx: number;
  by: number;
  ax: number;
  ay: number;
  wx: number;
  wy: number;
  px: number;
  py: number;
}

/** `count` movers spread over the frame. Cached per reset; rebuilt when the count changes. */
function movers(ctx: ParticleCtx, key: string, count: number, inset: number, swing: number): Mover[] {
  const cached = ctx.state[key] as Mover[] | undefined;
  if (cached && cached.length === count) return cached;
  const { rng, aspect } = ctx;
  const pts = spreadPoints(rng.next, count, aspect * inset, inset, aspect * (1 - inset), 1 - inset);
  const list = pts.map(([bx, by]) => ({
    bx,
    by,
    ax: swing * rng.range(0.6, 1.3),
    ay: swing * rng.range(0.5, 1.1),
    wx: rng.range(0.14, 0.34) * (rng.chance(0.5) ? 1 : -1),
    wy: rng.range(0.14, 0.34),
    px: rng.next() * TAU,
    py: rng.next() * TAU,
  }));
  ctx.state[key] = list;
  return list;
}

/** Where every mover is now, as x, y pairs. */
function moverPositions(list: Mover[], time: number, speed: number, out: Float32Array) {
  for (let k = 0; k < list.length; k++) {
    const m = list[k];
    out[k * 2] = m.bx + m.ax * Math.sin(time * m.wx * speed + m.px);
    out[k * 2 + 1] = m.by + m.ay * Math.sin(time * m.wy * speed + m.py);
  }
}

/* ------------------------------------------------------------- magnetism */

/** Pole positions and charges (x, y, q triples). Poles alternate north and south around a slow ring. */
function magneticPoles(ctx: ParticleCtx, out: Float32Array): number {
  const { params, aspect, time } = ctx;
  const n = clamp(Math.round(Number(params.poles)), 2, 6);
  const spread = Number(params.spread);
  const move = Number(params.orbit);
  const rx = spread * aspect * 0.36;
  const ry = spread * (n === 2 ? 0.2 : 0.32);
  const turn = time * 0.07 * move;
  for (let k = 0; k < n; k++) {
    const angle = (k / n) * TAU + (n === 2 ? 0.35 * Math.sin(turn * 2.2) : turn) + 0.22 * Math.sin(time * 0.23 * move + k * 2.1);
    const breathe = 1 + 0.14 * Math.sin(time * 0.31 * move + k * 1.3);
    out[k * 3] = aspect * 0.5 + Math.cos(angle) * rx * breathe;
    out[k * 3 + 1] = 0.5 + Math.sin(angle) * ry * breathe;
    out[k * 3 + 2] = k % 2 === 0 ? 1 : -1;
  }
  return n;
}

/* ------------------------------------------------------------ attraction */

/** Pull of all attractors at a point (softened inverse-square). Returns the squared distance to the nearest. */
function gravityAt(x: number, y: number, pos: Float32Array, n: number, g: number, out: [number, number]): number {
  let ax = 0;
  let ay = 0;
  let nearest = Infinity;
  for (let k = 0; k < n; k++) {
    const dx = pos[k * 2] - x;
    const dy = pos[k * 2 + 1] - y;
    const r2 = dx * dx + dy * dy;
    if (r2 < nearest) nearest = r2;
    const s = r2 + 0.0009;
    const inv = g / (s * Math.sqrt(s));
    ax += dx * inv;
    ay += dy * inv;
  }
  out[0] = ax;
  out[1] = ay;
  return nearest;
}

function attractorPositions(ctx: ParticleCtx): { pos: Float32Array; n: number } {
  const n = clamp(Math.round(Number(ctx.params.attractors)), 1, 5);
  const list = movers(ctx, 'attractors', n, 0.3, n === 1 ? 0.06 : 0.13);
  const pos = (ctx.state.attractorPos ??= new Float32Array(10)) as Float32Array;
  moverPositions(list, ctx.time, Number(ctx.params.speed), pos);
  return { pos, n };
}

export const generators = [
  /* Iron filings: short needles that line up with the field between north and south poles. */
  defineParticles({
    id: 'particles.magnetic',
    name: 'Magnetic filings',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#3b82ff', '#7dd3fc', '#f1f5f9', '#fdba74', '#ef4444'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07080c' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.75] },
      poles: { type: 'int', label: 'Poles', group: 'shape', hint: 'They alternate north and south.', default: 2, min: 2, max: 6, rand: [2, 4], animatable: false },
      spread: { type: 'float', label: 'Pole distance', group: 'shape', default: 0.62, min: 0.2, max: 1, rand: [0.5, 0.78] },
      length: { type: 'float', label: 'Filing length', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.75, 1.5] },
      size: { type: 'float', label: 'Filing thickness', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.8, 1.3] },
      creep: { type: 'float', label: 'Creep', group: 'motion', hint: 'How fast the filings slide along the field, from north to south.', default: 1, min: 0, max: 4, rand: [0.5, 1.8] },
      orbit: { type: 'float', label: 'Pole movement', group: 'motion', default: 1, min: 0, max: 4, rand: [0.6, 1.6] },
      count: { type: 'int', label: 'Filings', group: 'render', default: 7000, min: 1000, max: 20000, rand: [5500, 9000], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 40,
    look: (p) => ({ trail: 0.78, blend: 'add', sprite: 'soft', streak: 1, background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      p.x[i] = rng.range(-0.02, aspect + 0.02);
      p.y[i] = rng.range(-0.02, 1.02);
      p.life[i] = rng.range(2.5, 6);
      p.a[i] = rng.range(0.7, 1.35);
      p.b[i] = (rng.next() - 0.5) * 0.3;
      p.alpha[i] = 0;
      // At the start the filings are at every stage of their lives. (A respawn sets the age back to 0.)
      p.age[i] = rng.next() * p.life[i];
    },
    update(ctx) {
      const { p, params, aspect, dt, state } = ctx;
      const poles = (state.poles ??= new Float32Array(18)) as Float32Array;
      const n = magneticPoles(ctx, poles);
      const creep = 0.04 * Number(params.creep);
      const half = 0.014 * Number(params.length);
      const thick = 0.0022 * Number(params.size);
      const brightness = Number(params.brightness) * 0.62;
      for (let i = 0; i < p.count; i++) {
        const x = p.x[i];
        const y = p.y[i];
        let bx = 0;
        let by = 0;
        let side = 0;
        let nearest = Infinity;
        let sink = false;
        for (let k = 0; k < n; k++) {
          const dx = x - poles[k * 3];
          const dy = y - poles[k * 3 + 1];
          const q = poles[k * 3 + 2];
          const r2 = dx * dx + dy * dy + 1e-5;
          const w = q / r2;
          bx += dx * w;
          by += dy * w;
          side += q / (1 + r2 * 14);
          if (r2 < nearest) {
            nearest = r2;
            sink = q < 0;
          }
        }
        const b = Math.sqrt(bx * bx + by * by);
        const inv = 1 / (b + 1e-6);
        // Every filing sits slightly off the true direction, like real ones do.
        const ux = (bx - by * p.b[i]) * inv;
        const uy = (by + bx * p.b[i]) * inv;
        const strength = b / (b + 2.5);
        p.x[i] = x + ux * creep * dt * (0.4 + strength);
        p.y[i] = y + uy * creep * dt * (0.4 + strength);
        // The sprite is stretched along `v`: here it only says which way the needle points and how long it is.
        const len = half * p.a[i] * (0.55 + 0.6 * strength);
        p.vx[i] = ux * len;
        p.vy[i] = uy * len;
        const t = p.age[i] / p.life[i];
        if (t >= 1 || (sink && nearest < 0.0005) || p.x[i] < -0.03 || p.x[i] > aspect + 0.03 || p.y[i] < -0.03 || p.y[i] > 1.03) {
          ctx.respawn(i);
          continue;
        }
        p.size[i] = thick * p.a[i];
        p.tone[i] = clamp(0.5 + 0.55 * side, 0, 1);
        // Stronger field, brighter filings; nothing right on top of a pole.
        p.alpha[i] = brightness * (0.22 + 0.78 * strength) * Math.min(1, t * 6) * Math.min(1, (1 - t) * 4) * (nearest / (nearest + 0.0012));
      }
    },
  }),

  /* A lattice of dots on springs. The pointer shoves them aside and they wobble back. */
  defineParticles({
    id: 'particles.interactive',
    name: 'Pointer field',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#2b3ea8', '#4cc9f0', '#b8ffea', '#ffe066', '#ff4d8d'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#06070d' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.75] },
      mode: {
        type: 'select',
        label: 'Pointer',
        group: 'shape',
        hint: 'What the pointer does to the dots near it.',
        default: 'push',
        options: [
          { value: 'push', label: 'Pushes away' },
          { value: 'pull', label: 'Pulls in' },
          { value: 'swirl', label: 'Stirs' },
        ],
        rand: ['push', 'push', 'swirl', 'pull'],
      },
      reach: { type: 'float', label: 'Reach', group: 'shape', hint: 'How far from the pointer dots are affected.', default: 0.26, min: 0.05, max: 0.6, rand: [0.2, 0.34] },
      size: { type: 'float', label: 'Dot size', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.8, 1.3] },
      tail: { type: 'float', label: 'Tail', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      force: { type: 'float', label: 'Strength', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.8, 1.5] },
      spring: { type: 'float', label: 'Return speed', group: 'motion', hint: 'How quickly dots go back to their places.', default: 1, min: 0.2, max: 3, rand: [0.6, 1.5] },
      wobble: { type: 'float', label: 'Wobble', group: 'motion', hint: 'How much dots overshoot and ring before they settle.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
      calm: { type: 'float', label: 'Idle sway', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.6] },
      auto: { type: 'bool', label: 'Wander when idle', group: 'motion', hint: 'While nothing points at the artwork (and in exports), an invisible pointer roams around so the picture stays alive.', default: true },
      count: { type: 'int', label: 'Dots', group: 'render', default: 4200, min: 400, max: 16000, rand: [3200, 5400], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 150,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.5, 0.93), blend: 'add', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      const { cols, rows } = latticeDims(p.count, aspect);
      if (i >= cols * rows) {
        // Spare dots that do not fit the lattice stay hidden.
        p.x[i] = -1;
        p.y[i] = -1;
        p.a[i] = -1;
        p.alpha[i] = 0;
        return;
      }
      const col = i % cols;
      const row = Math.floor(i / cols);
      // Honeycomb lattice, stretched a little past the edges so a push never uncovers a bare border.
      const hx = ((col + 0.5 + (row % 2 === 0 ? -0.25 : 0.25)) / cols - 0.5) * 1.07 + 0.5;
      const hy = ((row + 0.5) / rows - 0.5) * 1.07 + 0.5;
      p.a[i] = hx * aspect;
      p.b[i] = hy;
      p.x[i] = p.a[i];
      p.y[i] = p.b[i];
      p.c[i] = rng.next();
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, dt, time } = ctx;
      let px = ctx.pointer[0];
      let py = ctx.pointer[1];
      // The pointer rests exactly on the centre until someone moves it over the artwork.
      const idle = Math.abs(px - aspect * 0.5) < 1e-4 && Math.abs(py - 0.5) < 1e-4;
      if (idle && params.auto === true) {
        px = aspect * (0.5 + 0.3 * Math.sin(time * 0.55 + 0.4));
        py = 0.5 + 0.25 * Math.sin(time * 0.83 + 1.1);
      }
      const reach = Math.max(0.02, Number(params.reach));
      const reach2 = reach * reach;
      const w = 5.5 * Number(params.spring);
      const k = w * w;
      const damp = 2 * (1 - 0.82 * Number(params.wobble)) * w;
      const push = k * reach * 0.55 * Number(params.force);
      const mode = params.mode;
      const calm = 0.006 * Number(params.calm);
      const keep = keepFor(Number(params.tail), 0.5, 0.93);
      const brightness = Number(params.brightness) * (keep > 0 ? Math.min(1, (1 - keep) * 2.6) : 1);
      const size = 0.0034 * Number(params.size) * Math.sqrt(4200 / Math.max(400, p.count));
      for (let i = 0; i < p.count; i++) {
        if (p.a[i] < 0) continue;
        const hx = p.a[i] + calm * Math.sin(time * 0.7 + p.b[i] * 9 + p.a[i] * 4);
        const hy = p.b[i] + calm * Math.cos(time * 0.6 + p.a[i] * 8 - p.b[i] * 3);
        let ax = k * (hx - p.x[i]) - damp * p.vx[i];
        let ay = k * (hy - p.y[i]) - damp * p.vy[i];
        const dx = p.x[i] - px;
        const dy = p.y[i] - py;
        const r2 = dx * dx + dy * dy;
        if (r2 < reach2) {
          const r = Math.sqrt(r2) + 1e-5;
          const fall = 1 - r / reach;
          const f = (fall * fall * push) / r;
          if (mode === 'pull') {
            ax -= dx * f * 0.7;
            ay -= dy * f * 0.7;
          } else if (mode === 'swirl') {
            ax += (-dy + dx * 0.35) * f;
            ay += (dx + dy * 0.35) * f;
          } else {
            ax += dx * f;
            ay += dy * f;
          }
        }
        p.vx[i] += ax * dt;
        p.vy[i] += ay * dt;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const ox = p.x[i] - hx;
        const oy = p.y[i] - hy;
        const moved = Math.min(1, Math.sqrt(ox * ox + oy * oy) / (reach * 0.42));
        const base = 0.05 + 0.2 * p.c[i];
        p.tone[i] = base + (1 - base) * moved;
        p.size[i] = size * (0.85 + 0.3 * p.c[i]) * (1 + 0.8 * moved);
        p.alpha[i] = brightness * (0.5 + 0.5 * moved);
      }
    },
  }),

  /* Free particles driven off by wandering repellers: empty bubbles with bright crowded rims. */
  defineParticles({
    id: 'particles.repel',
    name: 'Repellers',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#1e3a8a', '#2f6bff', '#22d3ee', '#a7f3d0', '#ffffff'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#04060c' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.75] },
      repellers: { type: 'int', label: 'Repellers', group: 'shape', default: 7, min: 1, max: 12, rand: [5, 9], animatable: false },
      range: { type: 'float', label: 'Bubble size', group: 'shape', hint: 'How far each repeller clears the space around it.', default: 1, min: 0.4, max: 2.5, rand: [0.8, 1.3] },
      size: { type: 'float', label: 'Particle size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      tail: { type: 'float', label: 'Tail', group: 'texture', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      force: { type: 'float', label: 'Push strength', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.75, 1.4] },
      speed: { type: 'float', label: 'Repeller speed', group: 'motion', default: 1, min: 0, max: 4, rand: [0.6, 1.6] },
      jitter: { type: 'float', label: 'Restlessness', group: 'motion', hint: 'Random jostling that keeps the rims soft.', default: 1, min: 0, max: 3, rand: [0.5, 1.6] },
      life: { type: 'float', label: 'Lifetime', group: 'motion', unit: 's', default: 4.5, min: 1, max: 10, rand: [3.5, 6] },
      count: { type: 'int', label: 'Particles', group: 'render', default: 8000, min: 1000, max: 20000, rand: [6000, 10000], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 200,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.8, 0.97), blend: 'add', sprite: 'soft', streak: 1 / 100, background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params, aspect } = ctx;
      p.x[i] = rng.range(0, aspect);
      p.y[i] = rng.range(0, 1);
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.life[i] = Number(params.life) * rng.range(0.6, 1.3);
      p.a[i] = rng.range(0.7, 1.4);
      p.alpha[i] = 0;
      p.age[i] = rng.next() * p.life[i];
    },
    update(ctx) {
      const { p, rng, params, aspect, dt, state } = ctx;
      const n = clamp(Math.round(Number(params.repellers)), 1, 12);
      const list = movers(ctx, 'repellers', n, 0.12, 0.13);
      const pos = (state.pos ??= new Float32Array(24)) as Float32Array;
      moverPositions(list, ctx.time, Number(params.speed), pos);
      const range = 0.16 * Number(params.range);
      const invRange2 = 1 / (range * range);
      const force = 0.034 * Number(params.force) * Number(params.range);
      const jitter = 0.05 * Number(params.jitter);
      const size = 0.0024 * Number(params.size);
      const keep = keepFor(Number(params.tail), 0.8, 0.97);
      const brightness = Number(params.brightness) * (keep > 0 ? 0.3 + 2.2 * (1 - keep) : 1);
      for (let i = 0; i < p.count; i++) {
        const x = p.x[i];
        const y = p.y[i];
        let fx = 0;
        let fy = 0;
        for (let k = 0; k < n; k++) {
          const dx = x - pos[k * 2];
          const dy = y - pos[k * 2 + 1];
          const r2 = dx * dx + dy * dy;
          // Strong close up, fading quickly beyond the bubble: that is what piles particles up at the rim.
          const w = 1 / ((r2 + 0.0006) * (1 + r2 * invRange2) * (1 + r2 * invRange2));
          fx += dx * w;
          fy += dy * w;
        }
        p.vx[i] += (fx * force - p.vx[i]) * 0.14 + (rng.next() - 0.5) * jitter;
        p.vy[i] += (fy * force - p.vy[i]) * 0.14 + (rng.next() - 0.5) * jitter;
        p.x[i] = x + p.vx[i] * dt;
        p.y[i] = y + p.vy[i] * dt;
        const t = p.age[i] / p.life[i];
        if (t >= 1 || p.x[i] < -0.03 || p.x[i] > aspect + 0.03 || p.y[i] < -0.03 || p.y[i] > 1.03) {
          ctx.respawn(i);
          continue;
        }
        const pace = Math.min(1, Math.sqrt(p.vx[i] * p.vx[i] + p.vy[i] * p.vy[i]) * 3.2);
        p.tone[i] = Math.sqrt(pace);
        p.size[i] = size * p.a[i];
        p.alpha[i] = brightness * (0.3 + 0.7 * pace) * Math.min(1, t * 8) * Math.min(1, (1 - t) * 3);
      }
    },
  }),

  /* Particles in orbit around wandering attractors, slowly spiralling in and being swallowed. */
  defineParticles({
    id: 'particles.attract',
    name: 'Attractors',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#5b2bff', '#c13fd0', '#ff5c8a', '#ffb86b', '#fff1d0'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#06040c' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.75] },
      attractors: { type: 'int', label: 'Attractors', group: 'shape', default: 3, min: 1, max: 5, rand: [2, 4], animatable: false },
      size: { type: 'float', label: 'Particle size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      tail: { type: 'float', label: 'Tail', group: 'texture', hint: 'Long tails draw each orbit as a line.', default: 0.75, min: 0, max: 1, rand: [0.6, 0.9] },
      gravity: { type: 'float', label: 'Pull strength', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.75, 1.4] },
      spin: { type: 'float', label: 'Sideways speed', group: 'motion', hint: '0: particles fall straight in. 1: they start on round orbits.', default: 0.8, min: 0, max: 1.4, rand: [0.6, 1] },
      drag: { type: 'float', label: 'Inward drift', group: 'motion', hint: 'How quickly orbits decay toward the attractor.', default: 0.5, min: 0, max: 2, rand: [0.25, 0.9] },
      speed: { type: 'float', label: 'Attractor speed', group: 'motion', default: 1, min: 0, max: 4, rand: [0.6, 1.5] },
      count: { type: 'int', label: 'Particles', group: 'render', default: 4500, min: 500, max: 16000, rand: [3500, 6000], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 300,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.88, 0.99), blend: 'add', sprite: 'soft', streak: 1 / 100, background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params, aspect } = ctx;
      const { pos, n } = attractorPositions(ctx);
      p.x[i] = rng.range(-0.05, aspect + 0.05);
      p.y[i] = rng.range(-0.05, 1.05);
      const g: [number, number] = [0, 0];
      const near = Math.sqrt(gravityAt(p.x[i], p.y[i], pos, n, 0.011 * Number(params.gravity), g));
      const pull = Math.sqrt(g[0] * g[0] + g[1] * g[1]) + 1e-6;
      // Start sideways to the pull, at a share of the speed that would hold a round orbit.
      const v = Number(params.spin) * Math.sqrt(pull * near) * rng.range(0.75, 1.1);
      const lean = rng.range(-0.25, 0.25);
      p.vx[i] = ((-g[1] + g[0] * lean) / pull) * v;
      p.vy[i] = ((g[0] + g[1] * lean) / pull) * v;
      p.life[i] = rng.range(7, 16);
      p.a[i] = rng.range(0.7, 1.4);
      p.alpha[i] = 0;
      p.age[i] = rng.next() * p.life[i] * 0.6;
    },
    update(ctx) {
      const { p, params, aspect, dt } = ctx;
      const { pos, n } = attractorPositions(ctx);
      const gravity = 0.011 * Number(params.gravity);
      const keepSpeed = 1 - 0.3 * Number(params.drag) * dt;
      const size = 0.0021 * Number(params.size);
      const keep = keepFor(Number(params.tail), 0.88, 0.99);
      const brightness = Number(params.brightness) * (keep > 0 ? 0.55 : 1);
      const g: [number, number] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        const nearest = gravityAt(p.x[i], p.y[i], pos, n, gravity, g);
        p.vx[i] = (p.vx[i] + g[0] * dt) * keepSpeed;
        p.vy[i] = (p.vy[i] + g[1] * dt) * keepSpeed;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const t = p.age[i] / p.life[i];
        if (t >= 1 || nearest < 0.00016 || p.x[i] < -0.3 || p.x[i] > aspect + 0.3 || p.y[i] < -0.3 || p.y[i] > 1.3) {
          ctx.respawn(i);
          continue;
        }
        const pace = Math.min(1, Math.sqrt(p.vx[i] * p.vx[i] + p.vy[i] * p.vy[i]) * 1.5);
        p.tone[i] = Math.pow(pace, 0.8);
        p.size[i] = size * p.a[i];
        p.alpha[i] = brightness * Math.min(1, t * 12) * Math.min(1, (1 - t) * 4) * (0.45 + 0.55 * pace);
      }
    },
  }),

  /* A spiral galaxy: stars on slightly oval orbits whose long axes turn with radius, so they crowd into arms. */
  defineParticles({
    id: 'particles.vortex',
    name: 'Spiral vortex',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#fff3d6', '#ffc37a', '#ff6f91', '#8b5cf6', '#38bdf8'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#04040b' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.55, min: 0.05, max: 1, rand: [0.42, 0.68] },
      arms: { type: 'int', label: 'Arms', group: 'shape', default: 2, min: 1, max: 6, rand: [2, 4], animatable: false },
      twist: { type: 'float', label: 'Winding', group: 'shape', hint: 'How tightly the arms wrap around the centre.', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
      contrast: { type: 'float', label: 'Arm contrast', group: 'shape', default: 0.6, min: 0, max: 1, rand: [0.45, 0.8] },
      core: { type: 'float', label: 'Core size', group: 'shape', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
      radius: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.4, max: 1.6, rand: [0.9, 1.15] },
      tilt: { type: 'angle', label: 'Tilt', group: 'shape', hint: '0 looks straight down on the disc.', default: 52, rand: [25, 62] },
      rotation: { type: 'angle', label: 'Angle', group: 'shape', default: -18, rand: [-40, 40] },
      size: { type: 'float', label: 'Star size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      speed: { type: 'float', label: 'Spin speed', group: 'motion', hint: 'The centre always turns faster than the rim.', default: 1, min: -3, max: 3, rand: [0.6, 1.5] },
      count: { type: 'int', label: 'Stars', group: 'render', default: 14000, min: 2000, max: 40000, rand: [11000, 17000], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 30,
    look: (p) => ({ trail: 0.72, blend: 'add', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params } = ctx;
      const core = Number(params.core);
      const bulge = rng.chance(0.08 + 0.14 * core);
      const gauss = (rng.next() + rng.next() + rng.next() - 1.5) * 1.15;
      if (bulge) {
        p.a[i] = Math.abs((rng.next() + rng.next() + rng.next() - 1.5) * 1.15) * (0.02 + 0.07 * core);
        p.vy[i] = gauss * (0.012 + 0.03 * core);
      } else {
        // Disc: many stars near the centre, thinning out toward the rim.
        p.a[i] = -0.24 * Math.log(1 - rng.next() * 0.92);
        p.vy[i] = gauss * 0.007;
      }
      p.vx[i] = bulge ? 1 : 0;
      p.b[i] = rng.next() * TAU;
      p.c[i] = rng.next();
      p.d[i] = Math.log(p.a[i] / 0.04 + 1);
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, time } = ctx;
      const m = clamp(Math.round(Number(params.arms)), 1, 6);
      const wind = 2.6 * Number(params.twist);
      const oval = 0.34 * Number(params.contrast);
      const tilt = (Number(params.tilt) * Math.PI) / 180;
      const tc = Math.cos(tilt);
      const ts = Math.sin(tilt);
      const rotation = (Number(params.rotation) * Math.PI) / 180;
      const rc = Math.cos(rotation);
      const rs = Math.sin(rotation);
      const scale = 0.95 * Number(params.radius);
      const spin = 0.1 * Number(params.speed);
      const pattern = 0.35 * spin * time;
      const size = 0.0025 * Number(params.size);
      const brightness = Number(params.brightness) * 0.42;
      const cx = aspect * 0.5;
      for (let i = 0; i < p.count; i++) {
        const a = p.a[i];
        const angle = p.b[i] + (spin / (a + 0.05)) * time;
        const bulge = p.vx[i] === 1;
        let r = a;
        let crest = 0;
        if (!bulge) {
          const theta = m * (angle - pattern) - wind * p.d[i];
          r = a * (1 - oval * Math.cos(theta));
          crest = Math.sin(theta);
        }
        const x = r * Math.cos(angle);
        const y = r * Math.sin(angle) * tc + p.vy[i] * ts;
        p.x[i] = cx + (x * rc - y * rs) * scale;
        p.y[i] = 0.5 + (x * rs + y * rc) * scale;
        const c = p.c[i];
        // Colour runs from the core outward; stars passing through an arm lean toward the far end of the palette.
        p.tone[i] = clamp(a * 1.3 + (c - 0.5) * 0.18 + (bulge ? 0 : 0.14 * crest), 0, 1);
        p.size[i] = size * (0.7 + 1.5 * c * c * c);
        // Stars thin out toward the rim, so outer ones shine brighter to keep the arms visible.
        p.alpha[i] = brightness * (bulge ? 0.16 : (0.55 + 0.45 * crest) * (0.45 + 3.2 * a)) * (0.4 + 0.6 * c);
      }
    },
  }),

  /* Smoke: particles leave a few sources and are carried by a swirling flow that never squeezes or thins them. */
  defineParticles({
    id: 'particles.curl',
    name: 'Curl-noise smoke',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ff8a4c', '#ffd27a', '#f4f4f6', '#7de2ff', '#5b7cff'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#06080b' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.5, min: 0.05, max: 1, rand: [0.38, 0.62] },
      sources: { type: 'int', label: 'Sources', group: 'shape', hint: 'Each source feeds its own plume, in its own colour.', default: 5, min: 1, max: 10, rand: [4, 7], animatable: false },
      spread: { type: 'float', label: 'Source size', group: 'shape', default: 0.045, min: 0.005, max: 0.2, step: 0.005, rand: [0.03, 0.07] },
      scale: { type: 'float', label: 'Swirl detail', group: 'shape', hint: 'Small values give a few big eddies, large values many small ones.', default: 2.1, min: 0.6, max: 5, rand: [1.6, 2.8] },
      detail: { type: 'float', label: 'Fine turbulence', group: 'distort', default: 0.45, min: 0, max: 1, rand: [0.25, 0.65] },
      size: { type: 'float', label: 'Puff size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      tail: { type: 'float', label: 'Trail', group: 'texture', default: 0.7, min: 0, max: 1, rand: [0.5, 0.85] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0.1, max: 3, rand: [0.7, 1.4] },
      evolve: { type: 'float', label: 'Flow change', group: 'motion', hint: 'How quickly the eddies themselves shift.', default: 0.5, min: 0, max: 2, rand: [0.3, 0.9] },
      life: { type: 'float', label: 'Lifetime', group: 'motion', unit: 's', default: 7, min: 2, max: 14, rand: [5.5, 9] },
      count: { type: 'int', label: 'Particles', group: 'render', default: 9000, min: 1000, max: 24000, rand: [7000, 11000], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 320,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.85, 0.985), blend: 'add', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params, state } = ctx;
      const n = clamp(Math.round(Number(params.sources)), 1, 10);
      const list = movers(ctx, 'sources', n, 0.16, 0.07);
      const pos = (state.pos ??= new Float32Array(20)) as Float32Array;
      moverPositions(list, ctx.time, 0.5, pos);
      const k = i % n;
      const spread = Number(params.spread);
      // Two random numbers added together: denser toward the middle of the source.
      p.c[i] = (rng.next() + rng.next() - 1) * spread;
      p.d[i] = (rng.next() + rng.next() - 1) * spread;
      p.x[i] = pos[k * 2] + p.c[i];
      p.y[i] = pos[k * 2 + 1] + p.d[i];
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.life[i] = Number(params.life) * rng.range(0.5, 1.2);
      p.a[i] = clamp((n > 1 ? k / (n - 1) : 0.5) + (rng.next() - 0.5) * 0.1, 0, 1);
      p.b[i] = rng.range(0.7, 1.4);
      p.tone[i] = p.a[i];
      p.alpha[i] = 0;
      // At the start, particles wait their turn so each plume is a steady stream. (A respawn sets the age back to 0.)
      p.age[i] = -rng.next() * p.life[i];
    },
    update(ctx) {
      const { p, params, aspect, dt, noise, state } = ctx;
      const n = clamp(Math.round(Number(params.sources)), 1, 10);
      const list = movers(ctx, 'sources', n, 0.16, 0.07);
      const pos = (state.pos ??= new Float32Array(20)) as Float32Array;
      moverPositions(list, ctx.time, 0.5, pos);
      const grid = (state.grid ??= new FlowGrid(aspect, 30)) as FlowGrid;
      if (ctx.step % 3 === 1 || !state.filled) {
        const scale = Number(params.scale);
        const fine = 0.55 * Number(params.detail);
        const z = ctx.time * 0.1 * Number(params.evolve);
        grid.fill((x, y, out) => {
          noise.curl(x * scale, y * scale, z, out);
          const vx = out[0];
          const vy = out[1];
          noise.curl(x * scale * 2.3 + 11.7, y * scale * 2.3 + 4.2, z * 1.7 + 5, out);
          out[0] = vx + out[0] * fine;
          out[1] = vy + out[1] * fine;
        });
        state.filled = true;
      }
      const speed = 0.11 * Number(params.speed);
      const size = 0.0034 * Number(params.size);
      const keep = keepFor(Number(params.tail), 0.85, 0.985);
      const brightness = Number(params.brightness) * (keep > 0 ? 0.1 + 1.6 * (1 - keep) : 0.6);
      const v: [number, number] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        if (p.age[i] < 0) {
          // Not released yet: ride along with the source.
          const k = i % n;
          p.x[i] = pos[k * 2] + p.c[i];
          p.y[i] = pos[k * 2 + 1] + p.d[i];
          continue;
        }
        grid.sample(p.x[i], p.y[i], v);
        p.vx[i] += (v[0] * speed - p.vx[i]) * 0.16;
        p.vy[i] += (v[1] * speed - p.vy[i]) * 0.16;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const t = p.age[i] / p.life[i];
        if (t >= 1 || p.x[i] < -0.06 || p.x[i] > aspect + 0.06 || p.y[i] < -0.06 || p.y[i] > 1.06) {
          ctx.respawn(i);
          continue;
        }
        // Smoke widens and thins as it ages.
        const grow = 1 + 2.4 * t;
        const fade = 1 - t;
        p.size[i] = size * p.b[i] * grow;
        p.alpha[i] = (brightness * Math.min(1, t * 14) * fade * fade) / grow;
      }
    },
  }),
];
