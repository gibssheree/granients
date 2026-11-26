import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Risograph design: a poster printed in two or three spot inks. Each ink is its own plate (a
 * sun with a halftone fade, your word and a band of stripes, an arch and blocks), printed grainy,
 * slightly out of register, and overprinting where plates overlap so new colours appear.
 */
export const generators = [
  defineShader({
    id: 'retro.riso',
    name: 'Riso poster',
    palette: { mode: 'discrete', min: 2, max: 3, default: ['#ff48b0', '#0078bf', '#ffe800'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Word', group: 'shape', default: 'RISO', maxLength: 12, rand: ['RISO', 'PRINT', 'ZINE', 'INK', 'DUO', 'FLUORO', 'PRESS', 'PAPER'] },
      misregister: { type: 'float', label: 'Misregistration', group: 'distort', hint: 'How far each ink lands from where it should.', default: 7, min: 0, max: 24, rand: [4, 11] },
      grain: { type: 'float', label: 'Grain', group: 'texture', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      dot: { type: 'float', label: 'Halftone dots', group: 'texture', default: 14, min: 6, max: 30, rand: [10, 18] },
      density: { type: 'float', label: 'Ink density', group: 'texture', default: 0.92, min: 0.5, max: 1, rand: [0.85, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      paper: { type: 'color', label: 'Paper', group: 'color', default: '#f4efe2' },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'RISO'), size: 0.3, weight: 900, fitWidth: 0.62, x: 0.36, y: 0.74, letterSpacing: -0.03 }),
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float ar, px, U;

float grainAt(vec2 fragCoord, float ink) {
  vec2 g = fragCoord / max(1.8 * u_unit, 0.75);
  float z = ink * 17.0 + seedInt();
  vec2 i = floor(g - 0.5), f = fract(g - 0.5);
  f = f * f * (3.0 - 2.0 * f);
  float smoothN = mix(mix(hash31(vec3(i, z)), hash31(vec3(i + vec2(1, 0), z)), f.x),
                      mix(hash31(vec3(i + vec2(0, 1), z)), hash31(vec3(i + vec2(1, 1), z)), f.x), f.y);
  return mix(hash31(vec3(floor(g), z)), smoothN, 0.5);
}

float halftone(vec2 fragCoord, float tone) {
  float cell = u_dot * u_unit;
  vec2 q = rot(0.26) * fragCoord / cell;
  float d = length(fract(q) - 0.5);
  float r = sqrt(clamp(tone, 0.0, 1.0) / PI);
  float sharp = 1.0 - smoothstep(r - 0.7 / cell, r + 0.7 / cell, d);
  return mix(tone, sharp, smoothstep(2.0, 4.0, cell));
}

// Coverage of each plate at artwork point p (aspect units, y down).
float plate(int i, vec2 p, vec2 uv, vec2 fragCoord, float ph) {
  if (i == 0) {
    // Sun: solid on top, fading into halftone dots below; and a block of wavy lines.
    vec2 c = vec2(0.66 * ar, 0.4) + 0.03 * vec2(cos(TAU * ph), sin(TAU * ph));
    float r = 0.3;
    float inside = fillAA(length(p - c) - r, px);
    float tone = 1.0 - smoothstep(-0.05, 0.3, p.y - c.y);
    float cov = inside * halftone(fragCoord, tone);
    float wy = p.y - 0.86;
    float waves = step(abs(wy), 0.07) * step(0.04 * ar, p.x) * step(p.x, 0.96 * ar);
    float s = (p.y + 0.012 * sin(p.x * 14.0 - TAU * ph)) * 55.0;
    float line = 1.0 - smoothstep(0.3 - fwidth(s), 0.3 + fwidth(s), abs(fract(s) - 0.5));
    return max(cov, waves * line);
  }
  if (i == 1) {
    // The word, and a diagonal band of stripes.
    float t = textAt(u_word, uv);
    float d = (p.x - p.y * 0.6) - 0.62 * ar;
    float band = step(abs(d), 0.09);
    float s = (p.x + p.y) * 38.0 - fract(ph * 2.0) * 2.0;
    float st = 1.0 - smoothstep(0.25 - fwidth(s), 0.25 + fwidth(s), abs(fract(s) - 0.5));
    return max(t, band * st * step(p.y, 0.62));
  }
  // An arch, a sliding block and a grid of dots.
  vec2 a = p - vec2(0.16 * ar, 0.52);
  float arch = min(sdBox(a - vec2(0.0, 0.08), vec2(0.1, 0.16)), length(a - vec2(0.0, -0.08)) - 0.1);
  float cov = fillAA(arch, px);
  vec2 bc = vec2((0.3 + 0.08 * sin(TAU * ph)) * ar, 0.16);
  cov = max(cov, fillAA(sdBox(p - bc, vec2(0.12, 0.05)), px));
  vec2 g = (p - vec2(0.04 * ar, 0.05)) / 0.035;
  if (g.x > 0.0 && g.y > 0.0 && g.x < 5.0 && g.y < 4.0) cov = max(cov, fillAA(length(fract(g) - 0.5) * 0.035 - 0.008, px));
  return cov;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  ar = u_resolution.x / u_resolution.y;
  px = 1.0 / u_resolution.y;
  U = u_unit / u_resolution.y;
  float ph = fract(u_phase * cyc(0.1 * u_speed));
  vec2 q = fragCoord / u_unit;
  // Paper with a little tooth.
  vec3 col = u_paper * (1.0 - 0.035 * (vnoise(q / 1.7 + seedShift(9.0)) - 0.5) - 0.03 * (vnoise(q / 90.0 + seedShift(8.0)) - 0.5));
  int n = max(u_colorCount, 1);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    // Each plate lands a little off, in its own direction.
    float ang = hash11(seedInt() + fi * 7.0 + 3.0) * TAU;
    float reach = (0.45 + 0.55 * hash11(seedInt() + fi * 7.0 + 5.0)) * u_misregister * U;
    vec2 off = vec2(cos(ang), sin(ang)) * reach;
    vec2 puv = uv - off / vec2(ar, 1.0);
    vec2 p = puv * vec2(ar, 1.0);
    float want = plate(i, p, puv, fragCoord - off * u_resolution.y, ph);
    // Patchy ink along the drum.
    float patchy = 0.5 + 0.5 * fbm(vec3(q / 170.0 + seedShift(fi + 2.0), fi), 3);
    want *= 1.0 - 0.25 * patchy;
    const float w = 0.14;
    float g = grainAt(fragCoord, fi);
    float screened = smoothstep(g - w, g + w, want * (1.0 + 2.0 * w) - w);
    float cover = mix(want, screened, u_grain) * u_density;
    // A pale, greyish colour would vanish on the paper: such inks print a little stronger.
    vec3 ink = u_colors[i % n];
    float sat = (max(ink.r, max(ink.g, ink.b)) - min(ink.r, min(ink.g, ink.b))) / max(max(ink.r, max(ink.g, ink.b)), 1e-3);
    ink *= mix(1.0, 0.6, smoothstep(0.75, 0.92, luma(ink)) * (1.0 - smoothstep(0.35, 0.6, sat)));
    col *= mix(vec3(1.0), ink, cover);
  }
  return vec4(col, 1.0);
}
`,
  }),
];
