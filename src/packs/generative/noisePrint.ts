import { defineShader } from '@/engine/shader';

/**
 * Three kinds of noise printed as three inks on paper, like a screen print: domain-warped fractal
 * noise as flat shapes with a halftone fringe, the zero lines of ridged noise as wiry veins, and
 * cellular (Worley) noise as scattered spots. Inks multiply where they overlap and are slightly
 * out of register.
 */
export const generators = [
  defineShader({
    id: 'generative.noisePrint',
    name: 'Noise print',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#ff5e5b', '#00a6a6', '#232c5b', '#ffd23f'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      paper: { type: 'color', label: 'Paper', group: 'color', default: '#f3ecdd' },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1.6, min: 0.5, max: 5, rand: [1.1, 2.6] },
      warp: { type: 'float', label: 'Warp', group: 'distort', hint: 'How much the large shapes are folded by a second noise.', default: 0.7, min: 0, max: 1.5, rand: [0.4, 1.1] },
      fill: { type: 'float', label: 'Shapes', group: 'shape', hint: 'How much of the sheet the first ink covers.', default: 0.45, min: 0.1, max: 0.9, rand: [0.3, 0.6] },
      dots: { type: 'float', label: 'Halftone size', group: 'texture', default: 7, min: 3, max: 20, rand: [5, 10] },
      veins: { type: 'float', label: 'Veins', group: 'shape', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      spots: { type: 'float', label: 'Spots', group: 'shape', default: 0.45, min: 0, max: 1, rand: [0.25, 0.7] },
      register: { type: 'float', label: 'Misregistration', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec3 ink(int i) { return toLinear(u_colors[i % max(u_colorCount, 1)]); }

// Fraction of a pixel covered by 'd' < 0, anti-aliased.
float cover(float d) { float w = max(fwidth(d), 1e-5); return clamp(0.5 - d / w, 0.0, 1.0); }
// The same with a known pixel width, for distances that jump between cells.
float coverW(float d, float w) { return clamp(0.5 - d / max(w, 1e-5), 0.0, 1.0); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float s = floor(u_seed);
  vec2 asp = aspect();
  float travel = 0.35 * cyc(0.05 * u_speed);
  vec2 jit = vec2(hash11(s + 1.0), hash11(s + 2.0)) * 50.0;
  float reg = u_register * 3.0 * u_unit / u_resolution.y;
  vec3 col = toLinear(u_paper);
  // Paper fibre.
  col *= 0.97 + 0.03 * vnoise(fragCoord / (2.0 * u_unit));
  float tex = 0.88 + 0.12 * vnoise(fragCoord / (1.3 * u_unit) + 31.0);

  // Ink 1: warped fbm, solid above a level, halftone fringe below it.
  {
    vec2 p = (uv + reg * vec2(hash11(s + 3.0) - 0.5, hash11(s + 4.0) - 0.5) * 2.0) * asp * u_scale + jit;
    vec2 w = vec2(loopFbm(p + 3.1, travel, 3), loopFbm(p - 7.7, travel, 3));
    float a = loopFbm(p + w * u_warp * 1.6, travel, 5);
    float level = mix(0.35, -0.35, u_fill);
    float solid = cover(level - a);
    float fringe = clamp((a - (level - 0.28)) / 0.28, 0.0, 1.0);
    float cell = u_dots * u_unit;
    vec2 g = rot(0.26) * fragCoord / cell;
    float r = 0.5 * sqrt(fringe) * 1.05;
    float dot_ = coverW(length(fract(g) - 0.5) - r, length(fwidth(g)));
    float cov = max(solid, dot_ * step(0.001, fringe)) * tex;
    col *= mix(vec3(1.0), ink(0), cov);
  }

  // Ink 2: veins along the zero lines of two ridged noises.
  if (u_veins > 0.0) {
    vec2 p = (uv + reg * vec2(hash11(s + 5.0) - 0.5, hash11(s + 6.0) - 0.5) * 2.0) * asp * u_scale * 1.4 + jit.yx;
    float n1 = loopFbm(p * 0.8 + 11.0, travel * 1.3, 3);
    float n2 = loopFbm(p * 1.3 - 23.0, travel * 0.8, 2);
    float lw = 0.012 + 0.03 * u_veins;
    float v = max(cover(abs(n1) - lw), 0.7 * cover(abs(n2) - lw * 0.6));
    col *= mix(vec3(1.0), ink(1), v * tex * smoothstep(0.0, 0.2, u_veins));
  }

  // Ink 3: Worley spots, some cells left empty.
  if (u_spots > 0.0) {
    vec2 p = (uv + reg * vec2(hash11(s + 7.0) - 0.5, hash11(s + 8.0) - 0.5) * 2.0) * asp * u_scale * 4.0 + jit;
    vec2 id = floor(p);
    float pw = length(fwidth(p));
    float best = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 c = id + vec2(float(i), float(j));
        vec2 h = hash22(c + s * 17.0);
        float keep = step(hash21(c + 91.0 + s), u_spots * 0.75);
        float ph = TAU * h.x + TAU * cyc(0.05 * u_speed) * u_phase * (h.y > 0.5 ? 1.0 : -1.0);
        vec2 at = c + 0.5 + 0.28 * vec2(cos(ph), sin(ph));
        float rad = mix(0.08, 0.32, hash21(c + 37.0 + s));
        best = max(best, keep * coverW(length(p - at) - rad, pw));
      }
    }
    col *= mix(vec3(1.0), ink(2), best * tex);
  }
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
