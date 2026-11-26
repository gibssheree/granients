import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * A mountain range worn down by water, as a shaded relief map. The broad mountains are smooth noise;
 * on top of them, layer after layer of gully patterns are laid down, each one oriented to run
 * straight down the slope it sits on and bent further by the gullies already laid (the "erosion
 * noise" technique). Finer gullies branch off coarser ones, giving sharp ridges, dendritic valleys
 * and streams in their beds. Cloud shadows drift across the map in an exact loop.
 */
export const generators = [
  defineShader({
    id: 'nature.erosion',
    name: 'Eroded terrain',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#3d5a3a', '#7b8a52', '#b59b6c', '#8c7a68', '#e9e6df'], moods: ['warm', 'cool', 'soft', 'mono'] },
    params: {
      water: { type: 'color', label: 'Water', group: 'color', default: '#3f86b4' },
      scale: { type: 'float', label: 'Mountain size', group: 'shape', default: 1, min: 0.5, max: 2, rand: [0.75, 1.4] },
      erosion: { type: 'float', label: 'Erosion', group: 'texture', hint: 'How deeply the gullies cut into the mountains.', default: 0.6, min: 0, max: 1, rand: [0.45, 0.85] },
      branching: { type: 'float', label: 'Branching', group: 'distort', hint: 'How much finer gullies bend into the larger ones.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      rivers: { type: 'float', label: 'Rivers', group: 'color', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      snow: { type: 'float', label: 'Snow line', group: 'color', hint: 'Lower values bring snow further down the mountains.', default: 0.7, min: 0.3, max: 1, rand: [0.55, 0.9] },
      sun: { type: 'angle', label: 'Sun direction', group: 'light', default: 315, rand: [280, 340] },
      clouds: { type: 'float', label: 'Cloud shadows', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Cloud speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${NATURE}
float g_flip;
vec3 pal(float t) { return toLinear(ramp(mix(t, 1.0 - t, g_flip))); }

// Value noise with its derivatives: x = value (0..1), yz = gradient.
vec3 noised(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = hash21(i), b = hash21(i + vec2(1, 0)), c = hash21(i + vec2(0, 1)), d = hash21(i + vec2(1, 1));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y,
              du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}

// One octave of gullies: cosine stripes running along 'dir', blended over jittered cells.
vec3 gullies(vec2 p, vec2 dir) {
  vec2 ip = floor(p), fp = fract(p);
  vec3 va = vec3(0.0);
  float wt = 0.0;
  for (int i = -2; i <= 1; i++)
    for (int j = -2; j <= 1; j++) {
      vec2 o = vec2(float(i), float(j));
      vec2 h = hash22(ip - o + seedInt() * 17.0) * 0.5;
      vec2 pp = fp + o - h;
      float w = exp(-dot(pp, pp) * 2.0);
      wt += w;
      float mag = dot(pp, dir);
      va += vec3(cos(mag * TAU), -sin(mag * TAU) * dir) * w;
    }
  return va / wt;
}

float mountainsAt(vec2 p) {
  float s = seedInt() * 0.37;
  float m = fbm(vec3(p * 0.9 + s, 0.5), 5) * 0.5 + 0.5;
  float ridge = 1.0 - abs(fbm(vec3(p * 0.7 - s, 2.5), 3));
  return m * 0.75 + ridge * ridge * 0.45 - 0.2;
}

// Height (x) and slope (yz) of the eroded land, and a gully depth measure (w).
vec4 terrain(vec2 p) {
  // Broad mountains: smooth gradient noise, with its slope taken by small differences.
  vec3 h;
  float e = 0.01;
  h.x = mountainsAt(p);
  h.y = (mountainsAt(p + vec2(e, 0.0)) - mountainsAt(p - vec2(e, 0.0))) / (2.0 * e);
  h.z = (mountainsAt(p + vec2(0.0, e)) - mountainsAt(p - vec2(0.0, e))) / (2.0 * e);
  float a = 0.5, f = 1.0;
  // Gullies, octave by octave, each running down the slope beneath it.
  vec3 ero = vec3(0.0);
  a = 0.5;
  f = 1.0;
  vec2 dir = h.zy * vec2(1.0, -1.0) * 3.0;
  float bend = 2.0 + 3.0 * u_branching;
  for (int i = 0; i < 4; i++) {
    // Never more than a stripe and a half per cell, or the gullies turn to speckle.
    vec2 d = dir + ero.zy * vec2(1.0, -1.0) * bend;
    d *= min(1.0, 1.5 / max(length(d), 1e-4));
    ero += gullies(p * 2.5 * f, d) * a * vec3(1.0, f, f);
    a *= 0.5;
    f *= 2.0;
  }
  float strength = 0.05 + 0.15 * u_erosion;
  // Gullies cut deepest on steep mid-slopes; valley floors and summits stay smoother.
  float mid = smoothstep(0.05, 0.45, h.x) * (0.6 + 0.4 * smoothstep(0.95, 0.5, h.x));
  float height = h.x + ero.x * strength * mid;
  // The gullies' slopes are in their own tile units: scale them back to the land's.
  vec2 grad = h.yz + ero.yz * strength * mid * 2.5 * TAU * 0.25;
  return vec4(height, grad, ero.x * 0.5 + 0.5);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  g_flip = step(luma(ramp(1.0)) + 0.02, luma(ramp(0.0)));
  vec2 p = (uv - 0.5) * aspect() * 2.2 / u_scale;
  vec4 t = terrain(p);
  float hgt = t.x;
  vec3 n = normalize(vec3(-t.y * 1.4, -t.z * 1.4, 1.0));
  vec3 L = normalize(vec3(sin(u_sun), -cos(u_sun), 0.75));
  float shade = max(dot(n, L), 0.0);
  float sky = 0.5 + 0.5 * n.z;
  float slope = 1.0 - n.z;

  // Colour: green valleys, earth and rock on the slopes, snow above the snow line.
  float e = clamp(hgt, 0.0, 1.0);
  vec3 land = pal(0.05 + 0.65 * e);
  land = mix(land, pal(0.75), smoothstep(0.25, 0.6, slope) * 0.6);
  float snowLine = mix(0.35, 0.95, u_snow);
  float snow = smoothstep(snowLine, snowLine + 0.06, e + 0.08 * (t.w - 0.5)) * (1.0 - smoothstep(0.45, 0.75, slope));
  land = mix(land, pal(1.0), snow);
  vec3 col = land * (0.18 + 0.95 * shade) * (0.75 + 0.25 * sky);

  // Streams in the gully beds of the lower valleys.
  float bed = smoothstep(0.34, 0.2, t.w);
  float river = bed * smoothstep(0.5, 0.25, e) * u_rivers;
  col = mix(col, toLinear(u_water) * (0.55 + 0.5 * shade), river * 0.85);
  // Lakes where the land is lowest.
  float lake = smoothstep(0.0, -0.03, hgt) * u_rivers;
  col = mix(col, toLinear(u_water) * 0.8 + vec3(0.05) * pow(shade, 6.0), lake);

  // Cloud shadows drift across in an exact loop.
  if (u_clouds > 0.0) {
    float c = loopFbm(p * 0.45 + 3.0, 0.15 * u_speed * u_duration, 4);
    col *= 1.0 - u_clouds * 0.45 * smoothstep(0.05, 0.35, c);
  }
  col = softClip(col, 0.85);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
