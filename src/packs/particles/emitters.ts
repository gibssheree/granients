import { defineParticles, type ParticleCtx } from '@/engine/particles';
import type { Vec2 } from '@/engine/types';
import { GLOW_MOODS, TAU, clamp, keepFor } from './util';

/* ------------------------------------------------------------------ bursts */

/** How many bursts can be in the air at once. Each owns an equal share of the particles. */
const BURST_SLOTS = 6;

function fireBurst(ctx: ParticleCtx, index: number) {
  const { p, rng, params, aspect } = ctx;
  const per = Math.floor(p.count / BURST_SLOTS);
  const from = (((index % BURST_SLOTS) + BURST_SLOTS) % BURST_SLOTS) * per;
  const origin = params.origin as Vec2;
  const wander = Number(params.scatter) * Math.sqrt(rng.next());
  const wanderAngle = rng.next() * TAU;
  const cx = origin[0] * aspect + Math.cos(wanderAngle) * wander * 1.4;
  const cy = origin[1] + Math.sin(wanderAngle) * wander * 0.8;
  const shape = params.shape === 'mixed' ? rng.pick(['full', 'ring', 'spokes', 'double', 'full']) : String(params.shape);
  const base = rng.range(0.15, 0.85);
  const top = 0.95 * Number(params.power) * rng.range(0.75, 1.15);
  const spokes = rng.int(8, 16);
  const turn = rng.next() * TAU;
  const life = Number(params.life);
  for (let k = 0; k < per; k++) {
    const i = from + k;
    let angle = rng.next() * TAU;
    let share: number;
    if (shape === 'ring') share = rng.range(0.94, 1);
    else if (shape === 'spokes') {
      angle = turn + (Math.floor(rng.next() * spokes) / spokes) * TAU + (rng.next() - 0.5) * 0.045;
      share = 0.12 + 0.88 * rng.next();
    } else if (shape === 'double') share = rng.chance(0.55) ? rng.range(0.94, 1) : 0.5 * rng.range(0.92, 1);
    else share = Math.sqrt(rng.next());
    p.x[i] = cx;
    p.y[i] = cy;
    p.vx[i] = Math.cos(angle) * top * share;
    p.vy[i] = Math.sin(angle) * top * share;
    p.age[i] = 0;
    p.life[i] = life * rng.range(0.55, 1);
    p.a[i] = rng.range(0.6, 1.5);
    p.b[i] = rng.next() * TAU;
    p.tone[i] = clamp(base + 0.3 * (share - 0.6) + (rng.next() - 0.5) * 0.06, 0, 1);
    p.d[i] = 1;
  }
}

/* ------------------------------------------------------------- light trails */

interface TrailPath {
  cx: number;
  cy: number;
  r1: number;
  r2: number;
  /** Turns of the small circle per turn of the large one (spirograph). */
  k: number;
  fa: number;
  fb: number;
  phase: number;
  tilt: number;
  /** Radians per second, signed. */
  w: number;
  drift: number;
  tone: number;
}

const LISSAJOUS: [number, number][] = [
  [1, 2],
  [3, 2],
  [2, 3],
  [3, 4],
  [1, 3],
];

function trailPaths(ctx: ParticleCtx): TrailPath[] {
  const cached = ctx.state.paths as TrailPath[] | undefined;
  const loops = Math.max(1, Math.round(Number(ctx.params.loops)));
  if (cached && cached.length === loops) return cached;
  const { rng, aspect } = ctx;
  const paths: TrailPath[] = [];
  for (let l = 0; l < loops; l++) {
    const [fa, fb] = rng.pick(LISSAJOUS);
    paths.push({
      cx: aspect * (0.5 + rng.range(-0.22, 0.22)),
      cy: 0.5 + rng.range(-0.08, 0.08),
      r1: rng.range(0.2, 0.34),
      r2: rng.range(0.06, 0.16),
      k: rng.pick([-2, -3, -4, 2, 3, 4]),
      fa,
      fb,
      phase: rng.next() * TAU,
      tilt: rng.next() * Math.PI,
      w: rng.range(0.7, 1.25) * (rng.chance(0.5) ? 1 : -1),
      drift: rng.range(0.6, 1.4) * (rng.chance(0.5) ? 1 : -1),
      tone: loops > 1 ? l / (loops - 1) : 0.5,
    });
  }
  ctx.state.paths = paths;
  return paths;
}

function trailPosition(ctx: ParticleCtx, path: TrailPath, head: number, heads: number, out: [number, number]) {
  const { params, aspect, time } = ctx;
  const reach = Number(params.reach);
  const morph = path.phase + Number(params.drift) * 0.12 * time * path.drift;
  const offset = (head / heads) * TAU;
  if (params.shape === 'eights') {
    const s = path.w * 0.6 * Number(params.speed) * time + offset;
    out[0] = aspect * 0.5 + aspect * (0.3 + path.r2) * reach * Math.sin(path.fa * s + morph);
    out[1] = 0.5 + (0.22 + path.r1 * 0.65) * reach * Math.sin(path.fb * s);
  } else if (params.shape === 'orbits') {
    const s = path.w * Number(params.speed) * time + offset;
    const a = (0.2 + path.r1 * 0.85) * reach;
    const b = (0.03 + path.r2 * 1.5) * reach;
    const c = Math.cos(path.tilt + morph * 0.5);
    const sn = Math.sin(path.tilt + morph * 0.5);
    const ex = a * Math.cos(s);
    const ey = b * Math.sin(s);
    out[0] = aspect * 0.5 + (path.cx - aspect * 0.5) * 0.4 + ex * c - ey * sn;
    out[1] = 0.5 + ex * sn + ey * c;
  } else {
    const s = path.w * Number(params.speed) * time + offset;
    out[0] = path.cx + reach * (path.r1 * Math.cos(s) + path.r2 * Math.cos(path.k * s + morph));
    out[1] = path.cy + reach * (path.r1 * Math.sin(s) + path.r2 * Math.sin(path.k * s + morph));
  }
}

export const generators = [
  /* A classic emitter: sparks leave one point in a cone, arc under gravity, bounce and fade. */
  defineParticles({
    id: 'particles.fountain',
    name: 'Particle fountain',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#fff6d8', '#ffd166', '#ff7a3d', '#e0347a', '#5b2bff'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07060d' },
      brightness: { type: 'float', label: 'Glow', group: 'light', default: 0.5, min: 0.05, max: 1, rand: [0.4, 0.65] },
      origin: { type: 'point', label: 'Emitter', group: 'shape', hint: 'Where the sparks come from.', default: [0.5, 0.8], rand: { x: [0.38, 0.62], y: [0.72, 0.86] } },
      aim: { type: 'angle', label: 'Aim', group: 'shape', hint: '0 points straight up.', default: 0, rand: [-22, 22] },
      spread: { type: 'float', label: 'Spread', group: 'shape', unit: '°', hint: 'How wide the spray opens.', default: 24, min: 0, max: 180, rand: [14, 42] },
      size: { type: 'float', label: 'Spark size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.5] },
      tail: { type: 'float', label: 'Tail', group: 'texture', hint: 'How long each spark leaves a mark.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      power: { type: 'float', label: 'Launch speed', group: 'motion', default: 1, min: 0.3, max: 2, rand: [0.85, 1.2] },
      gravity: { type: 'float', label: 'Gravity', group: 'motion', default: 1, min: 0, max: 2.5, rand: [0.75, 1.3] },
      bounce: { type: 'float', label: 'Bounce', group: 'motion', hint: 'How much speed a spark keeps when it hits the floor.', default: 0.45, min: 0, max: 0.95, rand: [0.25, 0.65] },
      life: { type: 'float', label: 'Lifetime', group: 'motion', unit: 's', default: 2.6, min: 0.6, max: 6, rand: [2.1, 3.3] },
      count: { type: 'int', label: 'Sparks', group: 'render', hint: 'More sparks means a denser stream.', default: 2600, min: 200, max: 12000, rand: [1800, 3600], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 260,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.6, 0.94), blend: 'add', sprite: 'glow', streak: 1 / 100, background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params, aspect } = ctx;
      const origin = params.origin as Vec2;
      const aim = (Number(params.aim) * Math.PI) / 180;
      const spread = (Number(params.spread) * Math.PI) / 180;
      // Two random numbers added together: most sparks leave near the middle of the cone.
      const angle = aim + spread * (rng.next() + rng.next() - 1);
      const v = 1.5 * Number(params.power) * rng.range(0.62, 1.05);
      p.x[i] = origin[0] * aspect;
      p.y[i] = origin[1];
      p.vx[i] = Math.sin(angle) * v;
      p.vy[i] = -Math.cos(angle) * v;
      p.life[i] = Number(params.life) * rng.range(0.6, 1.1);
      p.a[i] = rng.range(0.6, 1.4);
      p.b[i] = rng.next();
      p.alpha[i] = 0;
      // At the start, sparks wait their turn so the stream is even. (A respawn sets the age back to 0.)
      p.age[i] = -rng.next() * Number(params.life);
    },
    update(ctx) {
      const { p, params, aspect, dt } = ctx;
      const g = 1.5 * Number(params.gravity);
      const keep = 1 - 0.25 * dt;
      const bounce = Number(params.bounce);
      const size = 0.006 * Number(params.size);
      // Longer tails pile up more light, so each stamp is dimmer.
      const tail = Number(params.tail);
      const brightness = Number(params.brightness) * (tail <= 0 ? 2 : 1.9 - 0.7 * tail);
      for (let i = 0; i < p.count; i++) {
        if (p.age[i] < 0) continue;
        p.vy[i] = (p.vy[i] + g * dt) * keep;
        p.vx[i] *= keep;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        if (p.y[i] > 1) {
          p.y[i] = 2 - p.y[i];
          p.vy[i] = -Math.abs(p.vy[i]) * bounce;
          p.vx[i] *= 0.85;
        }
        const t = p.age[i] / p.life[i];
        if (t >= 1 || p.x[i] < -0.15 || p.x[i] > aspect + 0.15) {
          ctx.respawn(i);
          continue;
        }
        p.alpha[i] = brightness * Math.min(1, t * 30) * (1 - t * t);
        p.size[i] = size * p.a[i] * (1 - 0.6 * t);
        p.tone[i] = clamp(t * 1.08 + (p.b[i] - 0.5) * 0.14, 0, 1);
      }
    },
  }),

  /* Bursts fired on a timetable: every spark leaves the same point, slows in the air and fades. */
  defineParticles({
    id: 'particles.burst',
    name: 'Particle bursts',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ffe9a8', '#ff9e4a', '#ff4d8d', '#b455ff', '#4cc9f0'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#05050b' },
      brightness: { type: 'float', label: 'Glow', group: 'light', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.75] },
      origin: { type: 'point', label: 'Centre', group: 'shape', hint: 'Bursts go off around this point.', default: [0.5, 0.47], rand: { x: [0.4, 0.6], y: [0.4, 0.55] } },
      scatter: { type: 'float', label: 'Wander', group: 'shape', hint: 'How far from the centre each burst may land. 0 keeps them all on one point.', default: 0.2, min: 0, max: 0.5, rand: [0.1, 0.28] },
      shape: {
        type: 'select',
        label: 'Burst shape',
        group: 'shape',
        default: 'mixed',
        options: [
          { value: 'mixed', label: 'Mixed' },
          { value: 'full', label: 'Full ball' },
          { value: 'ring', label: 'Ring' },
          { value: 'double', label: 'Double ring' },
          { value: 'spokes', label: 'Spokes' },
        ],
        rand: ['mixed', 'mixed', 'full', 'ring', 'double', 'spokes'],
      },
      size: { type: 'float', label: 'Spark size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      tail: { type: 'float', label: 'Tail', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      interval: { type: 'float', label: 'Time between bursts', group: 'motion', unit: 's', default: 1.1, min: 0.4, max: 4, rand: [0.8, 1.5] },
      power: { type: 'float', label: 'Force', group: 'motion', default: 1, min: 0.3, max: 2.5, rand: [0.8, 1.35] },
      drag: { type: 'float', label: 'Air drag', group: 'motion', hint: 'How quickly the sparks slow down.', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
      gravity: { type: 'float', label: 'Gravity', group: 'motion', default: 0.3, min: 0, max: 1.5, rand: [0.1, 0.5] },
      life: { type: 'float', label: 'Lifetime', group: 'motion', unit: 's', default: 2.4, min: 0.6, max: 5, rand: [1.9, 2.9] },
      sparks: { type: 'int', label: 'Sparks per burst', group: 'render', default: 700, min: 100, max: 4000, rand: [450, 950], animatable: false },
    },
    count: (p) => Number(p.sparks) * BURST_SLOTS,
    warmup: 150,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.7, 0.95), blend: 'add', sprite: 'glow', streak: 1 / 100, background: String(p.background) }),
    init(ctx, i) {
      const { p } = ctx;
      // Nothing is visible until its burst is fired.
      p.x[i] = -1;
      p.y[i] = -1;
      p.alpha[i] = 0;
      p.d[i] = 0;
    },
    update(ctx) {
      const { p, params, dt, state } = ctx;
      const burst = Math.floor(ctx.time / Math.max(0.2, Number(params.interval)));
      if (state.burst !== burst) {
        state.burst = burst;
        fireBurst(ctx, burst);
      }
      const keep = Math.exp(-1.7 * Number(params.drag) * dt);
      const g = 0.3 * Number(params.gravity);
      const size = 0.0052 * Number(params.size);
      const tail = Number(params.tail);
      const brightness = Number(params.brightness) * (tail <= 0 ? 1.6 : 1.6 - 0.6 * tail);
      for (let i = 0; i < p.count; i++) {
        if (p.d[i] === 0) continue;
        const t = p.age[i] / p.life[i];
        if (t >= 1) {
          p.d[i] = 0;
          p.alpha[i] = 0;
          continue;
        }
        p.vx[i] *= keep;
        p.vy[i] = p.vy[i] * keep + g * dt;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const fade = t < 0.55 ? 1 : (1 - t) / 0.45;
        const twinkle = t > 0.45 ? 0.62 + 0.38 * Math.sin(p.age[i] * 34 + p.b[i]) : 1;
        p.alpha[i] = brightness * fade * twinkle;
        p.size[i] = size * p.a[i] * (1 - 0.35 * t);
      }
    },
  }),

  /* A few bright heads on looping paths; the fading buffer turns each into a long ribbon of light. */
  defineParticles({
    id: 'particles.trails',
    name: 'Light trails',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#4cc9f0', '#7b61ff', '#ff4fd8', '#ff9e4a', '#ffe08a'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#04040a' },
      brightness: { type: 'float', label: 'Glow', group: 'light', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.75] },
      shape: {
        type: 'select',
        label: 'Path shape',
        group: 'shape',
        default: 'loops',
        options: [
          { value: 'loops', label: 'Looping petals' },
          { value: 'eights', label: 'Figure eights' },
          { value: 'orbits', label: 'Orbits' },
        ],
        rand: ['loops', 'eights', 'orbits'],
      },
      loops: { type: 'int', label: 'Paths', group: 'shape', default: 5, min: 1, max: 10, rand: [4, 7], animatable: false },
      heads: { type: 'int', label: 'Lights per path', group: 'shape', hint: 'Lights on the same path chase each other.', default: 5, min: 1, max: 16, rand: [3, 7], animatable: false },
      reach: { type: 'float', label: 'Path size', group: 'shape', default: 1, min: 0.4, max: 1.4, rand: [0.9, 1.15] },
      size: { type: 'float', label: 'Light size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.5] },
      tail: { type: 'float', label: 'Tail length', group: 'texture', default: 0.7, min: 0.05, max: 1, rand: [0.55, 0.85] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0.1, max: 3, rand: [0.7, 1.3] },
      drift: { type: 'float', label: 'Path drift', group: 'motion', hint: 'How quickly each path changes shape, so the ribbons never retrace exactly.', default: 0.6, min: 0, max: 3, rand: [0.3, 1.2] },
    },
    count: (p) => Math.round(Number(p.loops)) * Math.round(Number(p.heads)),
    warmup: 240,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.93, 0.992), blend: 'add', sprite: 'glow', streak: 1 / 60, background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params } = ctx;
      const paths = trailPaths(ctx);
      const heads = Math.max(1, Math.round(Number(params.heads)));
      const out: [number, number] = [0, 0];
      const path = paths[i % paths.length];
      const head = Math.floor(i / paths.length);
      trailPosition(ctx, path, head, heads, out);
      p.x[i] = out[0];
      p.y[i] = out[1];
      p.a[i] = rng.range(0.8, 1.25);
      p.tone[i] = clamp(path.tone + (head / heads - 0.5) * 0.12, 0, 1);
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, dt } = ctx;
      const paths = trailPaths(ctx);
      const heads = Math.max(1, Math.round(Number(params.heads)));
      const size = 0.0065 * Number(params.size);
      const brightness = Number(params.brightness) * 1.3;
      const out: [number, number] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        trailPosition(ctx, paths[i % paths.length], Math.floor(i / paths.length), heads, out);
        p.vx[i] = (out[0] - p.x[i]) / dt;
        p.vy[i] = (out[1] - p.y[i]) / dt;
        p.x[i] = out[0];
        p.y[i] = out[1];
        p.size[i] = size * p.a[i];
        p.alpha[i] = brightness;
      }
    },
  }),
];
