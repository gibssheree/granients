import { defineSim } from '@/engine/sim';
import { GRID_COMMON } from './smoke';

/**
 * Rain on a dark lake at dusk, seen from the shore. The water surface obeys the wave equation, but
 * on a grid laid out in perspective: each row of cells stands for a strip of lake at its true
 * distance, so cells far away are wide and deep and near ones small. Waves are carried with the
 * right speed for that spacing, so near rings sweep outward quickly and distant ones barely creep,
 * as they would. The picture reflects the twilight sky, the far shore and its lit windows in the
 * rippled surface, with the Fresnel brightening of water seen at a grazing angle.
 */

const SUBSTEPS = 3;

export const generators = [
  defineSim({
    id: 'nature.water',
    name: 'Rain on a lake',
    grid: (p) => Number(p.detail),
    substeps: SUBSTEPS,
    warmup: 200,
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#070b1c', '#1a2650', '#4a4a86', '#b8708a', '#ffb070'], moods: ['cool', 'warm', 'soft', 'vivid'] },
    params: {
      horizon: { type: 'float', label: 'Horizon', group: 'shape', hint: 'Height of the far shore, from the top (0) to the bottom (1).', default: 0.4, min: 0.2, max: 0.6, rand: [0.32, 0.48] },
      rain: { type: 'float', label: 'Rain', group: 'motion', unit: 'drops/s', hint: 'Drops landing in view each second.', default: 9, min: 1, max: 20, rand: [5, 13] },
      dropSize: { type: 'float', label: 'Drop size', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.7, 1.4] },
      speed: { type: 'float', label: 'Wave speed', group: 'motion', default: 0.8, min: 0.3, max: 1, rand: [0.6, 1] },
      calm: { type: 'float', label: 'Calming', group: 'motion', hint: 'How quickly rings die away.', default: 0.4, min: 0, max: 1, rand: [0.25, 0.6] },
      lights: { type: 'float', label: 'Shore lights', group: 'light', hint: 'Lit windows along the far shore.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.9] },
      moon: { type: 'point', label: 'Moon', group: 'light', hint: 'Drag the moon on the canvas.', default: [0.7, 0.16], rand: { x: [0.2, 0.8], y: [0.08, 0.22] } },
      detail: {
        type: 'select',
        label: 'Detail',
        group: 'render',
        hint: 'Grid size. Changing it restarts the simulation.',
        default: '384',
        animatable: false,
        options: [
          { value: '256', label: 'Low' },
          { value: '384', label: 'Medium' },
          { value: '512', label: 'High' },
        ],
      },
    },
    // x: height of the water, y: how fast it is rising.
    buffers: { wave: { filter: 'linear' } },
    common: /* glsl */ `
${GRID_COMMON}
#define SUBSTEPS ${SUBSTEPS}.0
const float K = 0.62;   // 1 / focal length
const float CAMH = 1.0; // height of the eye above the water
float AR() { return u_simSize.x / u_simSize.y; }
// Distance to the water seen at a row of the screen (uv.y below the horizon).
float depthAt(float v) { return CAMH / max((v - u_horizon) * K, 1e-4); }
float zNear() { return depthAt(1.0); }
`,
    passes: [
      {
        to: 'wave',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  if (uv.y < u_horizon + 3.0 * u_texel.y) return vec4(0.0);
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_wave, uv).xy;
  float z = depthAt(uv.y);
  float zu = depthAt(uv.y - u_texel.y);   // the next row away from the viewer
  float zd = depthAt(uv.y + u_texel.y);   // the next row toward the viewer
  // Spacing of the cells in metres of lake: across, and toward and away.
  float sx = K * z / u_simSize.y;
  float su = zu - z, sd = z - zd;
  // Wave speed chosen so the nearest row stays stable; everything further is slower in cells.
  float cdt = 0.55 * u_speed * K * zNear() / u_simSize.y;
  float hl = S(u_wave, uv - dx).x, hr = S(u_wave, uv + dx).x;
  float hu = S(u_wave, uv - dy).x, hd = uv.y + u_texel.y > 1.0 ? c.x : S(u_wave, uv + dy).x;
  float lap = (hl + hr - 2.0 * c.x) / (sx * sx) + ((hu - c.x) / su - (c.x - hd) / sd) / (0.5 * (su + sd));
  float v = (c.y + cdt * cdt * lap) * (1.0 - 0.0004 - 0.006 * u_calm);
  float h = (c.x + v) * 0.9996;
  // Soak up waves at the left, right and bottom edges, as if the lake went on.
  float edge = min(min(uv.x, 1.0 - uv.x) * AR(), 1.0 - uv.y);
  float sponge = smoothstep(0.0, 0.04, edge);
  h *= mix(0.9, 1.0, sponge);
  v *= mix(0.9, 1.0, sponge);

  // Raindrops: 24 streams, each landing at a steady rhythm in seeded places.
  float t = float(u_stepIndex) / (60.0 * SUBSTEPS);
  float dt = 1.0 / (60.0 * SUBSTEPS);
  float s = seedInt();
  for (int k = 0; k < 24; k++) {
    float f = float(k);
    float every = 24.0 / max(u_rain, 0.1) * (0.8 + 0.4 * hash11(f + 3.0 + s));
    float shift = hash11(f * 5.0 + 1.0 + s) * every;
    float now = floor((t + shift) / every), before = floor((t - dt + shift) / every);
    if (now != before) {
      vec2 pos = vec2(hash11(f * 97.0 + now * 13.0 + 11.0 + s), u_horizon + 0.04 + (1.0 - u_horizon - 0.04) * pow(hash11(f * 61.0 + now * 29.0 + 23.0 + s), 0.8));
      float zp = depthAt(pos.y);
      float r = 0.035 * u_dropSize * (0.6 + 0.8 * hash11(f * 41.0 + now * 7.0 + 5.0 + s));
      // Offsets on the water, in metres.
      vec2 w = vec2((uv.x - pos.x) * AR() * K * z, z - zp);
      float q = dot(w, w) / (r * r);
      // A dent with a raised rim. Far drops are smaller than a cell: keep their energy modest.
      float cells = r / sx;
      h -= 1.2 * min(1.0, cells * 0.7) * (1.0 - q) * exp(-q);
    }
  }
  return vec4(h, v, 0.0, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
float g_flip;
vec3 pal(float t) { return toLinear(ramp(mix(t, 1.0 - t, g_flip))); }

// Height of the far shore above the horizon, as an angle, along the horizon.
float shoreAt(float x) {
  float s = seedInt();
  float h = 0.006 + 0.022 * (0.5 + 0.5 * gnoise(vec3(x * 1.6, s, 0.5))) + 0.008 * (0.5 + 0.5 * gnoise(vec3(x * 7.0, s, 1.5)));
  // Trees along the top.
  float tree = vnoise(vec2(x * 160.0, s));
  return h + 0.006 * tree * tree;
}

vec3 sky(vec3 d) {
  float e = d.y;
  vec3 col = mix(pal(0.75), pal(0.42), smoothstep(0.0, 0.18, e));
  col = mix(col, pal(0.12), smoothstep(0.12, 0.6, e));
  col = mix(col, pal(0.95) * 1.2, exp(-max(e, 0.0) * 40.0) * 0.5);
  // The moon and its halo.
  vec3 md = normalize(vec3((u_moon.x - 0.5) * AR() * K, (u_horizon - u_moon.y) * K, 1.0));
  float m = dot(d, md);
  col += vec3(1.0, 0.95, 0.85) * (smoothstep(0.99993, 0.99996, m) * 2.0 + pow(max(m, 0.0), 4000.0) * 0.3 + pow(max(m, 0.0), 120.0) * 0.05);
  // The far shore: a dark band of land and trees, with a few lit windows at its foot.
  float x = d.x / max(d.z, 1e-3);
  float sh = shoreAt(x);
  float land = smoothstep(sh + 0.0015, sh - 0.0015, e) * step(-0.001, e);
  vec3 landCol = pal(0.02) * 0.5;
  float cell = floor(x * 60.0);
  float on = step(1.0 - 0.18 * u_lights, hash11(cell + seedInt() * 3.0));
  float wx = fract(x * 60.0) - 0.5;
  float wy = e - 0.004 - 0.006 * hash11(cell + 7.0);
  float win = on * exp(-(wx * wx) / 0.006 - wy * wy / 0.000004);
  landCol += vec3(1.0, 0.62, 0.28) * win * 3.0;
  return mix(col, landCol, land);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_flip = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  vec3 rd = normalize(vec3((uv.x - 0.5) * AR() * K, (u_horizon - uv.y) * K, 1.0));
  vec3 col;
  if (uv.y <= u_horizon) {
    col = sky(rd);
  } else {
    vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
    float z = depthAt(uv.y);
    float sx = K * z / u_simSize.y;
    float zu = depthAt(uv.y - u_texel.y), zd = depthAt(uv.y + u_texel.y);
    float hl = S(u_wave, uv - dx).x, hr = S(u_wave, uv + dx).x;
    float hu = S(u_wave, uv - dy).x, hd = S(u_wave, uv + dy).x;
    // Slope of the water in metres per metre. Heights are in millimetres-ish units.
    float A = 0.011;
    vec2 slope = vec2((hr - hl) / (2.0 * sx), (hu - hd) / (zu - zd)) * A;
    // Very far away the grid cannot show ripples; let the surface settle to a soft shimmer.
    slope *= smoothstep(0.0, 0.02, uv.y - u_horizon);
    // A faint breeze roughens the water between the rings, so the moon draws a broken path.
    vec2 wp = vec2((uv.x - 0.5) * AR() * K * z, z) * 5.0;
    float e = 0.05;
    float b0 = gnoise(vec3(wp * vec2(1.0, 2.0), u_time * 0.6 + u_seed));
    float bx = gnoise(vec3((wp + vec2(e, 0.0)) * vec2(1.0, 2.0), u_time * 0.6 + u_seed));
    float bz = gnoise(vec3((wp + vec2(0.0, e)) * vec2(1.0, 2.0), u_time * 0.6 + u_seed));
    slope += vec2(bx - b0, bz - b0) / e * 0.0045 * smoothstep(0.02, 0.22, uv.y - u_horizon);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 r = reflect(rd, n);
    r.y = abs(r.y);
    float facing = max(dot(n, -rd), 0.0);
    float fres = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
    vec3 body = pal(0.05) * 0.25;
    col = mix(body, sky(r), fres);
  }
  // Rain: faint streaks falling through the air.
  vec2 rp = fragCoord / u_unit;
  rp.x += rp.y * 0.1;
  vec2 g = vec2(rp.x / 6.0, rp.y / 80.0 - u_time * 9.0);
  vec2 id = floor(g);
  vec2 h = hash22(id + seedInt());
  float fx = abs(fract(g.x) - 0.2 - 0.6 * h.x) * 6.0;
  float fy = fract(g.y + h.y);
  float streak = step(0.75, hash21(id + 9.0)) * smoothstep(0.7, 0.0, fx) * smoothstep(0.0, 0.05, fy) * smoothstep(0.4, 0.15, fy);
  col += pal(0.7) * streak * 0.05;
  col = softClip(col, 0.85);
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
