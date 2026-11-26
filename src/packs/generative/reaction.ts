import { defineSim } from '@/engine/sim';

/**
 * Gray–Scott reaction–diffusion: two chemicals spread at different rates, one feeding on the
 * other. Depending on the feed and kill rates the second chemical grows into coral, a maze,
 * dividing cells or worms. Started from seeded drops, run on until the pattern has formed, and
 * shown through the palette with a little relief lighting.
 */

const PRESETS: Record<string, [number, number]> = {
  coral: [0.0545, 0.062],
  maze: [0.029, 0.057],
  mitosis: [0.03, 0.062],
  worms: [0.046, 0.063],
  holes: [0.039, 0.058],
  waves: [0.026, 0.051],
};

export const generators = [
  defineSim({
    id: 'generative.reaction',
    name: 'Reaction–diffusion',
    grid: (p) => Number(p.scale),
    // Warm-up steps run one reaction step each, so this many grow the pattern across the picture.
    warmup: 3600,
    substeps: (p) => Number(p.speed),
    palette: { mode: 'ramp', min: 2, max: 10, default: ['#f7f3e3', '#f2c14e', '#f78154', '#b33f62', '#3d1e4f', '#120b1f'] },
    params: {
      pattern: {
        type: 'select',
        label: 'Pattern',
        group: 'shape',
        default: 'coral',
        options: [
          { value: 'coral', label: 'Coral' },
          { value: 'maze', label: 'Maze' },
          { value: 'mitosis', label: 'Dividing spots' },
          { value: 'worms', label: 'Worms' },
          { value: 'holes', label: 'Holes' },
          { value: 'waves', label: 'Turbulent waves' },
        ],
        rand: ['coral', 'maze', 'mitosis', 'worms', 'holes'],
        animatable: false,
      },
      drops: { type: 'int', label: 'Starting drops', group: 'shape', default: 36, min: 1, max: 60, rand: [20, 50], animatable: false },
      variation: { type: 'float', label: 'Variation', group: 'shape', hint: 'Lets the pattern change gradually across the picture.', default: 0.35, min: 0, max: 1, rand: [0.1, 0.6] },
      relief: { type: 'float', label: 'Relief', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      contrast: { type: 'float', label: 'Contrast', group: 'color', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      speed: { type: 'int', label: 'Speed', group: 'motion', hint: 'Reaction steps per frame.', default: 8, min: 1, max: 24, rand: [5, 12] },
      scale: {
        type: 'select',
        label: 'Pattern size',
        group: 'render',
        hint: 'Grid cells along the short side; fewer cells give a coarser pattern. Changing it restarts the run.',
        default: '256',
        animatable: false,
        options: [
          { value: '160', label: 'Large' },
          { value: '256', label: 'Medium' },
          { value: '384', label: 'Fine' },
        ],
        rand: ['160', '256', '256', '384'],
      },
    },
    buffers: { rd: { filter: 'linear', wrap: 'repeat' } },
    common: /* glsl */ `
vec2 feedKill(vec2 uv) {
  vec2 base;
  if (u_pattern == 0) base = vec2(${PRESETS.coral.join(', ')});
  else if (u_pattern == 1) base = vec2(${PRESETS.maze.join(', ')});
  else if (u_pattern == 2) base = vec2(${PRESETS.mitosis.join(', ')});
  else if (u_pattern == 3) base = vec2(${PRESETS.worms.join(', ')});
  else if (u_pattern == 4) base = vec2(${PRESETS.holes.join(', ')});
  else base = vec2(${PRESETS.waves.join(', ')});
  float s = floor(u_seed);
  // A slow drift through time and a gentle gradient across the picture keep it alive and varied.
  float n = gnoise(vec3(uv * vec2(u_simSize.x / u_simSize.y, 1.0) * 1.3 + s, 0.02 * u_time));
  // Kept small: the patterns live in narrow bands of feed and kill rates.
  return base + u_variation * vec2(0.0015 * n, 0.0006 * n) + vec2(0.0, 0.00025 * sin(u_time * 0.21));
}
`,
    init: {
      rd: /* glsl */ `
vec4 init(vec2 uv) {
  float s = floor(u_seed);
  vec2 asp = vec2(u_simSize.x / u_simSize.y, 1.0);
  float b = 0.0;
  for (int i = 0; i < 60; i++) {
    if (i >= u_drops) break;
    float f = float(i);
    vec2 at = vec2(hash11(f * 3.0 + s), hash11(f * 7.0 + s + 2.0));
    float r = mix(0.012, 0.045, hash11(f * 11.0 + s + 5.0));
    vec2 d = (uv - at) * asp;
    b = max(b, step(length(d), r));
  }
  float n = hash21(uv * u_simSize + s);
  return vec4(1.0, b * (0.85 + 0.15 * n), 0.0, 1.0);
}`,
    },
    passes: [
      {
        to: 'rd',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec2 dx = vec2(u_texel.x, 0.0), dy = vec2(0.0, u_texel.y);
  vec2 c = S(u_rd, uv).xy;
  vec2 lap = -c
    + 0.2 * (S(u_rd, uv + dx).xy + S(u_rd, uv - dx).xy + S(u_rd, uv + dy).xy + S(u_rd, uv - dy).xy)
    + 0.05 * (S(u_rd, uv + dx + dy).xy + S(u_rd, uv + dx - dy).xy + S(u_rd, uv - dx + dy).xy + S(u_rd, uv - dx - dy).xy);
  vec2 fk = feedKill(uv);
  float a = c.x, b = c.y;
  float r = a * b * b;
  a += 1.0 * lap.x - r + fk.x * (1.0 - a);
  b += 0.5 * lap.y + r - (fk.y + fk.x) * b;
  return vec4(clamp(a, 0.0, 1.0), clamp(b, 0.0, 1.0), 0.0, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 t = u_texel;
  float b = S(u_rd, uv).y;
  float bx = S(u_rd, uv + vec2(t.x, 0.0)).y - S(u_rd, uv - vec2(t.x, 0.0)).y;
  float by = S(u_rd, uv + vec2(0.0, t.y)).y - S(u_rd, uv - vec2(0.0, t.y)).y;
  float v = pow(clamp(b / mix(0.5, 0.3, u_contrast), 0.0, 1.0), 0.75);
  vec3 col = toLinear(ramp(v));
  vec3 n = normalize(vec3(-bx * 6.0 * u_relief, by * 6.0 * u_relief, 1.0));
  vec3 l = normalize(vec3(-0.5, 0.6, 0.7));
  float diff = dot(n, l);
  float spec = pow(max(dot(reflect(-l, n), vec3(0.0, 0.0, 1.0)), 0.0), 24.0);
  col *= mix(1.0, 0.55 + 0.6 * diff, u_relief);
  col += vec3(spec) * 0.25 * u_relief * v;
  return vec4(toSrgb(col), 1.0);
}`,
  }),
];
