import { FlowGrid, defineParticles } from '@/engine/particles';

/** Particles carried along a slowly changing field of directions, leaving trails that reveal it. */
export const generators = [
  defineParticles({
    id: 'particles.flow',
    name: 'Flow field',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#22d3ee', '#7b61ff', '#ff4fd8', '#ffb86b'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#06060a' },
      colorBy: {
        type: 'select',
        label: 'Colour by',
        group: 'color',
        default: 'direction',
        options: [
          { value: 'direction', label: 'Direction' },
          { value: 'position', label: 'Position' },
          { value: 'random', label: 'Random' },
        ],
        rand: ['direction', 'position', 'random'],
      },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 0.5, min: 0.05, max: 1, rand: [0.3, 0.7] },
      scale: { type: 'float', label: 'Field scale', group: 'shape', hint: 'Small values give broad sweeps, large values tight curls.', default: 1.8, min: 0.4, max: 6, rand: [1, 3.2] },
      turns: { type: 'float', label: 'Turbulence', group: 'distort', default: 1.2, min: 0.2, max: 3, rand: [0.8, 2] },
      size: { type: 'float', label: 'Particle size', group: 'shape', default: 1, min: 0.3, max: 5, rand: [0.7, 1.8] },
      trail: { type: 'float', label: 'Trail', group: 'texture', hint: 'How long each particle leaves a mark.', default: 0.85, min: 0, max: 1, rand: [0.7, 0.97] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0.1, max: 3, rand: [0.6, 1.6] },
      evolve: { type: 'float', label: 'Field change', group: 'motion', hint: 'How quickly the field itself shifts.', default: 0.5, min: 0, max: 2, rand: [0.2, 1] },
      life: { type: 'float', label: 'Lifetime', group: 'motion', unit: 's', default: 5, min: 1, max: 12, rand: [3, 8] },
      count: { type: 'int', label: 'Particles', group: 'render', default: 6000, min: 500, max: 30000, rand: [3000, 9000], animatable: false },
    },
    count: (p) => Number(p.count),
    warmup: 150,
    look: (p) => {
      const trail = Number(p.trail);
      return { trail: trail <= 0 ? 0 : 0.8 + 0.197 * trail, blend: 'add', sprite: 'soft', background: String(p.background) };
    },
    init(ctx, i) {
      const { p, rng, params, aspect } = ctx;
      p.x[i] = rng.range(0, aspect);
      p.y[i] = rng.range(0, 1);
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.life[i] = Number(params.life) * rng.range(0.5, 1.5);
      p.size[i] = 0.0016 * Number(params.size) * rng.range(0.6, 1.5);
      p.tone[i] = rng.next();
      p.a[i] = p.tone[i];
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, aspect, dt, noise, state } = ctx;
      const scale = Number(params.scale);
      const turns = Number(params.turns) * Math.PI * 2;
      const z = ctx.time * 0.12 * Number(params.evolve);
      const grid = (state.grid ??= new FlowGrid(aspect, 40)) as FlowGrid;
      // Refill the coarse field every other step: it changes slowly and particles only sample it.
      if (ctx.step % 2 === 1 || !state.filled) {
        grid.fill((x, y, out) => {
          const a = noise.n3(x * scale, y * scale, z) * turns;
          out[0] = Math.cos(a);
          out[1] = Math.sin(a);
        });
        state.filled = true;
      }
      const speed = 0.14 * Number(params.speed);
      const brightness = Number(params.brightness);
      const colorBy = params.colorBy;
      const v: [number, number] = [0, 0];
      for (let i = 0; i < p.count; i++) {
        grid.sample(p.x[i], p.y[i], v);
        p.vx[i] += (v[0] * speed - p.vx[i]) * 0.18;
        p.vy[i] += (v[1] * speed - p.vy[i]) * 0.18;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const t = p.age[i] / p.life[i];
        p.alpha[i] = brightness * Math.min(1, t * 10) * Math.min(1, (1 - t) * 5);
        if (colorBy === 'direction') p.tone[i] = Math.atan2(p.vy[i], p.vx[i]) / (Math.PI * 2) + 0.5;
        else if (colorBy === 'position') p.tone[i] = Math.min(1, Math.max(0, 0.5 * (p.x[i] / aspect + p.y[i])));
        else p.tone[i] = p.a[i];
        if (t >= 1 || p.x[i] < -0.02 || p.x[i] > aspect + 0.02 || p.y[i] < -0.02 || p.y[i] > 1.02) ctx.respawn(i);
      }
    },
  }),
];
