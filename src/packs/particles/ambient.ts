import { FlowGrid, defineParticles, wrap } from '@/engine/particles';
import type { Vec2 } from '@/engine/types';
import { GLOW_MOODS, TAU, clamp, keepFor } from './util';

export const generators = [
  /* Out-of-focus lights at different depths: far ones small and sharp, near ones large and faint. */
  defineParticles({
    id: 'particles.bokeh',
    name: 'Floating bokeh',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ffd9a0', '#ff9e7a', '#ff6fa3', '#b78bff', '#6fc3ff'], moods: GLOW_MOODS },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0d0a1c' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.5, min: 0.05, max: 1, rand: [0.38, 0.62] },
      twinkle: { type: 'float', label: 'Twinkle', group: 'light', hint: 'How much each light slowly brightens and dims.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.7] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.75, 1.3] },
      depth: { type: 'float', label: 'Depth', group: 'shape', hint: 'How different the near and far lights are.', default: 0.75, min: 0, max: 1, rand: [0.55, 0.95] },
      edge: {
        type: 'select',
        label: 'Edge',
        group: 'texture',
        default: 'crisp',
        options: [
          { value: 'crisp', label: 'Crisp discs' },
          { value: 'soft', label: 'Soft glow' },
        ],
        rand: ['crisp', 'crisp', 'soft'],
      },
      speed: { type: 'float', label: 'Drift speed', group: 'motion', default: 1, min: 0, max: 4, rand: [0.6, 1.6] },
      direction: { type: 'angle', label: 'Drift direction', group: 'motion', hint: '0 drifts straight up.', default: 20, rand: [-70, 70] },
      sway: { type: 'float', label: 'Sway', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.6] },
      count: { type: 'int', label: 'Lights', group: 'render', default: 120, min: 10, max: 600, rand: [80, 170], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 2,
    look: (p) => ({ trail: 0, blend: 'add', sprite: p.edge === 'soft' ? 'soft' : 'hard', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      p.x[i] = rng.range(-0.1, aspect + 0.1);
      p.y[i] = rng.range(-0.1, 1.1);
      // Depth: 0 is far away, 1 is close to the lens. Most lights are far.
      const z = rng.next();
      p.a[i] = z * z;
      p.b[i] = rng.next() * TAU;
      p.c[i] = rng.range(0.25, 0.7);
      p.d[i] = rng.range(0.7, 1.3);
      p.tone[i] = rng.next();
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, dt, time } = ctx;
      const direction = (Number(params.direction) * Math.PI) / 180;
      const speed = 0.02 * Number(params.speed);
      const dx = Math.sin(direction) * speed;
      const dy = -Math.cos(direction) * speed;
      const sway = 0.012 * Number(params.sway);
      const depth = Number(params.depth);
      const scale = Number(params.size);
      const twinkle = Number(params.twinkle);
      const soft = params.edge === 'soft';
      const brightness = Number(params.brightness) * (soft ? 1.7 : 1);
      for (let i = 0; i < p.count; i++) {
        const z = p.a[i];
        const near = 0.35 + 1.3 * z;
        const w = p.c[i];
        p.vx[i] = dx * near * p.d[i] + Math.cos(time * w + p.b[i]) * sway * near;
        p.vy[i] = dy * near * p.d[i] + Math.sin(time * w * 0.8 + p.b[i] * 1.7) * sway * 0.6 * near;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const size = (0.014 + (0.012 + 0.085 * z) * (0.25 + 0.75 * depth) * (0.4 + 0.6 * depth + z * (1 - depth))) * scale * (soft ? 1.35 : 1);
        p.size[i] = size;
        const pulse = 1 - twinkle * (0.5 + 0.5 * Math.sin(time * w * 1.9 + p.b[i] * 3.1));
        // Near lights are spread over a bigger disc, so they are fainter.
        p.alpha[i] = brightness * pulse * (0.5 - 0.36 * z * depth) * 0.85;
        wrap(p, i, aspect, size + 0.01);
      }
    },
  }),

  /* Lights that wander on their own paths and flash on and off, each on its own clock. */
  defineParticles({
    id: 'particles.fireflies',
    name: 'Fireflies',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ffb347', '#ffe066', '#e9ff70', '#a8f06a'], moods: ['warm', 'vivid', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#04090b' },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.75, min: 0.05, max: 1, rand: [0.6, 0.9] },
      size: { type: 'float', label: 'Glow size', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.8, 1.4] },
      tail: { type: 'float', label: 'Light streak', group: 'texture', hint: 'How long the light lingers behind a moving firefly.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
      blink: { type: 'float', label: 'Blink rate', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.7, 1.5] },
      lit: { type: 'float', label: 'Time lit', group: 'motion', hint: 'The share of each blink that the light is on.', default: 0.4, min: 0.1, max: 0.95, rand: [0.3, 0.55] },
      sync: { type: 'float', label: 'Blink together', group: 'motion', hint: '0: every firefly keeps its own time. 1: flashes sweep across the swarm in waves.', default: 0.2, min: 0, max: 1, rand: [0, 0.6] },
      speed: { type: 'float', label: 'Wander speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
      turn: { type: 'float', label: 'Restlessness', group: 'motion', hint: 'How sharply they change direction.', default: 1, min: 0, max: 3, rand: [0.6, 1.6] },
      count: { type: 'int', label: 'Fireflies', group: 'render', default: 110, min: 5, max: 500, rand: [80, 150], animatable: false },
    },
    // Two sprites per firefly: a small bright core and a wide faint halo.
    count: (p) => Number(p.count) * 2,
    warmup: 120,
    look: (p) => ({ trail: keepFor(Number(p.tail), 0.82, 0.985), blend: 'add', sprite: 'glow', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      if (i % 2 === 1) {
        // The halo follows its core.
        p.x[i] = p.x[i - 1];
        p.y[i] = p.y[i - 1];
        p.tone[i] = p.tone[i - 1];
        p.alpha[i] = 0;
        return;
      }
      p.x[i] = rng.range(0, aspect);
      p.y[i] = rng.range(0, 1);
      p.a[i] = rng.next() * TAU; // heading
      p.b[i] = 0; // how far its blinking has run ahead of the shared clock
      p.c[i] = rng.range(0.7, 1.5); // own tempo
      p.d[i] = rng.next(); // depth
      p.tone[i] = rng.next();
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, rng, params, aspect, dt, time } = ctx;
      const speed = Number(params.speed);
      const turn = 0.32 * Number(params.turn);
      const lit = clamp(Number(params.lit), 0.05, 0.98);
      const sync = Number(params.sync);
      const rate = Number(params.blink) / 2.6;
      const scale = Number(params.size);
      const keep = keepFor(Number(params.tail), 0.82, 0.985);
      // A light that barely moves is painted on the same spot every step: scale it so it does not burn out.
      const steady = keep > 0 ? Math.min(1, (1 - keep) * 7) : 1;
      const brightness = Number(params.brightness) * steady;
      for (let i = 0; i < p.count; i += 2) {
        const z = p.d[i];
        p.a[i] += (rng.next() - 0.5) * turn;
        // Blink: quick rise, slower fall, then dark for the rest of the cycle.
        // `b` holds how far this firefly has run ahead of the shared clock.
        p.b[i] += dt * rate * (p.c[i] - 1) * (1 - sync);
        const phase = time * rate + p.b[i] + (1 - sync) * p.c[i] * 7.3 - sync * (p.x[i] / aspect) * 1.2;
        const u = phase - Math.floor(phase);
        let glow = 0;
        if (u < lit) {
          const s = Math.sin(Math.PI * Math.pow(u / lit, 0.6));
          glow = s * s;
        }
        // They fly faster while lit, which draws the light out into a dash.
        const v = (0.022 + 0.05 * z) * speed * (0.45 + 0.9 * glow);
        p.vx[i] = Math.cos(p.a[i]) * v;
        p.vy[i] = Math.sin(p.a[i]) * v * 0.7 + Math.sin(time * 1.3 + p.c[i] * 20) * 0.006 * speed;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        wrap(p, i, aspect, 0.06);
        const near = 0.55 + 0.9 * z;
        p.size[i] = 0.0042 * near * scale;
        p.alpha[i] = brightness * glow * (0.5 + 0.5 * z);
        const h = i + 1;
        p.x[h] = p.x[i];
        p.y[h] = p.y[i];
        p.size[h] = 0.021 * near * scale;
        p.alpha[h] = brightness * glow * 0.16 * (0.4 + 0.6 * z);
      }
    },
  }),

  /* Motes that only show where a shaft of light catches them, stirred by slow air currents. */
  defineParticles({
    id: 'particles.dust',
    name: 'Dust in a light beam',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ffc98a', '#ffe8c2', '#fff8ec'], moods: ['warm', 'soft', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0a0806' },
      brightness: { type: 'float', label: 'Mote brightness', group: 'light', default: 0.7, min: 0.05, max: 1, rand: [0.55, 0.85] },
      haze: { type: 'float', label: 'Beam haze', group: 'light', hint: 'How visible the shaft of light itself is.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.7] },
      sparkle: { type: 'float', label: 'Glint', group: 'light', hint: 'How much motes flash as they tumble.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.8] },
      centre: { type: 'point', label: 'Beam position', group: 'shape', default: [0.5, 0.5], rand: { x: [0.4, 0.6], y: [0.45, 0.55] } },
      angle: { type: 'angle', label: 'Beam angle', group: 'shape', hint: '0 shines straight down.', default: 34, rand: [-50, 50] },
      width: { type: 'float', label: 'Beam width', group: 'shape', default: 0.3, min: 0.05, max: 0.8, rand: [0.2, 0.4] },
      size: { type: 'float', label: 'Mote size', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.8, 1.4] },
      speed: { type: 'float', label: 'Drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
      turbulence: { type: 'float', label: 'Air currents', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.6] },
      count: { type: 'int', label: 'Motes', group: 'render', default: 3600, min: 300, max: 15000, rand: [2600, 4800], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 60,
    look: (p) => ({ trail: 0, blend: 'add', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, aspect } = ctx;
      p.x[i] = rng.range(0, aspect);
      p.y[i] = rng.range(0, 1);
      const z = rng.next();
      p.a[i] = z * z * z; // depth: most motes are far and tiny
      p.b[i] = rng.next() * TAU;
      p.c[i] = rng.range(0.6, 2.4);
      p.tone[i] = rng.next();
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, dt, time, noise, state } = ctx;
      const grid = (state.grid ??= new FlowGrid(aspect, 14)) as FlowGrid;
      if (ctx.step % 4 === 1 || !state.filled) {
        const z = time * 0.07;
        grid.fill((x, y, out) => {
          noise.curl(x * 1.7, y * 1.7, z, out);
        });
        state.filled = true;
      }
      const centre = params.centre as Vec2;
      const angle = (Number(params.angle) * Math.PI) / 180;
      // Unit vector along the beam, and distance across it.
      const bx = Math.sin(angle);
      const by = Math.cos(angle);
      const cx = centre[0] * aspect;
      const cy = centre[1];
      const half = Math.max(0.02, Number(params.width)) * 0.5;
      const invHalf2 = 1 / (half * half);
      const speed = Number(params.speed);
      const swirl = 0.02 * Number(params.turbulence);
      const scale = Number(params.size);
      const sparkle = Number(params.sparkle);
      const brightness = Number(params.brightness) * 1.25;
      const v: [number, number] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        const z = p.a[i];
        grid.sample(p.x[i], p.y[i], v);
        const near = 0.5 + z;
        const tx = v[0] * swirl * near + 0.004 * speed * near;
        const ty = v[1] * swirl * near + 0.011 * speed * near;
        p.vx[i] += (tx - p.vx[i]) * 0.04;
        p.vy[i] += (ty - p.vy[i]) * 0.04;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        wrap(p, i, aspect, 0.02);
        const rx = p.x[i] - cx;
        const ry = p.y[i] - cy;
        const across = rx * by - ry * bx;
        const along = rx * bx + ry * by;
        // Light inside the beam, brighter toward its source; almost nothing outside it.
        const lightHere = Math.exp(-across * across * invHalf2 * 1.4) * clamp(0.85 - along * 0.45, 0.35, 1.2);
        const s = 0.5 + 0.5 * Math.sin(time * p.c[i] + p.b[i]);
        const s2 = s * s;
        const glint = 1 - sparkle + sparkle * 2.6 * s2 * s2 * s2;
        p.size[i] = (0.0022 + 0.0075 * z) * scale;
        p.alpha[i] = brightness * (0.035 + lightHere) * glint * (0.55 + 0.45 * z);
      }
    },
    lines(ctx) {
      const { params, aspect, time } = ctx;
      const haze = Number(params.haze);
      if (haze <= 0) return;
      const centre = params.centre as Vec2;
      const angle = (Number(params.angle) * Math.PI) / 180;
      const bx = Math.sin(angle);
      const by = Math.cos(angle);
      const cx = centre[0] * aspect;
      const cy = centre[1];
      const width = Math.max(0.02, Number(params.width));
      const reach = aspect + 1.5;
      // Stacked bands of different widths add up to a soft-edged shaft.
      const bands = [2.6, 2.05, 1.6, 1.2, 0.85, 0.5];
      for (const band of bands) {
        ctx.line(cx - bx * reach, cy - by * reach, cx + bx * reach, cy + by * reach, width * band, 0.35, haze * 0.03);
      }
      // A few narrow rays inside it, slowly shifting, like light through a gap.
      for (let k = 0; k < 7; k++) {
        const offset = (((k + 0.5) / 7) * 2 - 1) * width * 0.62 + Math.sin(time * 0.11 + k * 2.4) * width * 0.05;
        const ox = by * offset;
        const oy = -bx * offset;
        const strength = 0.5 + 0.5 * Math.sin(time * (0.17 + k * 0.023) + k * 1.9);
        ctx.line(cx + ox - bx * reach, cy + oy - by * reach, cx + ox + bx * reach, cy + oy + by * reach, width * (0.1 + 0.05 * (k % 3)), 0.6, haze * 0.028 * strength);
      }
    },
  }),
];
