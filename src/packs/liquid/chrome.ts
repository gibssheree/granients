import { defineShader } from '@/engine/shader';
import { PALETTE_LIT } from './glsl';

/**
 * A slowly folding height field treated as a mirror. Its surface normals look up a studio
 * environment of stacked light and dark bands, which is what gives chrome its hard, bright
 * streaks. The palette tints the reflections, from the darkest to the brightest.
 */
export const generators = [
  defineShader({
    id: 'liquid.chrome',
    name: 'Liquid chrome',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#02030a', '#141c2e', '#5d7196', '#c9d8ee', '#ffffff'], moods: ['mono', 'cool'] },
    params: {
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.75, 1.5] },
      swirl: { type: 'float', label: 'Swirl', group: 'distort', hint: 'How strongly the surface folds over itself.', default: 0.85, min: 0, max: 2, rand: [0.6, 1.15] },
      relief: { type: 'float', label: 'Relief', group: 'distort', hint: 'How steep the waves are. Steeper means busier reflections.', default: 1, min: 0.2, max: 2.5, rand: [0.7, 1.5] },
      bands: { type: 'float', label: 'Reflections', group: 'light', hint: 'How many light and dark bands the surroundings have.', default: 2.4, min: 0.8, max: 5, rand: [1.8, 3.2] },
      contrast: { type: 'float', label: 'Polish', group: 'light', hint: 'Hard mirror edges or a softer satin finish.', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      tint: { type: 'float', label: 'Rainbow sheen', group: 'color', hint: 'A faint spectrum in the bright bands.', default: 0.3, min: 0, max: 1, rand: [0.1, 0.5] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${PALETTE_LIT}
float chromeHeight(vec2 p) {
  // fract() makes the angle exactly 0 again at the loop point, so the last frame equals the first.
  float a = TAU * fract(cyc(0.04 * u_speed) * u_phase);
  float sd = mod(u_seed * 0.37, TAU);
  for (int i = 1; i <= 5; i++) {
    float f = float(i);
    float k = u_swirl * 0.75 / f;
    p.x += k * sin(f * 1.25 * p.y + a + sd + 0.3 * f);
    p.y += k * cos(f * 1.1 * p.x - a + sd * 1.7 + 0.7 * f);
  }
  return sin(p.x * 1.05 + 0.5 * sin(p.y * 0.8 + a)) * cos(p.y * 0.85 - 0.4 * sin(p.x * 0.6 - a));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * u_scale * 3.2;
  float e = 0.004;
  float h = chromeHeight(p);
  vec2 slope = vec2(chromeHeight(p + vec2(e, 0.0)) - h, chromeHeight(p + vec2(0.0, e)) - h) / e;
  vec3 n = normalize(vec3(-slope * 0.55 * u_relief, 1.0));

  // The surroundings: horizontal bands of light, leaning a little, read by the mirror's normal.
  // Each band is a little landscape: sky brightening down to a white horizon, a hard edge, then
  // dark ground that lightens again. That gradient-then-edge is what reads as chrome.
  float v = (n.y + n.x * 0.42) * u_bands * 0.5 + 0.2 * sin(n.x * 3.0 + 1.0);
  float t = fract(v + 0.25);
  float soft = mix(0.16, 0.012, u_contrast);
  float sky = mix(0.26, 1.0, pow(t * 2.0, 1.7));
  float ground = mix(0.0, 0.34, pow(max(t - 0.5, 0.0) * 2.0, 1.25));
  float lum = mix(sky, ground, smoothstep(0.5 - soft, 0.5 + soft, t));
  lum = mix(lum, 0.3, smoothstep(0.07, 0.0, min(t, 1.0 - t)));   // no seam where one band meets the next
  lum = clamp(lum * (0.72 + 0.3 * n.z), 0.0, 1.0);

  vec3 col = paletteLit(lum, pow(lum, 2.2));
  vec3 spectrum = 0.5 + 0.5 * cos(TAU * (v * 0.7 + n.x * 0.6 + vec3(0.0, 0.33, 0.67)));
  col *= mix(vec3(1.0), 0.55 + 0.9 * spectrum, u_tint * smoothstep(0.15, 0.75, lum) * 0.6);

  // Small hot glints where the surface faces the key light.
  vec3 key = normalize(vec3(-0.35, -0.5, 0.79));
  col += vec3(1.0) * pow(max(dot(n, key), 0.0), 90.0) * 0.5;

  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.85) col *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
