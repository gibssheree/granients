import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Synthwave: a striped sun setting between two ranges of jagged mountains with glowing edges,
 * reflected in a dark sea that breaks the reflection into shimmering streaks. The stripes in the
 * sun slide downwards and the water ripples in a seamless loop. No grid: the sea is the floor.
 */
export const generators = [
  defineShader({
    id: 'retro.synthwave',
    name: 'Synthwave sunset',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#0d0221', '#2b0b5e', '#7a1a8c', '#e8247c', '#ff7b47', '#ffd36b'], moods: ['vivid', 'warm'] },
    params: {
      horizon: { type: 'float', label: 'Horizon', group: 'shape', hint: 'Height of the sea line, from the top (0) to the bottom (1).', default: 0.6, min: 0.4, max: 0.8, rand: [0.55, 0.66] },
      sunSize: { type: 'float', label: 'Sun size', group: 'shape', default: 1, min: 0.4, max: 1.6, rand: [0.8, 1.2] },
      stripes: { type: 'int', label: 'Sun stripes', group: 'shape', hint: 'Bands cut through the lower half of the sun. 0 for a whole sun.', default: 7, min: 0, max: 14, rand: [5, 9] },
      mountains: { type: 'float', label: 'Mountains', group: 'shape', default: 0.85, min: 0, max: 1, rand: [0.55, 1] },
      rim: { type: 'float', label: 'Neon edges', group: 'light', hint: 'Glowing lines along the mountain ridges.', default: 0.8, min: 0, max: 1, rand: [0.5, 1] },
      glow: { type: 'float', label: 'Sun glow', group: 'light', default: 0.8, min: 0, max: 1.5, rand: [0.55, 1.1] },
      shimmer: { type: 'float', label: 'Water shimmer', group: 'texture', default: 0.7, min: 0, max: 1, rand: [0.45, 0.9] },
      stars: { type: 'float', label: 'Stars', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      sky: { type: 'bool', label: 'Sky', group: 'color', hint: 'Turn off to leave the sky transparent, for stacking over another picture.', default: true },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float hz, R, cy, px, U;

// A few sharp peaks: ridged noise, squared so the summits come to a point.
float ridge(float x, float layer) {
  float n = 0.0, amp = 0.62, f = 1.0;
  vec2 so = seedShift(layer + 1.0);
  for (int i = 0; i < 3; i++) {
    float g = 1.0 - abs(gnoise(vec3(x * f * (1.5 + 0.6 * layer) + so.x, layer * 5.3 + so.y, 0.5)));
    n += amp * g * g;
    f *= 2.4;
    amp *= 0.32;
  }
  return n;
}

// Top edge of a mountain range: low in the middle where the sun sets, high to the sides.
float ridgeTop(float x, float layer) {
  float side = smoothstep(R * (0.2 + 0.5 * (1.0 - layer)), R * (1.25 + 0.9 * (1.0 - layer)), abs(x));
  float h = (0.01 + (0.15 + 0.13 * layer) * side) * (0.12 + 1.05 * ridge(x, layer));
  return hz - h * u_mountains;
}

float starField(vec2 fragCoord) {
  vec2 g = fragCoord / (u_unit * 11.0);
  vec2 id = floor(g);
  vec2 r = hash22(id + seedInt());
  float keep = step(0.86, hash21(id + 31.0 + seedInt()));
  float d = length(fract(g) - 0.15 - 0.7 * r);
  float tw = 0.65 + 0.35 * sin(TAU * fract(u_phase * cyc((0.25 + 0.3 * r.x) * step(0.0001, u_speed))) + r.y * TAU);
  return keep * smoothstep(0.12, 0.0, d) * tw * (0.3 + 0.7 * r.y);
}

// Everything above the sea line, premultiplied: sky, stars, glow, sun and mountains.
vec4 above(vec2 p, vec2 fragCoord, bool reflected) {
  vec4 acc = vec4(0.0);
  float t = clamp((hz - p.y) / hz, 0.0, 1.0);
  if (u_sky) {
    vec3 sky = pal(mix(0.74, 0.02, pow(t, 0.6))) * mix(1.0, 0.45, t * t);
    sky += pal(0.85) * 0.35 * exp(-(hz - p.y) / 0.035);
    acc = vec4(sky, 1.0);
  }
  if (!reflected) {
    float st = starField(fragCoord) * u_stars * smoothstep(0.25, 0.7, t);
    acc.rgb += vec3(1.0, 0.95, 0.9) * st;
    acc.a = max(acc.a, st);
  }

  // Sun with a halo, cut by bands that slide downwards.
  vec2 d = p - vec2(0.0, cy);
  float r = length(d);
  float g = u_glow * 0.55 * exp(-max(r - R, 0.0) / (0.09 + 0.05 * u_glow));
  acc.rgb += pal(0.82) * g;
  acc.a = clamp(acc.a + g * (1.0 - acc.a), 0.0, 1.0);
  float sun = fillAA(r - R, px);
  float st = clamp((p.y - (cy - R)) / (2.0 * R), 0.0, 1.0);
  vec3 sunCol = pal(mix(1.0, 0.6, st * st));
  if (u_stripes > 0) {
    float v = (p.y - (cy - 0.12 * R)) / R;              // 0 just above the middle, growing downwards
    if (v > 0.0) {
      float n = float(u_stripes);
      float k = fract(v * n - fract(cyc(0.12 * u_speed) * u_phase));
      float halfGap = clamp(0.035 + 0.55 * v, 0.0, 0.45); // gaps widen towards the bottom
      float pk = n * px / R;
      float gap = 1.0 - smoothstep(halfGap - pk, halfGap + pk, abs(k - 0.5));
      sun *= 1.0 - gap;
    }
  }
  acc = mix(acc, vec4(sunCol, 1.0), sun);

  // Two mountain ranges, the far one hazier, each with a glowing ridge line.
  for (int i = 0; i < 2; i++) {
    float layer = float(1 - i);
    float top = ridgeTop(p.x, layer);
    float e = 0.002;
    float slope = (ridgeTop(p.x + e, layer) - ridgeTop(p.x - e, layer)) / (2.0 * e);
    float dist = (p.y - top) / sqrt(1.0 + slope * slope);
    float body = fillAA(-dist, px) * step(p.y, hz + 0.001);
    vec3 base = layer > 0.5 ? mix(pal(0.1), pal(0.5), 0.3) : pal(0.02) * 0.8;
    vec3 rimCol = layer > 0.5 ? pal(0.62) : pal(0.88);
    float down = clamp((p.y - top) / max(hz - top, 0.01), 0.0, 1.0);
    vec3 col = mix(mix(rimCol, base, 0.72), base, smoothstep(0.0, 0.35, down));
    // Haze where the range meets the sea.
    col = mix(col, pal(0.55), (layer > 0.5 ? 0.35 : 0.18) * exp(-(hz - p.y) / 0.03));
    acc = mix(acc, vec4(col, 1.0), body);
    float lw = 1.7 * U;
    float line = (1.0 - smoothstep(lw * 0.5, lw * 0.5 + px, abs(dist))) + 0.35 * exp(-abs(dist) / (9.0 * U));
    line *= u_rim * (layer > 0.5 ? 0.6 : 1.0) * step(p.y, hz) * u_mountains;
    acc.rgb += rimCol * line;
    acc.a = clamp(acc.a + line * (1.0 - acc.a), 0.0, 1.0);
  }
  return acc;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  sortPalette();
  float ar = u_resolution.x / u_resolution.y;
  vec2 p = vec2((uv.x - 0.5) * ar, uv.y);
  px = 1.0 / u_resolution.y;
  U = u_unit / u_resolution.y;
  hz = u_horizon;
  R = 0.27 * u_sunSize * min(1.0, ar * 0.75);
  cy = hz - R * 0.42;

  vec4 acc;
  if (p.y < hz) {
    acc = above(p, fragCoord, false);
  } else {
    // The sea: dark water, the scene above mirrored and broken into streaks by the ripples.
    float dy = p.y - hz;
    float z = 1.0 / (dy + 0.012);
    float travel = 1.4 * u_speed;
    vec2 so = seedShift(4.0);
    float wob = loopNoise(vec2(p.x * 1.6, z * 0.5) + so, travel) * u_shimmer * 0.22 * (dy + 0.015);
    float ry = hz - dy * 1.05;
    vec4 refl = 0.5 * (above(vec2(p.x + wob, ry), fragCoord, true) + above(vec2(p.x + wob * 0.6, ry - 0.025 * dy - 0.004), fragCoord, true));
    // Long horizontal ripples: wide gaps break the reflection into streaks.
    float n = loopNoise(vec2(p.x * z * 0.22, z * 1.9) + so * 1.7, travel);
    float streak = smoothstep(-0.05, 0.12, n);
    streak = mix(streak, 0.5, smoothstep(45.0, 100.0, z));
    float strength = mix(0.8, 0.12 + 1.15 * streak, u_shimmer);
    vec3 water = pal(0.03) * (0.5 + 0.5 * exp(-dy * 5.0));
    vec3 col = water + refl.rgb * strength * 0.75 * (0.12 + 0.88 * exp(-dy * 4.5));
    acc = vec4(col, 1.0);
  }
  // A bright line where sea meets sky.
  float hl = exp(-abs(p.y - hz) / (2.2 * U)) * 0.55 + exp(-abs(p.y - hz) / (18.0 * U)) * 0.12;
  acc.rgb += pal(0.85) * hl;
  acc.a = clamp(acc.a + hl * (1.0 - acc.a), 0.0, 1.0);

  vec3 col = rolloff(acc.rgb / max(acc.a, 1e-4));
  return vec4(clamp(col, 0.0, 1.0), clamp(acc.a, 0.0, 1.0));
}
`,
  }),
];
