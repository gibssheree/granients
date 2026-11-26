import { defineSim } from '@/engine/sim';
import { FLUID_COMMON } from './fluid';

/**
 * Ink dropped into still water. The same incompressible-fluid solver as the fluid simulation,
 * but the ink is heavier than the water, so each drop sinks, rolls up into a mushroom-shaped
 * plume, curls and slowly spreads. Colour is subtractive: ink darkens the light ground the way
 * real pigment does, so overlapping inks mix toward deeper tones instead of toward white.
 */

const INK_COMMON = /* glsl */ `
${FLUID_COMMON}
// Ink drop k at simulation time t: where it enters (uv), and how hard it is flowing right now (0..1).
// Drops are spread through the loop, so the same sequence falls on every pass of the timeline.
float inkDrop(int k, float t, out vec2 pos) {
  float f = float(k), s = floor(u_seed);
  float start = (f + 0.8 * hash11(f * 7.0 + 3.0 + s)) / float(u_drops) * u_duration;
  float since = mod(t - start + u_duration, u_duration);
  pos = vec2(0.1 + 0.8 * fract(hash11(s + 2.0) + f * 0.618034), 0.06 + 0.1 * hash11(f * 17.0 + 9.0 + s));
  return since < 0.5 ? sin(PI * since / 0.5) : 0.0;
}
`;

export const generators = [
  defineSim({
    id: 'liquid.ink',
    name: 'Ink in water',
    grid: (p) => Number(p.detail),
    warmup: 280,
    palette: { mode: 'discrete', min: 1, max: 8, default: ['#0b1f6b', '#0a7f8c', '#b3124f', '#16161a'], moods: ['vivid', 'cool', 'warm', 'dark', 'mono'] },
    params: {
      ground: { type: 'color', label: 'Water', group: 'color', default: '#f3efe6' },
      strength: { type: 'float', label: 'Ink strength', group: 'color', hint: 'How dark the ink is where it is dense.', default: 1, min: 0.3, max: 2.5, rand: [0.8, 1.4] },
      drops: { type: 'int', label: 'Drops', group: 'shape', hint: 'How many drops fall during one loop.', default: 8, min: 1, max: 10, rand: [6, 10], animatable: false },
      dropSize: { type: 'float', label: 'Drop size', group: 'shape', default: 1, min: 0.4, max: 2.5, rand: [0.7, 1.4] },
      weight: { type: 'float', label: 'Sinking', group: 'motion', hint: 'How much heavier than water the ink is.', default: 1, min: 0, max: 2.5, rand: [0.7, 1.5] },
      swirl: { type: 'float', label: 'Curl', group: 'distort', hint: 'Keeps the fine curls in the plume alive.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.65] },
      spreading: { type: 'float', label: 'Spreading', group: 'texture', hint: 'How quickly the ink blurs into the water.', default: 0.3, min: 0, max: 1, rand: [0.15, 0.5] },
      fade: { type: 'float', label: 'Clearing', group: 'color', hint: 'How quickly old ink disappears.', default: 0.2, min: 0, max: 1, rand: [0.1, 0.35] },
      current: { type: 'float', label: 'Currents', group: 'motion', hint: 'Slow movements in the water that carry the ink sideways.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.7] },
      speed: { type: 'float', label: 'Current speed', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.6, 1.4] },
      detail: {
        type: 'select',
        label: 'Detail',
        group: 'render',
        hint: 'Grid size. Changing it restarts the simulation.',
        default: '256',
        animatable: false,
        options: [
          { value: '128', label: 'Low' },
          { value: '256', label: 'Medium' },
          { value: '384', label: 'High' },
        ],
      },
    },
    buffers: {
      vel: { filter: 'linear' },
      // rgb: how much red, green and blue light the ink absorbs; a: how much ink there is.
      dye: { filter: 'linear' },
      curl: { filter: 'nearest' },
      div: { filter: 'nearest' },
      prs: { filter: 'nearest' },
    },
    common: INK_COMMON,
    passes: [
      {
        to: 'curl',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  float c = (S(u_vel, uv + dx).y - S(u_vel, uv - dx).y) - (S(u_vel, uv + dy).x - S(u_vel, uv - dy).x);
  return vec4(c * 0.5 / CELL, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'vel',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 v = S(u_vel, uv - u_dt * toUv(S(u_vel, uv).xy)).xy;
  v *= exp(-0.35 * u_dt);

  float c = S(u_curl, uv).x;
  vec2 g = vec2(abs(S(u_curl, uv + dx).x) - abs(S(u_curl, uv - dx).x), abs(S(u_curl, uv + dy).x) - abs(S(u_curl, uv - dy).x));
  g /= length(g) + 1e-5;
  v += u_swirl * 26.0 * CELL * c * vec2(g.y, -g.x) * u_dt;

  // Ink is heavier than water: it is pulled down in proportion to how much of it there is.
  v.y += u_weight * 0.85 * min(S(u_dye, uv).a, 2.0) * u_dt;

  // Each drop arrives with a push downward.
  for (int k = 0; k < 10; k++) {
    if (k >= u_drops) break;
    vec2 pos;
    float flow = inkDrop(k, u_time, pos);
    if (flow <= 0.0) continue;
    vec2 d = toWorld(uv - pos);
    float r = 0.03 * u_dropSize;
    v = mix(v, vec2(0.0, 0.3), 0.3 * flow * exp(-dot(d, d) / (r * r)));
  }

  // Two slow, unseen currents keep the water from being perfectly still.
  for (int k = 0; k < 2; k++) {
    vec2 pos, sv;
    stirrer(k, u_time, pos, sv);
    vec2 d = toWorld(uv - pos);
    v = mix(v, sv * 0.55, 0.05 * u_current * exp(-dot(d, d) / 0.03));
  }
  return vec4(v, 0.0, 1.0);
}`,
      },
      {
        to: 'div',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_vel, uv).xy;
  float l = uv.x - u_texel.x < 0.0 ? -c.x : S(u_vel, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? -c.x : S(u_vel, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? -c.y : S(u_vel, uv - dy).y;
  float b = uv.y + u_texel.y > 1.0 ? -c.y : S(u_vel, uv + dy).y;
  return vec4((r - l + b - t) * 0.5 / CELL, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'prs',
        repeat: 22,
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  float p = S(u_prs, uv - dx).x + S(u_prs, uv + dx).x + S(u_prs, uv - dy).x + S(u_prs, uv + dy).x;
  return vec4((p - CELL * CELL * S(u_div, uv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'vel',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 v = S(u_vel, uv).xy;
  v -= vec2(S(u_prs, uv + dx).x - S(u_prs, uv - dx).x, S(u_prs, uv + dy).x - S(u_prs, uv - dy).x) * 0.5 / CELL;
  if (uv.x < u_texel.x || uv.x > 1.0 - u_texel.x) v.x = 0.0;
  if (uv.y < u_texel.y || uv.y > 1.0 - u_texel.y) v.y = 0.0;
  return vec4(v, 0.0, 1.0);
}`,
      },
      {
        to: 'dye',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 from = uv - u_dt * toUv(S(u_vel, uv).xy);
  vec4 dye = S(u_dye, from);
  // Diffusion: ink bleeds into its neighbours.
  vec4 around = 0.25 * (S(u_dye, from + dx) + S(u_dye, from - dx) + S(u_dye, from + dy) + S(u_dye, from - dy));
  dye = mix(dye, around, 0.05 * u_spreading);
  dye *= exp(-(0.015 + 0.36 * u_fade) * u_dt);

  for (int k = 0; k < 10; k++) {
    if (k >= u_drops) break;
    vec2 pos;
    float flow = inkDrop(k, u_time, pos);
    if (flow <= 0.0) continue;
    vec2 d = toWorld(uv - pos);
    float r = 0.024 * u_dropSize;
    float amount = flow * exp(-dot(d, d) / (r * r)) * 13.0 * u_dt;
    // What an ink absorbs is the opposite of the colour it looks.
    vec3 absorb = -log(clamp(toLinear(u_colors[k % max(u_colorCount, 1)]), 0.02, 0.98));
    dye += vec4(absorb, 1.0) * amount;
  }
  return max(dye, 0.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 dye = max(S(u_dye, uv), 0.0);
  // A glass of water lit from above and behind: a little brighter toward the top middle.
  vec3 water = toLinear(u_ground) * (0.9 + 0.14 * (1.0 - uv.y) - 0.1 * abs(uv.x - 0.5));
  vec3 col = water * exp(-dye.rgb * u_strength * 1.0);
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
