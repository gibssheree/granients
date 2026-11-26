import { defineShader } from '@/engine/shader';

/** Gradients built from soft shapes and bent surfaces: glass panes, glossy liquid, sky, blurred shapes, displacement. */
export const generators = [
  defineShader({
    id: 'gradient.glass',
    name: 'Glass',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#ff5f6d', '#ffc371', '#7b61ff', '#22d3ee', '#ff4fd8'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      panes: { type: 'int', label: 'Panes', group: 'shape', default: 3, min: 1, max: 5, rand: [2, 4] },
      shape: {
        type: 'select',
        label: 'Pane shape',
        group: 'shape',
        default: 'rounded',
        options: [
          { value: 'rounded', label: 'Rounded' },
          { value: 'circle', label: 'Circle' },
        ],
        rand: ['rounded', 'circle'],
      },
      size: { type: 'float', label: 'Pane size', group: 'shape', default: 0.34, min: 0.12, max: 0.6, rand: [0.26, 0.44] },
      frost: { type: 'float', label: 'Frost', group: 'texture', hint: 'How much each pane blurs what is behind it.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
      bend: { type: 'float', label: 'Refraction', group: 'distort', hint: 'How much each pane shifts what is behind it.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      milk: { type: 'float', label: 'Tint', group: 'color', hint: 'Adds a milky white to the glass.', default: 0.28, min: 0, max: 0.8, rand: [0.15, 0.4] },
      rim: { type: 'float', label: 'Edge light', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
// Soft colour blobs. 'blur' widens every blob, which blurs the whole field for free.
vec3 glassField(vec2 p, float blur) {
  vec3 acc = vec3(0.0);
  float total = 0.0, s = floor(u_seed), ar = aspect().x;
  for (int i = 0; i < 12; i++) {
    if (i >= u_colorCount) break;
    float f = float(i);
    vec2 c = (vec2(hash11(f * 3.0 + 1.0 + s), hash11(f * 5.0 + 2.0 + s)) - 0.5) * vec2(ar, 1.0) * 0.95;
    c += 0.2 * vec2(sin(TAU * cyc(0.03 * u_speed) * u_phase + f * 2.1), cos(TAU * cyc(0.025 * u_speed) * u_phase + f * 1.3));
    float r = 0.3 + blur;
    float w = exp(-dot(p - c, p - c) / (r * r));
    acc += toLinear(u_colors[i]) * w;
    total += w;
  }
  return acc / max(total, 1e-4);
}

float glassPane(vec2 q, float size, float kind) {
  if (u_shape == 1) return length(q) - size * (0.75 + 0.25 * kind);
  vec2 b = size * vec2(0.62 + 0.5 * kind, 0.95 - 0.35 * kind);
  float r = size * 0.28;
  vec2 d = abs(q) - b + r;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float px = 1.0 / u_resolution.y, s = floor(u_seed), ar = aspect().x;
  vec3 col = glassField(p, 0.0);
  for (int i = 0; i < 5; i++) {
    if (i >= u_panes) break;
    float f = float(i);
    float k = hash11(f * 7.0 + 30.0 + s);
    vec2 c = (vec2(hash11(f * 11.0 + 40.0 + s), hash11(f * 13.0 + 50.0 + s)) - 0.5) * vec2(ar * 0.7, 0.6);
    c += 0.1 * vec2(cos(TAU * cyc(0.035 * u_speed) * u_phase + f * 1.9), sin(TAU * cyc(0.03 * u_speed) * u_phase + f * 2.7));
    vec2 q = rot((k - 0.5) * 0.5) * (p - c);
    float d = glassPane(q, u_size, k);
    float inside = smoothstep(px * 1.5, -px * 1.5, d);
    // What the pane shows: the field behind it, shifted toward the pane centre and frosted.
    vec3 seen = glassField(c + (p - c) * (1.0 - 0.3 * u_bend) + 0.05 * u_bend, u_frost * 0.45);
    seen = mix(seen, vec3(1.0), u_milk * 0.5);
    float edge = smoothstep(u_size * 0.09, 0.0, -d) * inside;
    seen += u_rim * edge * (0.25 + 0.3 * clamp(dot(normalize(q + 1e-5), vec2(-0.6, -0.8)), -0.5, 1.0));
    col *= 1.0 - 0.22 * smoothstep(u_size * 0.16, 0.0, d) * (1.0 - inside);   // soft shadow
    col = mix(col, seen, inside);
  }
  return vec4(toSrgb(col), 1.0);
}
`,
  }),

  defineShader({
    id: 'gradient.liquid',
    name: 'Liquid',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#0b1d51', '#1b6ca8', '#3ec1d3', '#f6f7d7', '#ff9a00', '#ff165d'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 0.9, min: 0.3, max: 3, rand: [0.6, 1.5] },
      angle: { type: 'angle', label: 'Angle', group: 'shape', default: 35, rand: [0, 360] },
      folds: { type: 'int', label: 'Folds', group: 'distort', default: 4, min: 1, max: 6, rand: [3, 5] },
      turbulence: { type: 'float', label: 'Turbulence', group: 'distort', default: 1, min: 0.2, max: 2, rand: [0.7, 1.4] },
      bands: { type: 'float', label: 'Colour bands', group: 'color', default: 0.9, min: 0.2, max: 3, rand: [0.6, 1.4] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', hint: 'Bright wet highlights.', default: 0.65, min: 0, max: 1, rand: [0.45, 0.85] },
      depth: { type: 'float', label: 'Depth', group: 'light', hint: 'How thick the liquid looks.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
float liquidHeight(vec2 p) {
  float a = TAU * cyc(0.04 * u_speed) * u_phase;
  for (int i = 1; i <= 6; i++) {
    if (i > u_folds) break;
    float f = float(i), k = u_turbulence * 0.6 / f;
    p.x += k * sin(f * p.y + a + u_seed + 0.3 * f);
    p.y += k * cos(f * p.x - a + u_seed * 1.7 + 0.7 * f);
  }
  return sin(u_bands * (p.x * 0.8 + p.y * 0.6));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = rot(u_angle) * ((uv - 0.5) * aspect()) * u_scale * 3.0;
  float e = 0.01;
  float h = liquidHeight(p);
  vec2 slope = vec2(liquidHeight(p + vec2(e, 0.0)) - h, liquidHeight(p + vec2(0.0, e)) - h) / e;
  vec3 n = normalize(vec3(-slope * (0.12 + 0.5 * u_depth), 1.0));
  vec3 light = normalize(vec3(-0.45, -0.6, 0.66));
  vec3 col = ramp(0.5 + 0.5 * h);
  col *= 0.72 + 0.4 * dot(n, light);
  float spec = pow(max(dot(reflect(-light, n), vec3(0.0, 0.0, 1.0)), 0.0), mix(10.0, 70.0, u_gloss));
  col += u_gloss * spec * 0.75;
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),

  defineShader({
    id: 'gradient.atmospheric',
    name: 'Atmospheric',
    palette: { mode: 'ramp', min: 2, max: 10, default: ['#0b1026', '#27296d', '#8a4fa3', '#ff7e79', '#ffc48a'], moods: ['warm', 'cool', 'vivid', 'soft'] },
    params: {
      horizon: { type: 'float', label: 'Horizon', group: 'shape', hint: 'Where the horizon sits, from the top (0) to the bottom (1).', default: 0.72, min: 0.3, max: 1, rand: [0.6, 0.85] },
      sun: { type: 'point', label: 'Sun', group: 'light', default: [0.66, 0.64], rand: { x: [0.2, 0.8], y: [0.45, 0.75] } },
      glow: { type: 'float', label: 'Sun glow', group: 'light', default: 0.8, min: 0, max: 1.5, rand: [0.5, 1.1] },
      haze: { type: 'float', label: 'Haze', group: 'texture', hint: 'Thicker air spreads the horizon colour upward.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      mist: { type: 'float', label: 'Mist', group: 'texture', hint: 'Drifting bands of fog along the horizon.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.7] },
      speed: { type: 'float', label: 'Mist drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.4, 1.3] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float ar = aspect().x;
  // The palette runs from the top of the sky (0) to the horizon (1).
  float alt = (u_horizon - uv.y) / max(u_horizon, 1e-3);
  float t = pow(1.0 - clamp(alt, 0.0, 1.0), 1.0 + 1.6 * (1.0 - u_haze));
  vec3 col = toLinear(ramp(t));
  if (alt < 0.0) {
    // Below the horizon: a dim, hazy reflection of the sky.
    float d = -alt * u_horizon / max(1.0 - u_horizon, 0.05);
    col = toLinear(ramp(1.0 - 0.45 * clamp(d, 0.0, 1.0))) * mix(0.75, 0.3, clamp(d, 0.0, 1.0));
  }
  vec2 d = (uv - u_sun) * vec2(ar, 1.0);
  float r = length(d);
  vec3 sunCol = mix(toLinear(ramp(1.0)), vec3(1.0, 0.94, 0.82), 0.6);
  float halo = 0.5 * exp(-r * (7.0 - 4.0 * u_haze)) + 1.3 * exp(-r * r * 1100.0);
  float band = exp(-abs(uv.y - u_horizon) * 10.0) * exp(-abs(d.x) * 1.8) * 0.35;
  float visible = alt < 0.0 ? 0.35 : 1.0;
  col += sunCol * u_glow * (halo * visible + band);

  float travel = 0.06 * u_speed * u_duration;
  float m = loopFbm(vec2(uv.x * ar * 1.5 + u_seed * 0.3, uv.y * 7.0), travel, 3) * 0.5 + 0.5;
  float near = exp(-pow((uv.y - u_horizon) / 0.15, 2.0));
  col = mix(col, mix(toLinear(ramp(1.0)), vec3(1.0), 0.35), u_mist * 0.6 * near * smoothstep(0.35, 0.8, m));

  float peak = max(col.r, max(col.g, col.b));
  col *= (1.0 - exp(-peak * 1.6)) / max(peak, 1e-4) * 1.12;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),

  defineShader({
    id: 'gradient.blurred',
    name: 'Blurred shapes',
    palette: { mode: 'discrete', min: 2, max: 8, default: ['#ff6b6b', '#ffd166', '#06d6a0', '#4d7cff', '#b16cff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#100c22' },
      shapes: { type: 'int', label: 'Shapes', group: 'shape', default: 5, min: 2, max: 8, rand: [4, 7] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 0.26, min: 0.08, max: 0.5, rand: [0.2, 0.34] },
      stretch: { type: 'float', label: 'Stretch', group: 'shape', hint: '0 gives circles, higher gives long pills.', default: 0.45, min: 0, max: 1, rand: [0.1, 0.8] },
      blur: { type: 'float', label: 'Blur', group: 'texture', hint: 'From crisp shapes to a soft wash.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      drift: { type: 'float', label: 'Drift', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
float pill(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0)) - r;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float ar = aspect().x, s = floor(u_seed);
  float soft = max(mix(0.002, 0.4, u_blur * u_blur), 1.5 / u_resolution.y);
  vec3 col = toLinear(u_background);
  for (int i = 0; i < 8; i++) {
    if (i >= u_shapes) break;
    float f = float(i);
    float r1 = hash11(f * 3.0 + 1.0 + s), r2 = hash11(f * 5.0 + 2.0 + s), r3 = hash11(f * 7.0 + 3.0 + s), r4 = hash11(f * 11.0 + 4.0 + s);
    vec2 c = (vec2(r1, r2) - 0.5) * vec2(ar, 1.0) * 0.9;
    c += u_drift * 0.25 * vec2(sin(TAU * cyc(0.03 * u_speed) * u_phase + r3 * TAU), cos(TAU * cyc(0.02 * u_speed) * u_phase + r4 * TAU));
    float turn = r3 * TAU + TAU * cyc(0.012 * u_speed) * u_phase * (r4 > 0.5 ? 1.0 : -1.0);
    vec2 arm = vec2(cos(turn), sin(turn)) * u_size * u_stretch * (0.5 + r4);
    float d = pill(p, c - arm, c + arm, u_size * (0.4 + 0.5 * r2));
    col = mix(col, toLinear(u_colors[i % max(u_colorCount, 1)]), smoothstep(soft, -soft, d) * 0.92);
  }
  return vec4(toSrgb(col), 1.0);
}
`,
  }),

  defineShader({
    id: 'gradient.displacement',
    name: 'Displacement',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#0f0c29', '#5b2bff', '#ff3d9a', '#ffb86b', '#fff1d0'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      pattern: {
        type: 'select',
        label: 'Pattern',
        group: 'shape',
        hint: 'The shape of the surface that bends the gradient.',
        default: 'waves',
        animatable: false,
        options: [
          { value: 'waves', label: 'Waves' },
          { value: 'noise', label: 'Noise' },
          { value: 'rings', label: 'Rings' },
          { value: 'blocks', label: 'Glass blocks' },
        ],
        rand: ['waves', 'noise', 'rings', 'blocks'],
      },
      scale: { type: 'float', label: 'Pattern scale', group: 'shape', default: 3, min: 0.5, max: 8, rand: [2, 5] },
      angle: { type: 'angle', label: 'Gradient angle', group: 'shape', default: 100, rand: [0, 360] },
      amount: { type: 'float', label: 'Displacement', group: 'distort', hint: 'How far the pattern pushes the colours.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      relief: { type: 'float', label: 'Relief', group: 'light', hint: 'Shading that makes the surface look raised.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
float dispMap(vec2 p, float travel) {
  float a = TAU * cyc(0.05 * u_speed) * u_phase;
  if (u_pattern == 0) return sin(p.x * u_scale * 2.0 + 1.2 * sin(p.y * u_scale * 1.3 + a));
  if (u_pattern == 1) return 1.6 * loopFbm(p * u_scale * 0.7 + u_seed * 0.3, travel, 4);
  if (u_pattern == 2) return sin(length(p) * u_scale * 5.0 - a);
  vec2 g = p * u_scale * 1.2;
  vec2 f = fract(g) - 0.5;
  float h = hash21(floor(g) + floor(u_seed));
  return (1.0 - 2.0 * max(abs(f.x), abs(f.y))) * (h * 2.0 - 1.0) + 0.4 * sin(TAU * h + a);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  float travel = 0.08 * u_speed * u_duration;
  float e = 0.003;
  float h = dispMap(p, travel);
  vec2 slope = vec2(dispMap(p + vec2(e, 0.0), travel) - h, dispMap(p + vec2(0.0, e), travel) - h) / e;
  vec2 dir = vec2(sin(u_angle), -cos(u_angle));
  float t = dot(p, dir) / (abs(dir.x) * asp.x + abs(dir.y)) + 0.5 + u_amount * 0.3 * h;
  vec3 col = ramp(t);
  float steep = min(length(slope) * 0.08, 1.0);
  float lit = dot(normalize(slope + 1e-5), vec2(-0.6, -0.8)) * steep;
  col *= 1.0 + u_relief * 0.45 * lit;
  col += u_relief * 0.12 * max(lit, 0.0);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),
];
