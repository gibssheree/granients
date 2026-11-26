import { defineParticles, wrap, type ParticleCtx } from '@/engine/particles';
import { GLOW_MOODS, SpatialGrid, TAU, clamp, keepFor } from './util';

/* -------------------------------------------------------------- morphing */

/** A point on the outline of a regular polygon or star, `u` 0..1 around it. `inner` < 1 pulls every other corner in. */
function polygonPoint(u: number, corners: number, inner: number, turn: number, out: [number, number]) {
  const sides = inner < 1 ? corners * 2 : corners;
  const f = u * sides;
  const k = Math.floor(f);
  const t = f - k;
  const r0 = inner < 1 && k % 2 === 1 ? inner : 1;
  const r1 = inner < 1 && (k + 1) % 2 === 1 ? inner : 1;
  const a0 = (k / sides) * TAU + turn;
  const a1 = ((k + 1) / sides) * TAU + turn;
  out[0] = Math.cos(a0) * r0 * (1 - t) + Math.cos(a1) * r1 * t;
  out[1] = Math.sin(a0) * r0 * (1 - t) + Math.sin(a1) * r1 * t;
}

const SHAPE_COUNT = 8;

/** Point sets for every target shape, in units where the shape roughly fills a circle of radius 1. */
function morphShapes(ctx: ParticleCtx): Float32Array[] {
  const cached = ctx.state.shapes as Float32Array[] | undefined;
  const n = ctx.p.count;
  if (cached && cached[0].length === n * 2) return cached;
  const { rng } = ctx;
  const shapes = Array.from({ length: SHAPE_COUNT }, () => new Float32Array(n * 2));
  const side = Math.ceil(Math.sqrt(n));
  const pt: [number, number] = [0, 0];
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const a = u * TAU;

    // 0. Ring.
    shapes[0][i * 2] = Math.cos(a) * 0.95;
    shapes[0][i * 2 + 1] = Math.sin(a) * 0.95;

    // 1. Heart: mostly outline, with a light fill.
    const fill = rng.chance(0.28) ? Math.sqrt(rng.next()) : 1;
    const hs = Math.sin(a);
    shapes[1][i * 2] = ((16 * hs * hs * hs) / 16.5) * fill;
    shapes[1][i * 2 + 1] = (-(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16.5 - 0.08) * fill;

    // 2. Sunflower head: a disc filled along the golden angle.
    const sr = Math.sqrt((i + 0.5) / n);
    shapes[2][i * 2] = Math.cos(i * 2.39996323) * sr;
    shapes[2][i * 2 + 1] = Math.sin(i * 2.39996323) * sr;

    // 3. Five-pointed star.
    polygonPoint(u, 5, 0.42, -Math.PI / 2, pt);
    shapes[3][i * 2] = pt[0] * 1.05;
    shapes[3][i * 2 + 1] = pt[1] * 1.05 + 0.06;

    // 4. Square grid.
    shapes[4][i * 2] = ((i % side) / (side - 1) - 0.5) * 1.65;
    shapes[4][i * 2 + 1] = (Math.floor(i / side) / (side - 1) - 0.5) * 1.65;

    // 5. Figure of eight.
    const ls = Math.sin(a);
    const lc = Math.cos(a);
    shapes[5][i * 2] = (lc / (1 + ls * ls)) * 1.35;
    shapes[5][i * 2 + 1] = ((ls * lc) / (1 + ls * ls)) * 1.35;

    // 6. Three-armed spiral.
    const along = Math.pow(rng.next(), 0.75);
    const arm = ((i % 3) / 3) * TAU + along * 3.6;
    shapes[6][i * 2] = Math.cos(arm) * (0.06 + 0.98 * along);
    shapes[6][i * 2 + 1] = Math.sin(arm) * (0.06 + 0.98 * along);

    // 7. Hexagon inside a hexagon.
    polygonPoint((u * 2) % 1, 6, 1, 0, pt);
    const ring = u < 0.5 ? 1 : 0.55;
    shapes[7][i * 2] = pt[0] * ring;
    shapes[7][i * 2 + 1] = pt[1] * ring;
  }
  ctx.state.shapes = shapes;
  return shapes;
}

/* ----------------------------------------------------------------- swarm */

interface Flock {
  key: string;
  grid: SpatialGrid;
  ax: Float32Array;
  ay: Float32Array;
  crowd: Float32Array;
}

function flockState(ctx: ParticleCtx, sight: number): Flock {
  const n = ctx.p.count;
  const key = `${n}|${sight}`;
  let flock = ctx.state.flock as Flock | undefined;
  if (flock && flock.key === key) return flock;
  flock = {
    key,
    grid: new SpatialGrid(-0.05, -0.05, ctx.aspect + 0.1, 1.1, sight, n),
    ax: new Float32Array(n),
    ay: new Float32Array(n),
    crowd: new Float32Array(n),
  };
  ctx.state.flock = flock;
  return flock;
}

export const generators = [
  /* One set of particles, many shapes: they fly from each to the next and hold it for a moment. */
  defineParticles({
    id: 'particles.morph',
    name: 'Morphing shapes',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ff4d8d', '#ff9e4a', '#ffe066', '#5ee6c8', '#5b8cff', '#c77dff'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07060f' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.75] },
      shapes: { type: 'int', label: 'Shapes in the cycle', group: 'shape', hint: 'Ring, heart, sunflower, star, grid, figure of eight, spiral, hexagons.', default: 8, min: 2, max: SHAPE_COUNT, animatable: false },
      scale: { type: 'float', label: 'Shape size', group: 'shape', default: 1, min: 0.4, max: 1.4, rand: [0.9, 1.1] },
      fuzz: { type: 'float', label: 'Fuzziness', group: 'shape', hint: 'How loosely particles sit on the shape.', default: 1, min: 0, max: 4, rand: [0.6, 1.8] },
      size: { type: 'float', label: 'Particle size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      tail: { type: 'float', label: 'Tail', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      hold: { type: 'float', label: 'Hold time', group: 'motion', unit: 's', hint: 'How long each shape stays.', default: 1.8, min: 0.2, max: 8, rand: [1.3, 2.4] },
      travel: { type: 'float', label: 'Travel time', group: 'motion', unit: 's', default: 1.5, min: 0.3, max: 8, rand: [1.1, 2.2] },
      stagger: { type: 'float', label: 'Stagger', group: 'motion', hint: '0: all particles leave together. 1: they peel away one after another.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
      swirl: { type: 'float', label: 'Swirl', group: 'motion', hint: 'How much the paths curve on the way.', default: 0.8, min: 0, max: 2.5, rand: [0.4, 1.4] },
      count: { type: 'int', label: 'Particles', group: 'render', default: 3600, min: 500, max: 14000, rand: [2800, 4600], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 30,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.6, 0.95), blend: 'add', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng } = ctx;
      morphShapes(ctx);
      // Leaving order: partly along the outline, partly at random.
      p.a[i] = 0.55 * (i / p.count) + 0.45 * rng.next();
      p.b[i] = 0.35 + 0.65 * rng.next();
      p.c[i] = (rng.next() + rng.next() + rng.next() - 1.5) * 1.15;
      p.d[i] = (rng.next() + rng.next() + rng.next() - 1.5) * 1.15;
      p.tone[i] = i / p.count;
      p.alpha[i] = 0;
      p.x[i] = -1;
      p.y[i] = -1;
    },
    update(ctx) {
      const { p, params, aspect, time } = ctx;
      const shapes = morphShapes(ctx);
      const cycle = clamp(Math.round(Number(params.shapes)), 2, SHAPE_COUNT);
      const hold = Number(params.hold);
      const travel = Math.max(0.05, Number(params.travel));
      const period = hold + travel;
      const index = Math.floor(time / period);
      const within = time - index * period;
      const from = shapes[index % cycle];
      const to = shapes[(index + 1) % cycle];
      const progress = within < hold ? 0 : (within - hold) / travel;
      const stagger = Number(params.stagger);
      const swirl = 0.34 * Number(params.swirl);
      const scale = 0.37 * Number(params.scale);
      const fuzz = 0.011 * Number(params.fuzz);
      const shimmer = 0.004 + 0.3 * fuzz;
      const size = 0.003 * Number(params.size);
      const keep = keepFor(Number(params.tail), 0.6, 0.95);
      const brightness = Number(params.brightness) * (keep > 0 ? Math.min(1, (1 - keep) * 2.4) : 1);
      const cx = aspect * 0.5;
      for (let i = 0; i < p.count; i++) {
        let e = clamp(progress * (1 + stagger) - stagger * p.a[i], 0, 1);
        e = e * e * e * (e * (e * 6 - 15) + 10);
        const ax = from[i * 2];
        const ay = from[i * 2 + 1];
        const dx = to[i * 2] - ax;
        const dy = to[i * 2 + 1] - ay;
        // A sideways bulge in mid-flight turns straight hops into arcs.
        const arc = Math.sin(Math.PI * e) * swirl * p.b[i];
        const wobble = time * (1.3 + p.b[i]) + i * 12.9898;
        p.x[i] = cx + (ax + dx * e - dy * arc) * scale + p.c[i] * fuzz + Math.cos(wobble) * shimmer;
        p.y[i] = 0.5 + (ay + dy * e + dx * arc) * scale + p.d[i] * fuzz + Math.sin(wobble * 1.13) * shimmer;
        p.size[i] = size * (0.7 + 0.6 * p.b[i]);
        p.alpha[i] = brightness * (0.6 + 0.4 * p.b[i]);
      }
    },
  }),

  /* Boids: each one steers by its neighbours only, and flocks emerge. */
  defineParticles({
    id: 'particles.swarm',
    name: 'Swarm',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ffd27a', '#ff7a59', '#e0457b', '#8b5cf6', '#4cc9f0'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#080b16' },
      colorBy: {
        type: 'select',
        label: 'Colour by',
        group: 'color',
        default: 'direction',
        options: [
          { value: 'direction', label: 'Direction' },
          { value: 'crowding', label: 'Crowding' },
          { value: 'random', label: 'Random' },
        ],
        rand: ['direction', 'crowding', 'random'],
      },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.7, min: 0.05, max: 1, rand: [0.55, 0.85] },
      sight: { type: 'float', label: 'Sight distance', group: 'shape', hint: 'How far each one can see its neighbours.', default: 0.07, min: 0.03, max: 0.16, rand: [0.055, 0.09] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.3, max: 4, rand: [0.8, 1.4] },
      tail: { type: 'float', label: 'Tail', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.2, 0.65] },
      separation: { type: 'float', label: 'Personal space', group: 'motion', hint: 'Steer away from neighbours that are too close.', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
      alignment: { type: 'float', label: 'Follow neighbours', group: 'motion', hint: 'Steer to fly the same way as those nearby.', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
      cohesion: { type: 'float', label: 'Stay together', group: 'motion', hint: 'Steer toward the middle of those nearby.', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      gather: { type: 'float', label: 'Flock pull', group: 'motion', hint: 'A roaming meeting point that keeps the swarm from spreading out evenly.', default: 0.6, min: 0, max: 2, rand: [0.35, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.75, 1.3] },
      count: { type: 'int', label: 'Flock size', group: 'render', default: 1000, min: 100, max: 4000, rand: [750, 1300], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 360,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.5, 0.94), blend: 'add', sprite: 'soft', streak: 0.05, background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      p.x[i] = rng.range(0, aspect);
      p.y[i] = rng.range(0, 1);
      const heading = rng.next() * TAU;
      p.vx[i] = Math.cos(heading) * 0.2;
      p.vy[i] = Math.sin(heading) * 0.2;
      p.a[i] = rng.range(0.75, 1.3);
      p.b[i] = rng.next();
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, dt, time } = ctx;
      const n = p.count;
      const sight = clamp(Number(params.sight), 0.02, 0.2);
      const sight2 = sight * sight;
      const near = sight * 0.38;
      const near2 = near * near;
      const flock = flockState(ctx, sight);
      const { grid, ax, ay, crowd } = flock;
      grid.build(p.x, p.y, n);
      const { start, items, cols, rows } = grid;
      const separation = 1.6 * Number(params.separation);
      const alignment = 3.2 * Number(params.alignment);
      const cohesion = 11 * Number(params.cohesion);
      const gather = 0.55 * Number(params.gather);
      // The meeting point roams on a slow loop.
      const fx = aspect * (0.5 + 0.27 * Math.sin(time * 0.23 + 1));
      const fy = 0.5 + 0.2 * Math.sin(time * 0.37);
      for (let i = 0; i < n; i++) {
        const x = p.x[i];
        const y = p.y[i];
        let seen = 0;
        let looked = 0;
        let sumVx = 0;
        let sumVy = 0;
        let sumX = 0;
        let sumY = 0;
        let awayX = 0;
        let awayY = 0;
        const gx = grid.cx(x);
        const gy = grid.cy(y);
        scan: for (let oy = -1; oy <= 1; oy++) {
          const cy = gy + oy;
          if (cy < 0 || cy >= rows) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const cx = gx + ox;
            if (cx < 0 || cx >= cols) continue;
            const cell = cy * cols + cx;
            for (let s = start[cell]; s < start[cell + 1]; s++) {
              const j = items[s];
              if (j === i) continue;
              // In a dense knot there is no need to look at everyone.
              if (++looked > 48) break scan;
              const dx = p.x[j] - x;
              const dy = p.y[j] - y;
              const d2 = dx * dx + dy * dy;
              if (d2 >= sight2) continue;
              seen++;
              sumVx += p.vx[j];
              sumVy += p.vy[j];
              sumX += dx;
              sumY += dy;
              if (d2 < near2) {
                const d = Math.sqrt(d2) + 1e-6;
                const pushAway = (1 - d / near) / d;
                awayX -= dx * pushAway;
                awayY -= dy * pushAway;
              }
            }
          }
        }
        let accX = awayX * separation + (fx - x) * gather;
        let accY = awayY * separation + (fy - y) * gather;
        if (seen > 0) {
          accX += (sumVx / seen - p.vx[i]) * alignment + (sumX / seen) * cohesion;
          accY += (sumVy / seen - p.vy[i]) * alignment + (sumY / seen) * cohesion;
        }
        // A little restlessness of its own.
        const whim = Math.sin(time * (0.6 + p.b[i]) + p.b[i] * 40) * 0.25;
        ax[i] = accX - p.vy[i] * whim;
        ay[i] = accY + p.vx[i] * whim;
        crowd[i] = seen;
      }
      const cruise = 0.21 * Number(params.speed);
      const slowest = cruise * 0.65;
      const fastest = cruise * 1.35;
      const size = 0.0034 * Number(params.size);
      const colorBy = params.colorBy;
      const keep = keepFor(Number(params.tail), 0.5, 0.94);
      const brightness = Number(params.brightness) * (keep > 0 ? 0.55 + 0.9 * (1 - keep) : 1);
      for (let i = 0; i < n; i++) {
        let vx = p.vx[i] + ax[i] * dt;
        let vy = p.vy[i] + ay[i] * dt;
        const v = Math.sqrt(vx * vx + vy * vy) + 1e-9;
        const want = v < slowest ? slowest : v > fastest ? fastest : v;
        vx *= want / v;
        vy *= want / v;
        p.vx[i] = vx;
        p.vy[i] = vy;
        p.x[i] += vx * dt;
        p.y[i] += vy * dt;
        wrap(p, i, aspect, 0.04);
        if (colorBy === 'direction') p.tone[i] = Math.atan2(vy, vx) / TAU + 0.5;
        else if (colorBy === 'crowding') p.tone[i] = Math.min(1, crowd[i] / 16);
        else p.tone[i] = p.b[i];
        p.size[i] = size * p.a[i];
        p.alpha[i] = brightness;
      }
    },
  }),
];
