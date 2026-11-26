import { defineSim } from '@/engine/sim';

/**
 * Incompressible fluid on a grid (the "stable fluids" method): velocity is carried along by
 * itself, made divergence-free by a pressure solve, and carries coloured dye. Moving stirrers
 * push the fluid and drop dye.
 */

/** Shared by every pass: grid spacing, unit conversion and the stirrers' paths. */
export const FLUID_COMMON = /* glsl */ `
#define CELL (1.0 / u_simSize.y)                    // one cell, in artwork heights
vec2 toUv(vec2 v) { return v * vec2(u_simSize.y / u_simSize.x, 1.0); }   // heights -> uv
vec2 toWorld(vec2 d) { return d * vec2(u_simSize.x / u_simSize.y, 1.0); } // uv -> heights

// Stirrer k at simulation time t: where it is (uv) and how fast it moves (heights per second).
// Paths use whole cycles per loop, so the stirring itself repeats with the timeline.
void stirrer(int k, float t, out vec2 pos, out vec2 vel) {
  float f = float(k), s = floor(u_seed);
  float a1 = hash11(f * 3.0 + 1.0 + s) * TAU, a2 = hash11(f * 5.0 + 2.0 + s) * TAU;
  float w1 = TAU * cyc((0.05 + 0.05 * hash11(f + 7.0 + s)) * u_speed) / u_duration;
  float w2 = TAU * cyc((0.04 + 0.06 * hash11(f + 11.0 + s)) * u_speed) / u_duration;
  vec2 centre = vec2(0.5) + 0.14 * (vec2(hash11(f + 13.0 + s), hash11(f + 17.0 + s)) - 0.5);
  vec2 reach = vec2(0.36, 0.32);
  pos = centre + reach * vec2(sin(w1 * t + a1), cos(w2 * t + a2));
  vel = toWorld(reach * vec2(w1 * cos(w1 * t + a1), -w2 * sin(w2 * t + a2)));
}
`;

export const generators = [
  defineSim({
    id: 'liquid.fluid',
    name: 'Fluid simulation',
    grid: (p) => Number(p.detail),
    warmup: 150,
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#22d3ee', '#7b3bff', '#ff2a6d', '#ffb86b'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#06060c' },
      intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1, min: 0.3, max: 2.5, rand: [0.8, 1.4] },
      fade: { type: 'float', label: 'Fade', group: 'color', hint: 'How quickly the dye disappears.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.6] },
      stirrers: { type: 'int', label: 'Stirrers', group: 'shape', default: 3, min: 1, max: 6, rand: [2, 5] },
      radius: { type: 'float', label: 'Brush size', group: 'shape', default: 0.06, min: 0.02, max: 0.2, rand: [0.04, 0.1] },
      swirl: { type: 'float', label: 'Swirl', group: 'distort', hint: 'Keeps small vortices alive.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      force: { type: 'float', label: 'Force', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.7, 1.6] },
      drag: { type: 'float', label: 'Drag', group: 'motion', hint: 'How quickly the fluid comes to rest.', default: 0.2, min: 0, max: 1, rand: [0.05, 0.4] },
      speed: { type: 'float', label: 'Stir speed', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.6, 1.5] },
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
      dye: { filter: 'linear' },
      curl: { filter: 'nearest' },
      div: { filter: 'nearest' },
      prs: { filter: 'nearest' },
    },
    common: FLUID_COMMON,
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
  vec2 v = S(u_vel, uv - u_dt * toUv(S(u_vel, uv).xy)).xy;      // carried along by the flow
  v *= exp(-u_drag * 1.6 * u_dt);

  // Vorticity confinement: push around the centres of rotation so swirls do not smear away.
  float c = S(u_curl, uv).x;
  vec2 g = vec2(abs(S(u_curl, uv + dx).x) - abs(S(u_curl, uv - dx).x), abs(S(u_curl, uv + dy).x) - abs(S(u_curl, uv - dy).x));
  g /= length(g) + 1e-5;
  v += u_swirl * 28.0 * CELL * c * vec2(g.y, -g.x) * u_dt;

  for (int k = 0; k < 6; k++) {
    if (k >= u_stirrers) break;
    vec2 pos, sv;
    stirrer(k, u_time, pos, sv);
    vec2 d = toWorld(uv - pos);
    v = mix(v, sv * u_force, 0.4 * exp(-dot(d, d) / (u_radius * u_radius)));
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
  // Walls: nothing flows through the edges.
  float l = uv.x - u_texel.x < 0.0 ? -c.x : S(u_vel, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? -c.x : S(u_vel, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? -c.y : S(u_vel, uv - dy).y;
  float b = uv.y + u_texel.y > 1.0 ? -c.y : S(u_vel, uv + dy).y;
  return vec4((r - l + b - t) * 0.5 / CELL, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'prs',
        repeat: 24,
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
  vec3 dye = S(u_dye, uv - u_dt * toUv(S(u_vel, uv).xy)).rgb;
  dye *= exp(-(0.05 + u_fade * 1.4) * u_dt);
  for (int k = 0; k < 6; k++) {
    if (k >= u_stirrers) break;
    vec2 pos, sv;
    stirrer(k, u_time, pos, sv);
    vec2 d = toWorld(uv - pos);
    float g = exp(-dot(d, d) / (u_radius * u_radius * 0.5));
    dye += toLinear(u_colors[k % max(u_colorCount, 1)]) * g * 5.0 * u_dt;
  }
  return vec4(dye, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 dye = max(S(u_dye, uv).rgb, 0.0) * u_intensity;
  // Compress the brightest channel so dense dye keeps its colour instead of turning white.
  float peak = max(dye.r, max(dye.g, dye.b));
  dye *= (1.0 - exp(-peak * 1.3)) / max(peak, 1e-4);
  vec3 col = toLinear(u_background) * (1.0 - 0.9 * min(peak, 1.0)) + dye;
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
