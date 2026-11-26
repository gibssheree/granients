import { defineSim } from '@/engine/sim';
import { FLUID_COMMON } from './fluid';

/**
 * A wind tunnel. Fluid enters steadily from the left, flows around round obstacles and leaves on
 * the right. Behind each obstacle the flow separates and sheds a trail of alternating vortices.
 * It can be shown three ways: as streams of dye released at the inlet, as flow speed, or as spin.
 * The solver is the same incompressible-fluid method as the fluid simulation, with solid cells.
 */

const DYNAMICS_COMMON = /* glsl */ `
${FLUID_COMMON}
#define INFLOW (0.3 * u_speed)                 // heights per second

// Distance from a point (uv) to the nearest obstacle's surface, in heights. Negative inside.
float obstacleDistance(vec2 uv) {
  float s = floor(u_seed);
  float n = float(u_obstacles);
  float best = 1e3;
  for (int k = 0; k < 5; k++) {
    if (k >= u_obstacles) break;
    float f = float(k);
    float h1 = hash11(f * 7.0 + 1.0 + s), h2 = hash11(f * 13.0 + 5.0 + s), h3 = hash11(f * 17.0 + 9.0 + s);
    // The first sits near the inlet; the rest are staggered downstream.
    vec2 c = vec2(0.17 + 0.5 * (f + 0.35 * h1) / n, k == 0 ? 0.5 + 0.08 * (h2 - 0.5) : 0.5 + 0.56 * (fract(h2 + f * 0.618) - 0.5));
    float r = u_size * min(u_simSize.x / u_simSize.y, 1.0) * (k == 0 ? 1.0 : 0.55 + 0.5 * h3);
    best = min(best, length(toWorld(uv - c)) - r);
  }
  return best;
}
`;

export const generators = [
  defineSim({
    id: 'liquid.dynamics',
    name: 'Fluid dynamics',
    grid: (p) => Number(p.detail),
    warmup: 320,
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#22d3ee', '#f5f7ff', '#ff4f8b', '#ffb86b'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#05070d' },
      obstacle: { type: 'color', label: 'Obstacle colour', group: 'color', default: '#1b2130' },
      view: {
        type: 'select',
        label: 'Show',
        group: 'render',
        hint: 'Dye streams released at the inlet, how fast the fluid moves, or which way it spins.',
        default: 'streams',
        options: [
          { value: 'streams', label: 'Dye streams' },
          { value: 'speed', label: 'Flow speed' },
          { value: 'spin', label: 'Spin' },
        ],
      },
      obstacles: { type: 'int', label: 'Obstacles', group: 'shape', default: 2, min: 1, max: 5, rand: [1, 3], animatable: false },
      size: { type: 'float', label: 'Obstacle size', group: 'shape', default: 0.085, min: 0.04, max: 0.16, rand: [0.065, 0.11] },
      streams: { type: 'int', label: 'Dye streams', group: 'shape', hint: 'How many streams enter on the left.', default: 14, min: 4, max: 40, rand: [10, 20], when: (p) => p.view === 'streams' },
      speed: { type: 'float', label: 'Flow speed', group: 'motion', default: 1, min: 0.4, max: 2, rand: [0.8, 1.4] },
      swirl: { type: 'float', label: 'Vortex strength', group: 'distort', hint: 'Keeps the shed vortices tight for longer.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.75] },
      intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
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
      // x: how much the flow is piling up in each cell, y: 1 where the cell is solid.
      div: { filter: 'nearest' },
      prs: { filter: 'nearest' },
    },
    common: DYNAMICS_COMMON,
    init: {
      // Start with the whole tunnel already moving, so the wake develops quickly.
      vel: /* glsl */ `
vec4 init(vec2 uv) {
  return vec4(obstacleDistance(uv) < 0.0 ? vec2(0.0) : vec2(INFLOW, 0.02 * INFLOW * sin(uv.y * 23.0 + u_seed)), 0.0, 1.0);
}`,
    },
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

  float c = S(u_curl, uv).x;
  vec2 g = vec2(abs(S(u_curl, uv + dx).x) - abs(S(u_curl, uv - dx).x), abs(S(u_curl, uv + dy).x) - abs(S(u_curl, uv - dy).x));
  g /= length(g) + 1e-5;
  v += u_swirl * 14.0 * CELL * c * vec2(g.y, -g.x) * u_dt;

  // Steady flow in on the left, free to leave on the right, nothing moves inside an obstacle.
  if (uv.x < 2.5 * u_texel.x) v = vec2(INFLOW, 0.0);
  if (uv.x > 1.0 - 1.5 * u_texel.x) v = S(u_vel, uv - dx).xy;
  if (obstacleDistance(uv) < 0.0) v = vec2(0.0);
  return vec4(v, 0.0, 1.0);
}`,
      },
      {
        to: 'div',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_vel, uv).xy;
  // Open at both ends, walls above and below.
  float l = uv.x - u_texel.x < 0.0 ? c.x : S(u_vel, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? c.x : S(u_vel, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? -c.y : S(u_vel, uv - dy).y;
  float b = uv.y + u_texel.y > 1.0 ? -c.y : S(u_vel, uv + dy).y;
  return vec4((r - l + b - t) * 0.5 / CELL, obstacleDistance(uv) < 0.0 ? 1.0 : 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'prs',
        repeat: 22,
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  float pc = S(u_prs, uv).x;
  // A solid neighbour pushes back exactly as hard as this cell pushes on it.
  float pl = S(u_div, uv - dx).y > 0.5 ? pc : S(u_prs, uv - dx).x;
  float pr = uv.x + u_texel.x > 1.0 ? 0.0 : (S(u_div, uv + dx).y > 0.5 ? pc : S(u_prs, uv + dx).x);
  float pt = S(u_div, uv - dy).y > 0.5 ? pc : S(u_prs, uv - dy).x;
  float pb = S(u_div, uv + dy).y > 0.5 ? pc : S(u_prs, uv + dy).x;
  return vec4((pl + pr + pt + pb - CELL * CELL * S(u_div, uv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'vel',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  if (S(u_div, uv).y > 0.5) return vec4(0.0, 0.0, 0.0, 1.0);
  vec2 v = S(u_vel, uv).xy;
  float pc = S(u_prs, uv).x;
  float pl = S(u_div, uv - dx).y > 0.5 ? pc : S(u_prs, uv - dx).x;
  float pr = uv.x + u_texel.x > 1.0 ? 0.0 : (S(u_div, uv + dx).y > 0.5 ? pc : S(u_prs, uv + dx).x);
  float pt = S(u_div, uv - dy).y > 0.5 ? pc : S(u_prs, uv - dy).x;
  float pb = S(u_div, uv + dy).y > 0.5 ? pc : S(u_prs, uv + dy).x;
  v -= vec2(pr - pl, pb - pt) * 0.5 / CELL;
  if (uv.y < u_texel.y || uv.y > 1.0 - u_texel.y) v.y = 0.0;
  if (uv.x < 2.5 * u_texel.x) v = vec2(INFLOW, 0.0);
  return vec4(v, 0.0, 1.0);
}`,
      },
      {
        to: 'dye',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  if (S(u_div, uv).y > 0.5) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 dye = S(u_dye, uv - u_dt * toUv(S(u_vel, uv).xy)).rgb;
  dye *= exp(-0.03 * u_dt);
  // At the inlet, thin streams of dye, each in the next palette colour.
  if (uv.x < 3.5 * u_texel.x) {
    float band = uv.y * float(u_streams);
    float line = smoothstep(0.26, 0.38, fract(band)) * (1.0 - smoothstep(0.62, 0.74, fract(band)));
    dye = toLinear(u_colors[int(mod(floor(band), float(max(u_colorCount, 1))))]) * line * 1.25;
  }
  return vec4(dye, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 bg = toLinear(u_background);
  vec3 col;
  if (u_view == 0) {
    vec3 dye = max(S(u_dye, uv).rgb, 0.0) * u_intensity;
    float peak = max(dye.r, max(dye.g, dye.b));
    dye *= (1.0 - exp(-peak * 1.4)) / max(peak, 1e-4);
    col = bg * (1.0 - 0.9 * min(peak, 1.0)) + dye;
  } else if (u_view == 1) {
    float fast = length(S(u_vel, uv).xy) / (2.0 * INFLOW);
    col = mix(bg, toLinear(ramp(clamp(fast, 0.0, 1.0))), clamp(0.15 + fast * 1.6, 0.0, 1.0) * min(u_intensity, 1.0));
    col *= max(u_intensity, 1.0);
  } else {
    // Clockwise and anticlockwise spin take the two ends of the palette; still fluid stays dark.
    float spin = S(u_curl, uv).x / (INFLOW * 26.0);
    float amount = 1.0 - exp(-abs(spin) * 2.2 * u_intensity);
    col = mix(bg, toLinear(ramp(0.5 + 0.5 * clamp(spin * 1.5, -1.0, 1.0))), amount);
  }

  // Obstacles: matte discs with a soft light from the upper left.
  float od = obstacleDistance(uv);
  float px = 1.0 / u_resolution.y;
  vec3 body = toLinear(u_obstacle) * (1.0 + 0.5 * smoothstep(0.0, -0.06, od)) ;
  col = mix(col, body, smoothstep(px, -px, od));
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.9) col *= (0.9 + 0.1 * (1.0 - exp(-(peak - 0.9) / 0.1))) / peak;
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
