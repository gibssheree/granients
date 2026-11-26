import { defineSim } from '@/engine/sim';

/**
 * Rain on a pool, seen from above. The surface height obeys the wave equation on a grid: each
 * cell is pulled toward the average of its neighbours, so a disturbance spreads as rings that
 * cross, reflect off the edges and slowly die away. The picture is the tiled pool floor bent by
 * the slope of the water, with light gathered on the crests and a glint from the sky.
 */

/** Simulation steps per 1/60 s: a finer grid needs more of them to carry waves at the same speed. */
const substepsFor = (detail: number) => (detail > 300 ? 3 : 2);

const RIPPLE_COMMON = /* glsl */ `
#define GRID min(u_simSize.x, u_simSize.y)                 // cells along the short side
#define SUBSTEPS (GRID > 300.0 ? 3.0 : 2.0)                // must match substepsFor
vec2 toShort(vec2 d) { return d * u_simSize / GRID; }      // uv -> lengths in short sides of the artwork
`;

export const generators = [
  defineSim({
    id: 'liquid.ripples',
    name: 'Water ripples',
    grid: (p) => Number(p.detail),
    substeps: (p) => substepsFor(Number(p.detail)),
    warmup: 260,
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#06315c', '#0f6fae', '#2fb3d4', '#b9f0ee'], moods: ['cool'] },
    params: {
      rain: { type: 'float', label: 'Rain', group: 'motion', unit: 'drops/s', hint: 'How many drops land each second.', default: 2.2, min: 0.3, max: 8, rand: [1.2, 3.5] },
      dropSize: { type: 'float', label: 'Drop size', group: 'shape', default: 1, min: 0.4, max: 2.5, rand: [0.7, 1.5] },
      speed: { type: 'float', label: 'Wave speed', group: 'motion', default: 0.8, min: 0.3, max: 1, rand: [0.6, 1] },
      calm: { type: 'float', label: 'Calming', group: 'motion', hint: 'How quickly rings die away.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.55] },
      refraction: { type: 'float', label: 'Refraction', group: 'distort', hint: 'How much the floor of the pool appears to bend.', default: 1, min: 0, max: 2.5, rand: [0.7, 1.5] },
      tiles: { type: 'float', label: 'Floor tiles', group: 'texture', hint: 'Tiles along the short side. 0 gives a plain floor.', default: 7, min: 0, max: 30, step: 1, rand: [5, 11] },
      light: { type: 'float', label: 'Light', group: 'light', hint: 'Bright lines where the ripples focus the light, and the glint from the sky.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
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
    // x: height of the water surface, y: how fast it is rising.
    buffers: { wave: { filter: 'linear' } },
    common: RIPPLE_COMMON,
    passes: [
      {
        to: 'wave',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_wave, uv).xy;
  // Neighbours weighted so that rings come out round rather than diamond-shaped.
  float near = S(u_wave, uv + dx).x + S(u_wave, uv - dx).x + S(u_wave, uv + dy).x + S(u_wave, uv - dy).x;
  float far = S(u_wave, uv + dx + dy).x + S(u_wave, uv - dx + dy).x + S(u_wave, uv + dx - dy).x + S(u_wave, uv - dx - dy).x;
  float pull = 0.5 * near + 0.25 * far - 3.0 * c.x;

  // Cells crossed per step, for a wave speed given in short sides per second.
  float cells = 0.3 * u_speed * GRID / (60.0 * SUBSTEPS);
  float c2 = min(0.45, cells * cells);
  float v = (c.y + c2 * pull) * (1.0 - 0.0003 - 0.004 * u_calm);
  float h = (c.x + v) * 0.9995;

  // Raindrops. Six "clouds" each drop at a steady rhythm from seeded places; the rhythm divides
  // the loop evenly, so the same rain falls on every pass of the timeline.
  float t = float(u_stepIndex) / (60.0 * SUBSTEPS);
  float dt = 1.0 / (60.0 * SUBSTEPS);
  float s = floor(u_seed);
  for (int k = 0; k < 6; k++) {
    float f = float(k);
    float count = max(1.0, floor(u_rain * u_duration / 6.0 + 0.5 + 0.4 * (hash11(f + 3.0 + s) - 0.5)));
    float every = u_duration / count;
    float shift = hash11(f * 5.0 + 1.0 + s) * every;
    float now = floor((t + shift) / every), before = floor((t - dt + shift) / every);
    if (now != before) {
      float j = mod(now, count);
      vec2 pos = vec2(hash11(f * 97.0 + j * 13.0 + 11.0 + s), hash11(f * 61.0 + j * 29.0 + 23.0 + s));
      float size = 0.026 * u_dropSize * (0.7 + 0.7 * hash11(f * 41.0 + j * 7.0 + 5.0 + s));
      vec2 d = toShort(uv - pos);
      float q = dot(d, d) / (size * size);
      // A dent with a raised rim: it moves water aside without adding or removing any.
      h -= 1.5 * (1.0 - q) * exp(-q);
    }
  }
  return vec4(h, v, 0.0, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
vec3 poolFloor(vec2 uv) {
  float depth = 0.5 + 0.5 * loopNoise(uv * aspect() * 1.3 + u_seed, 0.0);
  float tone = mix(0.3, 0.62, depth);
  vec3 col = toLinear(ramp(tone));
  if (u_tiles >= 1.0) {
    vec2 g = uv * u_resolution / min(u_resolution.x, u_resolution.y) * u_tiles;
    vec2 id = floor(g), f = fract(g);
    // Each tile is glazed a slightly lighter or darker shade of the same colour; grout lines are pale.
    col *= 1.0 + 0.34 * (hash21(id + floor(u_seed)) - 0.5);
    float grout = 1.0 - smoothstep(0.02, 0.045, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    col = mix(col, toLinear(ramp(0.97)), grout * 0.5);
  }
  return col;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  float h = S(u_wave, uv).x;
  float hl = S(u_wave, uv - dx).x, hr = S(u_wave, uv + dx).x, hu = S(u_wave, uv - dy).x, hd = S(u_wave, uv + dy).x;
  // Slope in artwork heights, so the look does not depend on the grid size.
  vec2 slope = vec2(hr - hl, hd - hu) * 0.5 * GRID / 256.0;
  float curve = (hl + hr + hu + hd - 4.0 * h) * (GRID / 256.0) * (GRID / 256.0);

  vec2 bend = slope * u_refraction * 0.42 / aspect();
  vec3 col = poolFloor(uv + bend);

  // Crests focus light on the floor; troughs spread it out.
  float focus = clamp(-curve * 9.0, -0.7, 2.5);
  col *= 1.0 + u_light * (0.5 * focus + 1.6 * clamp(h, -0.3, 0.3));
  col += toLinear(ramp(1.0)) * pow(max(focus, 0.0), 2.0) * u_light * 0.12;

  // The sky, glinting on slopes that face it.
  vec3 n = normalize(vec3(-slope * 10.0, 1.0));
  float glint = pow(max(dot(n, normalize(vec3(-0.35, -0.5, 0.79))), 0.0), 60.0);
  col += vec3(1.0) * glint * u_light * 0.7;
  col *= 1.08 - 0.4 * dot(uv - 0.5, uv - 0.5);

  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.85) col *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
