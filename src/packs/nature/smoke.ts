import { defineSim } from '@/engine/sim';

/** Grid helpers shared by the nature pack's fluid solvers (the same method as liquid/fluid.ts). */
export const GRID_COMMON = /* glsl */ `
#define CELL (1.0 / u_simSize.y)                                           // one cell, in artwork heights
vec2 toUv(vec2 v) { return v * vec2(u_simSize.y / u_simSize.x, 1.0); }    // heights -> uv
vec2 toWorld(vec2 d) { return d * vec2(u_simSize.x / u_simSize.y, 1.0); } // uv -> heights
float seedInt() { return floor(u_seed); }
vec3 softClip(vec3 c, float knee) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak > knee) c *= (knee + (1.0 - knee) * (1.0 - exp(-(peak - knee) / (1.0 - knee)))) / peak;
  return c;
}
`;

/**
 * Coloured smoke flares in a crosswind. An incompressible-fluid solver carries air in from the
 * left and lets it out on the right and at the top. Several flares on the ground pour out hot
 * smoke, each its own colour: the heat lifts the smoke, the wind bends the plumes over and drags
 * them across the frame, and where plumes meet their colours mix. The smoke is lit from above and
 * shades itself, against a pale sky.
 */
export const generators = [
  defineSim({
    id: 'nature.smoke',
    name: 'Smoke flares',
    grid: (p) => Number(p.detail),
    warmup: 300,
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#ff3d7f', '#ffb21f', '#2fc6ff', '#8a5cff'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      sky: { type: 'color', label: 'Sky', group: 'color', default: '#cfd8df' },
      ground: { type: 'color', label: 'Ground', group: 'color', default: '#1d2219' },
      flares: { type: 'int', label: 'Flares', group: 'shape', default: 3, min: 1, max: 6, rand: [2, 4], animatable: false },
      wind: { type: 'float', label: 'Wind', group: 'motion', hint: 'How hard the wind blows from the left.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      heat: { type: 'float', label: 'Heat', group: 'motion', hint: 'Hotter smoke climbs faster before the wind takes it.', default: 0.6, min: 0.1, max: 1, rand: [0.4, 0.8] },
      output: { type: 'float', label: 'Smoke output', group: 'shape', default: 0.6, min: 0.2, max: 1, rand: [0.45, 0.8] },
      turbulence: { type: 'float', label: 'Turbulence', group: 'distort', hint: 'Gusts and eddies that tear the plumes into wisps.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
      shading: { type: 'float', label: 'Shading', group: 'light', hint: 'How much thick smoke shades itself.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      detail: {
        type: 'select',
        label: 'Detail',
        group: 'render',
        hint: 'Grid size. Changing it restarts the simulation.',
        default: '256',
        animatable: false,
        options: [
          { value: '160', label: 'Low' },
          { value: '256', label: 'Medium' },
          { value: '384', label: 'High' },
        ],
      },
    },
    buffers: {
      // xy: velocity in heights per second, z: heat.
      vel: { filter: 'linear' },
      // rgb: smoke colour times density, a: density.
      smoke: { filter: 'linear' },
      curl: { filter: 'nearest' },
      div: { filter: 'nearest' },
      prs: { filter: 'nearest' },
    },
    common: /* glsl */ `
${GRID_COMMON}
#define GROUND 0.9
float windAt(vec2 uv) { return (0.45 * smoothstep(GROUND + 0.02, GROUND - 0.3, uv.y) + 0.05) * u_wind; }
// Flare k: where it sits on the ground (uv) and how strongly it burns at time t.
vec2 flare(int k, float t, out float strength) {
  float f = float(k), s = seedInt();
  float n = float(max(u_flares, 1));
  float x = 0.1 + 0.55 * (f + 0.5 + 0.5 * (hash11(f * 7.0 + s) - 0.5)) / n;
  strength = 0.75 + 0.25 * sin(t * (5.0 + 3.0 * hash11(f + s)) + f * 2.0) * sin(t * 7.3 + f);
  return vec2(x, GROUND);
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
  vec2 from = uv - u_dt * toUv(S(u_vel, uv).xy);
  vec3 st = S(u_vel, from).xyz;
  // Air arriving from upwind is fresh: moving with the wind, cold.
  if (from.x < 0.0) st = vec3(windAt(uv), 0.0, 0.0);
  vec2 v = st.xy;
  float heat = st.z * exp(-0.9 * u_dt);

  float c = S(u_curl, uv).x;
  vec2 g = vec2(abs(S(u_curl, uv + dx).x) - abs(S(u_curl, uv - dx).x), abs(S(u_curl, uv + dy).x) - abs(S(u_curl, uv - dy).x));
  g /= length(g) + 1e-5;
  v += (0.3 + 0.5 * u_turbulence) * 22.0 * CELL * c * vec2(g.y, -g.x) * u_dt;

  // Heat lifts the air; the wind keeps pushing toward its own speed.
  v.y -= 2.2 * (0.4 + u_heat) * heat * u_dt;
  v.x += (windAt(uv) - v.x) * 0.9 * u_dt;
  // Gusts.
  vec2 p = toWorld(uv) * 4.0;
  vec2 gust = vec2(gnoise(vec3(p, u_time * 0.5 + u_seed)), gnoise(vec3(p + 17.0, u_time * 0.5 + u_seed)));
  v += gust * u_turbulence * 0.35 * u_dt;

  // Flares: hot jets pointing up.
  for (int k = 0; k < 6; k++) {
    if (k >= u_flares) break;
    float strength;
    vec2 pos = flare(k, u_time, strength);
    vec2 d = toWorld(uv - pos);
    float w = exp(-dot(d, d) / 0.0009);
    heat += w * strength * 6.0 * u_dt;
    v = mix(v, vec2(v.x * 0.5, -0.18 * (0.5 + u_heat)), w * 0.3);
  }
  if (uv.y > GROUND + 0.01) v *= 0.2;   // below the ground line the air is still
  return vec4(v, heat, 1.0);
}`,
      },
      {
        to: 'div',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_vel, uv).xy;
  // Wind comes in on the left, leaves on the right and the top; the floor is solid.
  float l = uv.x - u_texel.x < 0.0 ? windAt(uv) : S(u_vel, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? c.x : S(u_vel, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? c.y : S(u_vel, uv - dy).y;
  float b = uv.y + u_texel.y > 1.0 ? -c.y : S(u_vel, uv + dy).y;
  return vec4((r - l + b - t) * 0.5 / CELL, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'prs',
        repeat: 20,
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  float c = S(u_prs, uv).x;
  float l = uv.x - u_texel.x < 0.0 ? c : S(u_prs, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? 0.0 : S(u_prs, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? 0.0 : S(u_prs, uv - dy).x;
  float b = uv.y + u_texel.y > 1.0 ? c : S(u_prs, uv + dy).x;
  return vec4((l + r + t + b - CELL * CELL * S(u_div, uv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
      },
      {
        to: 'vel',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec4 s = S(u_vel, uv);
  float c = S(u_prs, uv).x;
  float l = uv.x - u_texel.x < 0.0 ? c : S(u_prs, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? 0.0 : S(u_prs, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? 0.0 : S(u_prs, uv - dy).x;
  float b = uv.y + u_texel.y > 1.0 ? c : S(u_prs, uv + dy).x;
  vec2 v = s.xy - vec2(r - l, b - t) * 0.5 / CELL;
  if (uv.y > 1.0 - u_texel.y) v.y = min(v.y, 0.0);
  return vec4(v, s.z, 1.0);
}`,
      },
      {
        to: 'smoke',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 from = uv - u_dt * toUv(S(u_vel, uv).xy);
  vec4 sm = (from.x < 0.0 || from.y < 0.0) ? vec4(0.0) : S(u_smoke, from);
  sm *= exp(-0.07 * u_dt);
  for (int k = 0; k < 6; k++) {
    if (k >= u_flares) break;
    float strength;
    vec2 pos = flare(k, u_time, strength);
    vec2 d = toWorld(uv - pos);
    float w = exp(-dot(d, d) / 0.0008) * strength * (3.0 + 7.0 * u_output) * u_dt;
    sm += vec4(toLinear(u_colors[k % max(u_colorCount, 1)]) * w, w);
  }
  return max(sm, 0.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 sm = max(S(u_smoke, uv), 0.0);
  float dens = sm.a;
  vec3 tint = dens > 1e-4 ? sm.rgb / dens : vec3(0.0);
  // Light from above and a little left: how much smoke lies between here and the sky.
  vec2 toward = vec2(-0.25, -1.0) * 0.022;
  float shadeAmt = 0.0;
  for (int i = 1; i <= 4; i++) shadeAmt += S(u_smoke, uv + toUv(toward * float(i))).a;
  float lit = exp(-shadeAmt * 0.45 * u_shading);
  float cover = 1.0 - exp(-dens * 2.2);

  vec3 skyCol = toLinear(u_sky) * (1.08 - 0.3 * uv.y);
  vec3 smoke = tint * (0.3 + 0.85 * lit) + vec3(0.03) * lit;
  // Thick smoke is a deeper, more saturated shade of its colour.
  smoke = mix(smoke, tint * tint * 1.3, smoothstep(0.5, 3.0, dens) * 0.35);
  vec3 col = mix(skyCol, smoke, cover);

  // The ground, with the flares burning on it.
  float aa = 1.5 / u_resolution.y;
  float edge = GROUND + 0.012 + 0.012 * vnoise(vec2(uv.x * 140.0, 0.5)) + 0.01 * vnoise(vec2(uv.x * 23.0, 2.5));
  float groundMask = smoothstep(edge - aa, edge + aa, uv.y);
  vec3 groundCol = toLinear(u_ground) * (0.8 + 0.3 * vnoise(fragCoord / u_unit * 0.08));
  col = mix(col, groundCol * mix(1.0, 0.6, cover), groundMask);
  for (int k = 0; k < 6; k++) {
    if (k >= u_flares) break;
    float strength;
    vec2 pos = flare(k, u_time, strength);
    vec2 d = (uv - pos) * aspect();
    float g = exp(-dot(d, d) / 0.00004) * 2.0 + exp(-length(d) / 0.012) * 0.25;
    col += vec3(1.0, 0.45, 0.2) * g * strength;
  }
  col = softClip(col, 0.85);
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
