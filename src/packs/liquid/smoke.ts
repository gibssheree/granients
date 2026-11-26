import { defineSim } from '@/engine/sim';
import { FLUID_COMMON } from './fluid';

/**
 * Smoke rising from a small hot source. An incompressible-fluid solver carries two things along
 * with the air: smoke (what you see) and heat (what makes it rise). Hot air is pushed upward,
 * cools as it goes, and the plume rolls up, wavers and thins out. The top of the frame is open,
 * so smoke leaves instead of gathering under a ceiling.
 */
export const generators = [
  defineSim({
    id: 'liquid.smoke',
    name: 'Smoke',
    grid: (p) => Number(p.detail),
    warmup: 240,
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#4a4f5c', '#9aa0ad', '#e9eaee', '#fff3de'], moods: ['mono', 'soft', 'cool', 'warm', 'vivid'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#08090c' },
      source: { type: 'point', label: 'Source', group: 'shape', hint: 'Where the smoke comes from. Drag it on the canvas.', default: [0.5, 0.9], rand: { x: [0.35, 0.65], y: [0.84, 0.93] } },
      size: { type: 'float', label: 'Source size', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.7, 1.6] },
      density: { type: 'float', label: 'Thickness', group: 'color', hint: 'How opaque the smoke is.', default: 1, min: 0.3, max: 2.5, rand: [0.8, 1.5] },
      speed: { type: 'float', label: 'Rise speed', group: 'motion', hint: 'How hot the source is: hotter smoke climbs faster.', default: 1, min: 0.3, max: 2.5, rand: [0.7, 1.4] },
      swirl: { type: 'float', label: 'Curl', group: 'distort', hint: 'Keeps small rolls and wisps alive.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      turbulence: { type: 'float', label: 'Turbulence', group: 'distort', hint: 'Restless air that breaks the plume up.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.7] },
      wind: { type: 'float', label: 'Wind', group: 'motion', hint: 'Pushes the smoke left (negative) or right.', default: 0, min: -1, max: 1, rand: [-0.35, 0.35] },
      fade: { type: 'float', label: 'Fade', group: 'color', hint: 'How quickly the smoke thins out.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.55] },
      shading: { type: 'float', label: 'Side light', group: 'light', hint: 'Lights the smoke from the upper left so it looks solid.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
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
      // x: smoke, y: heat.
      smoke: { filter: 'linear' },
      curl: { filter: 'nearest' },
      div: { filter: 'nearest' },
      prs: { filter: 'nearest' },
    },
    common: /* glsl */ `
${FLUID_COMMON}
// The source at simulation time t: it wanders and flickers a little, as a flame does.
vec2 smokeSource(float t, out float strength) {
  float s = mod(floor(u_seed), 64.0);
  strength = 0.8 + 0.2 * sin(t * 9.1 + s) * sin(t * 5.3 + 1.7 * s);
  return u_source + vec2(0.012 * sin(t * 3.7 + s) + 0.007 * sin(t * 8.9 + 2.0 * s), 0.0);
}
`,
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
  v *= exp(-0.25 * u_dt);

  float c = S(u_curl, uv).x;
  vec2 g = vec2(abs(S(u_curl, uv + dx).x) - abs(S(u_curl, uv - dx).x), abs(S(u_curl, uv + dy).x) - abs(S(u_curl, uv - dy).x));
  g /= length(g) + 1e-5;
  v += u_swirl * 24.0 * CELL * c * vec2(g.y, -g.x) * u_dt;

  // Hot air rises; smoke that has cooled is slightly heavy and sags. Wind pushes on the smoke.
  vec2 sm = S(u_smoke, uv).xy;
  v.y -= (1.6 * u_speed * sm.y - 0.12 * sm.x) * u_dt;
  v.x += u_wind * 0.5 * min(sm.x, 1.5) * u_dt;

  // Restless air: a slowly changing push, felt only where there is smoke.
  vec2 p = toWorld(uv) * 5.0;
  vec2 gust = vec2(gnoise(vec3(p, u_time * 0.6 + u_seed)), gnoise(vec3(p + 31.7, u_time * 0.6 + u_seed)));
  v += gust * u_turbulence * 0.9 * min(sm.x, 1.0) * u_dt;

  float strength;
  vec2 src = smokeSource(u_time, strength);
  vec2 d = toWorld(uv - src);
  float r = 0.03 * u_size;
  v = mix(v, vec2(0.0, -0.22 * u_speed), 0.25 * strength * exp(-dot(d, d) / (r * r)));
  return vec4(v, 0.0, 1.0);
}`,
      },
      {
        to: 'div',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_vel, uv).xy;
  // Walls at the sides and the floor; the top is open.
  float l = uv.x - u_texel.x < 0.0 ? -c.x : S(u_vel, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? -c.x : S(u_vel, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? c.y : S(u_vel, uv - dy).y;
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
  // Open air above the top row: its pressure is zero.
  float above = uv.y - u_texel.y < 0.0 ? 0.0 : S(u_prs, uv - dy).x;
  float p = S(u_prs, uv - dx).x + S(u_prs, uv + dx).x + above + S(u_prs, uv + dy).x;
  return vec4((p - CELL * CELL * S(u_div, uv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'vel',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 v = S(u_vel, uv).xy;
  float above = uv.y - u_texel.y < 0.0 ? 0.0 : S(u_prs, uv - dy).x;
  v -= vec2(S(u_prs, uv + dx).x - S(u_prs, uv - dx).x, S(u_prs, uv + dy).x - above) * 0.5 / CELL;
  if (uv.x < u_texel.x || uv.x > 1.0 - u_texel.x) v.x = 0.0;
  if (uv.y > 1.0 - u_texel.y) v.y = 0.0;
  return vec4(v, 0.0, 1.0);
}`,
      },
      {
        to: 'smoke',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 from = uv - u_dt * toUv(S(u_vel, uv).xy);
  // Whatever comes in from above the open top is clean air.
  vec2 sm = from.y < 0.0 ? vec2(0.0) : S(u_smoke, from).xy;
  sm.x *= exp(-(0.04 + 0.7 * u_fade) * u_dt);
  sm.y *= exp(-1.1 * u_dt);

  float strength;
  vec2 src = smokeSource(u_time, strength);
  vec2 d = toWorld(uv - src);
  float r = 0.026 * u_size;
  float puff = strength * exp(-dot(d, d) / (r * r));
  sm.x += puff * 7.0 * u_dt;
  sm.y += puff * 9.0 * u_dt;
  return vec4(max(sm, 0.0), 0.0, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 sm = max(S(u_smoke, uv).xy, 0.0);
  float amount = sm.x * u_density;
  float cover = 1.0 - exp(-amount * 1.5);

  // Thick smoke facing the lamp is bright; the far side is in its own shadow.
  vec2 grad = vec2(S(u_smoke, uv + dx).x - S(u_smoke, uv - dx).x, S(u_smoke, uv + dy).x - S(u_smoke, uv - dy).x) * u_simSize.y / 256.0;
  float lit = clamp(dot(grad, vec2(0.6, 0.8)) * 5.0 * u_density, -1.0, 1.0);
  float tone = clamp(0.5 * cover + 0.75 * sm.y + 0.3 * lit * u_shading, 0.0, 1.0);
  vec3 smoke = toLinear(ramp(tone)) * (1.0 + 0.45 * u_shading * lit);

  vec3 bg = toLinear(u_background) * (1.25 - 0.6 * length(uv - vec2(0.5, 0.6)));
  // The source glows faintly, like an ember.
  vec2 d = (uv - u_source) * aspect();
  bg += toLinear(ramp(1.0)) * exp(-dot(d, d) / (0.0012 * u_size * u_size)) * 0.35;

  vec3 col = mix(bg, smoke, cover);
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.85) col *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
