import { defineParticles } from '@/engine/particles';
import { defineSim } from '@/engine/sim';

/**
 * Two overlays used by interaction behaviours. They sit on top of the picture and react to the
 * pointer: a liquid trail that bends what is beneath, and sparks that scatter away from the pointer.
 */
export const generators = [
  defineSim({
    id: 'motion.fluidCursor',
    name: 'Fluid cursor',
    grid: (p) => Number(p.detail),
    caps: { backdrop: true, tile: 'none' },
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#7de2ff', '#b18cff', '#ff7ac6'], moods: ['vivid', 'cool', 'soft'] },
    params: {
      strength: { type: 'float', label: 'Strength', group: 'distort', hint: 'How far the trail bends the picture.', default: 0.6, min: 0, max: 1.5, rand: [0.4, 0.9] },
      tint: { type: 'float', label: 'Colour', group: 'color', hint: 'How much colour the trail leaves behind.', default: 0.35, min: 0, max: 1, rand: [0.15, 0.6] },
      size: { type: 'float', label: 'Brush size', group: 'shape', default: 0.05, min: 0.015, max: 0.15, rand: [0.035, 0.08] },
      fade: { type: 'float', label: 'Fade', group: 'motion', hint: 'How quickly the trail settles.', default: 0.5, min: 0.05, max: 1, rand: [0.35, 0.7] },
      detail: {
        type: 'select',
        label: 'Detail',
        group: 'render',
        default: '160',
        animatable: false,
        options: [
          { value: '112', label: 'Low' },
          { value: '160', label: 'Medium' },
          { value: '240', label: 'High' },
        ],
      },
    },
    buffers: { vel: { filter: 'linear' }, dye: { filter: 'linear' }, div: { filter: 'nearest' }, prs: { filter: 'nearest' } },
    common: /* glsl */ `
vec2 aspectV() { return vec2(u_simSize.x / u_simSize.y, 1.0); }
// The pointer's push at uv: a soft brush moving with the pointer.
vec2 brush(vec2 uv) {
  vec2 d = (uv - u_pointer) * aspectV();
  return u_pointerVel * exp(-dot(d, d) / (u_size * u_size));
}
`,
    passes: [
      {
        to: 'vel',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 v = S(u_vel, uv - u_dt * S(u_vel, uv).xy).xy;
  v *= exp(-(0.6 + 3.0 * u_fade) * u_dt);
  v += brush(uv) * 0.9;
  return vec4(v, 0.0, 1.0);
}`,
      },
      {
        to: 'div',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  float d = (S(u_vel, uv + dx).x - S(u_vel, uv - dx).x) / (2.0 * u_texel.x) + (S(u_vel, uv + dy).y - S(u_vel, uv - dy).y) / (2.0 * u_texel.y);
  return vec4(d, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'prs',
        repeat: 12,
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  float p = S(u_prs, uv - dx).x + S(u_prs, uv + dx).x + S(u_prs, uv - dy).x + S(u_prs, uv + dy).x;
  return vec4((p - u_texel.x * u_texel.y * S(u_div, uv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'vel',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 g = vec2(S(u_prs, uv + dx).x - S(u_prs, uv - dx).x, S(u_prs, uv + dy).x - S(u_prs, uv - dy).x) * 0.5 / u_texel;
  return vec4(S(u_vel, uv).xy - g, 0.0, 1.0);
}`,
      },
      {
        to: 'dye',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  float dye = S(u_dye, uv - u_dt * S(u_vel, uv).xy).r * exp(-(0.4 + 2.5 * u_fade) * u_dt);
  dye += length(brush(uv)) * 0.25;
  return vec4(min(dye, 2.0), 0.0, 0.0, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 v = S(u_vel, uv).xy;
  // Bend the picture along the flow.
  vec4 src = backdrop(clamp(uv - v * 0.06 * u_strength, 0.0, 1.0));
  float dye = S(u_dye, uv).r;
  vec3 col = mix(src.rgb, ramp(clamp(dye * 0.8, 0.0, 1.0)), clamp(dye, 0.0, 1.0) * u_tint);
  return vec4(col, max(src.a, clamp(dye, 0.0, 1.0) * u_tint));
}`,
  }),

  defineParticles({
    id: 'motion.sparks',
    name: 'Pointer sparks',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#fff3c4', '#ffb347', '#ff5e8a', '#9b7bff'], moods: ['vivid', 'warm', 'soft'] },
    params: {
      count: { type: 'int', label: 'Sparks', group: 'render', default: 1400, min: 200, max: 5000, rand: [900, 2200], animatable: false },
      reach: { type: 'float', label: 'Reach', group: 'shape', hint: 'How far from the pointer sparks appear.', default: 0.12, min: 0.03, max: 0.35, rand: [0.08, 0.18] },
      scatter: { type: 'float', label: 'Scatter', group: 'motion', hint: 'How hard sparks fly away from the pointer.', default: 0.6, min: 0, max: 2, rand: [0.4, 1] },
      size: { type: 'float', label: 'Spark size', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      glow: { type: 'float', label: 'Brightness', group: 'light', default: 0.7, min: 0.1, max: 1, rand: [0.5, 0.9] },
    },
    count: (p) => Number(p.count),
    warmup: 90,
    look: () => ({ trail: 0.82, blend: 'add', sprite: 'glow', streak: 0.05, background: null }),
    init(ctx, i) {
      const { p, rng, params, pointer } = ctx;
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * Number(params.reach);
      p.x[i] = pointer[0] + Math.cos(a) * r;
      p.y[i] = pointer[1] + Math.sin(a) * r;
      const speed = Number(params.scatter) * rng.range(0.05, 0.35);
      p.vx[i] = Math.cos(a) * speed;
      p.vy[i] = Math.sin(a) * speed;
      p.life[i] = rng.range(0.6, 1.8);
      // Start at every stage of life, so the first frame is already full.
      p.age[i] = rng.next() * p.life[i];
      p.size[i] = 0.0022 * Number(params.size) * rng.range(0.5, 1.4);
      p.tone[i] = rng.next();
      p.alpha[i] = 0;
    },
    update(ctx) {
      const { p, params, dt, pointer } = ctx;
      const glow = Number(params.glow);
      for (let i = 0; i < p.count; i++) {
        // Sparks are pushed away from the pointer as they burn out.
        const dx = p.x[i] - pointer[0];
        const dy = p.y[i] - pointer[1];
        const d2 = dx * dx + dy * dy + 1e-4;
        const push = (Number(params.scatter) * 0.02) / d2;
        p.vx[i] = (p.vx[i] + dx * push * dt) * 0.985;
        p.vy[i] = (p.vy[i] + dy * push * dt + 0.04 * dt) * 0.985;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const t = p.age[i] / p.life[i];
        p.alpha[i] = glow * Math.min(1, t * 8) * (1 - t);
        if (t >= 1) ctx.respawn(i);
      }
    },
  }),
];
