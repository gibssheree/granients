import { defineSim } from '@/engine/sim';
import { GRID_COMMON } from './smoke';

/**
 * A campfire, simulated. A fluid solver carries air; burning logs feed heat into it, and hot air
 * rises. Heat is lost unevenly, through a patchy cooling field that drifts upward with the flames,
 * so the fire breaks into licking tongues instead of one smooth plume. Swirls are kept alive, cooled
 * gas turns to soot that darkens as it rises, and the colour of every point comes from its
 * temperature: deep red at the fringes, orange, then yellow-white at the hottest core.
 */
export const generators = [
  defineSim({
    id: 'nature.fire',
    name: 'Fire',
    grid: (p) => Number(p.detail),
    warmup: 240,
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#000000', '#5a0d06', '#c4300f', '#ff7a1a', '#ffc04a', '#fff4d0'], moods: ['warm', 'vivid', 'cool'] },
    params: {
      width: { type: 'float', label: 'Fire width', group: 'shape', default: 0.6, min: 0.15, max: 1, rand: [0.35, 0.7] },
      heat: { type: 'float', label: 'Heat', group: 'light', hint: 'Hotter fires burn taller and brighter.', default: 0.75, min: 0.2, max: 1, rand: [0.55, 0.9] },
      flicker: { type: 'float', label: 'Flicker', group: 'distort', hint: 'How much the flames break into tongues.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      swirl: { type: 'float', label: 'Swirl', group: 'distort', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      wind: { type: 'float', label: 'Wind', group: 'motion', hint: 'Leans the fire left (negative) or right.', default: 0, min: -1, max: 1, rand: [-0.3, 0.3] },
      smoke: { type: 'float', label: 'Smoke', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      logs: { type: 'bool', label: 'Logs', group: 'shape', default: true, rand: 0.7 },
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
      // xy: velocity in heights per second, z: temperature, w: soot.
      vel: { filter: 'linear' },
      curl: { filter: 'nearest' },
      div: { filter: 'nearest' },
      prs: { filter: 'nearest' },
    },
    common: /* glsl */ `
${GRID_COMMON}
#define BED 0.86
// Fuel along the fire bed: how strongly the fire burns at this point and time.
float fuel(vec2 uv, float t) {
  vec2 w = toWorld(uv - vec2(0.5, BED));
  float hw = 0.06 + 0.32 * u_width;
  float across = smoothstep(hw, hw * 0.55, abs(w.x));
  float depth = exp(-pow(max(w.y, 0.0) / 0.012, 2.0) - pow(min(w.y, 0.0) / 0.018, 2.0));
  float n = gnoise(vec3(w.x * 16.0, t * 1.6, u_seed)) * 0.5 + 0.5;
  float n2 = gnoise(vec3(w.x * 37.0, t * 4.0, u_seed + 3.0)) * 0.5 + 0.5;
  return across * depth * (0.15 + 1.6 * n * n * n + 0.3 * n2);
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
  vec4 s = (from.y < 0.0 || from.x < 0.0 || from.x > 1.0) ? vec4(0.0) : S(u_vel, from);
  vec2 v = s.xy * exp(-0.4 * u_dt);
  float temp = s.z, soot = s.w;

  // Patchy cooling that rises with the flames: where it is strong, the flame tips break off.
  vec2 w = toWorld(uv);
  float cn = gnoise(vec3(w.x * 9.0, w.y * 6.0 + u_time * 1.6, u_time * 0.4 + u_seed)) * 0.5 + 0.5;
  float cn2 = gnoise(vec3(w.x * 14.0, w.y * 9.0 + u_time * 2.4, u_time * 0.8 + u_seed + 5.0)) * 0.5 + 0.5;
  float cool = 1.3 + u_flicker * 4.5 * (cn * cn + 0.6 * cn2 * cn2);
  float lost = temp * (1.0 - exp(-cool * u_dt));
  temp -= lost;
  // Cooling flame gas leaves soot behind; soot thins slowly.
  soot += lost * 0.6 * u_smoke * smoothstep(0.15, 0.6, temp + lost);
  soot *= exp(-0.25 * u_dt);

  float c = S(u_curl, uv).x;
  vec2 g = vec2(abs(S(u_curl, uv + dx).x) - abs(S(u_curl, uv - dx).x), abs(S(u_curl, uv + dy).x) - abs(S(u_curl, uv - dy).x));
  g /= length(g) + 1e-5;
  v += u_swirl * 18.0 * CELL * c * vec2(g.y, -g.x) * u_dt;

  // Buoyancy: hot gas rises; the wind leans it over.
  v.y -= (1.3 + 2.2 * u_heat) * temp * u_dt;
  v.x += u_wind * 0.35 * min(temp + soot * 0.5, 1.0) * u_dt;
  vec2 gust = vec2(gnoise(vec3(w * 5.0, u_time * 1.2 + u_seed)), gnoise(vec3(w * 5.0 + 9.0, u_time * 1.2 + u_seed)));
  v += gust * (0.9 * u_flicker * min(temp, 1.0) + 0.25 * u_flicker) * u_dt;

  float f = fuel(uv, u_time);
  temp += f * (9.0 + 9.0 * u_heat) * u_dt;
  v = mix(v, vec2(v.x * 0.7, -0.25), min(f * 0.25, 1.0));
  if (uv.y > BED + 0.03) { v *= 0.5; temp *= 0.5; }
  return vec4(v, min(temp, 3.0), soot);
}`,
      },
      {
        to: 'div',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_vel, uv).xy;
  // Open at the sides and the top, so the fire draws in fresh air; solid ground below.
  float l = uv.x - u_texel.x < 0.0 ? c.x : S(u_vel, uv - dx).x;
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
  float l = uv.x - u_texel.x < 0.0 ? 0.0 : S(u_prs, uv - dx).x;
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
  float l = uv.x - u_texel.x < 0.0 ? 0.0 : S(u_prs, uv - dx).x;
  float r = uv.x + u_texel.x > 1.0 ? 0.0 : S(u_prs, uv + dx).x;
  float t = uv.y - u_texel.y < 0.0 ? 0.0 : S(u_prs, uv - dy).x;
  float b = uv.y + u_texel.y > 1.0 ? c : S(u_prs, uv + dy).x;
  vec2 v = s.xy - vec2(r - l, b - t) * 0.5 / CELL;
  if (uv.y > 1.0 - u_texel.y) v.y = min(v.y, 0.0);
  return vec4(v, s.zw);
}`,
      },
    ],
    display: /* glsl */ `
float flipT;
vec3 pal(float t) { return toLinear(ramp(mix(t, 1.0 - t, flipT))); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  flipT = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  vec4 s = S(u_vel, uv);
  float temp = max(s.z, 0.0);
  float soot = max(s.w, 0.0);

  // Glow: the fire lights the air around it. A few wide taps of the temperature.
  float glow = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785 + 0.4;
    glow += max(S(u_vel, uv + toUv(vec2(cos(a), sin(a)) * 0.05)).z, 0.0);
    glow += max(S(u_vel, uv + toUv(vec2(cos(a + 0.4), sin(a + 0.4)) * 0.12)).z, 0.0) * 0.6;
  }
  glow /= 12.8;

  vec3 col = pal(0.05) * 0.02 + pal(0.35) * glow * 0.12;
  // Soot hides what is behind it.
  col *= exp(-soot * 1.5);
  col += vec3(0.02, 0.018, 0.016) * smoothstep(0.0, 1.0, soot) * (0.4 + glow);

  // Emission from temperature: deep red at the fringes to white-yellow at the core.
  float t = clamp(temp / 1.8, 0.0, 1.0);
  vec3 flame = pal(0.12 + 0.88 * t) * pow(t, 2.2) * 5.0 * smoothstep(0.04, 0.25, t);
  col += flame * exp(-soot * 0.4);

  // Ground: dark earth, lit warmly near the fire.
  float ground = smoothstep(BED + 0.03, BED + 0.05, uv.y);
  vec2 gw = toWorld(uv - vec2(0.5, BED));
  vec3 earth = vec3(0.012, 0.01, 0.009) * (0.75 + 0.5 * vnoise(gw * 40.0));
  earth += pal(0.45) * (glow * 0.5 + 0.06) * exp(-length(gw * vec2(1.0, 3.0)) * 4.0);
  col = mix(col, earth, ground * (1.0 - smoothstep(0.3, 1.5, temp)));

  // Logs: charred cylinders lying across the bed, glowing where they burn.
  if (u_logs) {
    float hw = 0.08 + 0.3 * u_width;
    vec3 logsCol = vec3(0.0);
    float cover = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float ang = (fi - 1.0) * 0.22 + 0.08 * (hash11(fi + seedInt()) - 0.5);
      vec2 q = rot(ang) * (gw - vec2((fi - 1.0) * hw * 0.35, 0.032 - 0.006 * fi));
      float r = 0.016 + 0.004 * fi;
      float across = q.y / r;
      float inside = smoothstep(1.0, 0.9, abs(across)) * smoothstep(hw * 0.75 + 0.02, hw * 0.75 - 0.01, abs(q.x));
      // Round shading: lit from the fire above, dark below.
      float shade = clamp(0.5 - 0.5 * across, 0.0, 1.0);
      float bark = 0.6 + 0.4 * vnoise(vec2(q.x * 160.0, across * 3.0) + fi * 9.0);
      float vein = 1.0 - abs(2.0 * vnoise(vec2(q.x * 70.0, across * 2.5) + fi * 4.0) - 1.0);
      float ember = smoothstep(0.82, 0.97, vein) * (0.5 + 0.5 * sin(u_time * 2.0 + q.x * 30.0 + fi)) * (0.3 + 0.7 * shade);
      vec3 wood = vec3(0.03, 0.022, 0.018) * bark * (0.3 + 0.7 * shade) + pal(0.6) * ember * (0.6 + glow) * 1.2;
      logsCol = mix(logsCol, wood, inside);
      cover = max(cover, inside);
    }
    col = mix(col, logsCol, cover * (1.0 - 0.6 * smoothstep(0.6, 1.6, temp)));
  }

  col = softClip(col, 0.82);
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
