import { defineShader } from '@/engine/shader';

/** Gradients whose colour depends on an imagined viewing angle: pearl, foil, metal and the true spectrum. */

/** Wavelength (nm) to linear sRGB, from Gaussian fits of the CIE 1931 colour-matching functions. */
const SPECTRUM = /* glsl */ `
float lobe(float x, float mu, float s1, float s2) { float t = (x - mu) / (x < mu ? s1 : s2); return exp(-0.5 * t * t); }
vec3 wavelengthToLinear(float nm) {
  float x = 1.056 * lobe(nm, 599.8, 37.9, 31.0) + 0.362 * lobe(nm, 442.0, 16.0, 26.7) - 0.065 * lobe(nm, 501.1, 20.4, 26.2);
  float y = 0.821 * lobe(nm, 568.8, 46.9, 40.5) + 0.286 * lobe(nm, 530.9, 16.3, 31.1);
  float z = 1.217 * lobe(nm, 437.0, 11.8, 36.0) + 0.681 * lobe(nm, 459.0, 26.0, 13.8);
  vec3 rgb = vec3(3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.2040 * y + 1.0570 * z);
  // Pure spectral colours lie outside sRGB: lift toward grey just enough to remove negative channels.
  float low = min(rgb.r, min(rgb.g, rgb.b));
  if (low < 0.0) rgb -= low;
  return rgb;
}
`;

export const generators = [
  defineShader({
    id: 'gradient.iridescent',
    name: 'Iridescent',
    palette: { mode: 'ramp', min: 3, max: 12, default: ['#ffd1e8', '#c9b6ff', '#9be7ff', '#b8ffd9', '#fff1b8', '#ffd1e8'], moods: ['soft', 'vivid', 'cool'] },
    params: {
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1.2, min: 0.4, max: 4, rand: [0.8, 2] },
      bands: { type: 'float', label: 'Colour shift', group: 'color', hint: 'How many times the colours cycle across the surface.', default: 1.6, min: 0.3, max: 5, rand: [1, 2.6] },
      pearl: { type: 'float', label: 'Pearl', group: 'color', hint: 'Mixes in a milky white, like mother-of-pearl.', default: 0.35, min: 0, max: 0.9, rand: [0.15, 0.5] },
      sheen: { type: 'float', label: 'Sheen', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.35, 0.8] },
      relief: { type: 'float', label: 'Relief', group: 'distort', hint: 'How strongly the surface undulates.', default: 0.6, min: 0.1, max: 1.5, rand: [0.4, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
float iriHeight(vec2 p, float travel) { return loopFbm(p, travel, 3); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * u_scale * 1.6 + u_seed * 0.31;
  float travel = 0.09 * u_speed * u_duration;
  float e = 0.02;
  float h = iriHeight(p, travel);
  vec2 slope = vec2(iriHeight(p + vec2(e, 0.0), travel) - h, iriHeight(p + vec2(0.0, e), travel) - h) / e * u_relief;
  vec3 n = normalize(vec3(-slope, 1.6));
  // The film looks a different colour depending on how steeply it is seen.
  float facing = n.z;
  float film = h * 1.4 + (1.0 - facing) * 2.2 + dot(n.xy, vec2(0.6, 0.8)) * 0.7;
  vec3 col = ramp(0.5 + 0.5 * sin(TAU * film * u_bands * 0.5));
  col = mix(col, vec3(0.97, 0.96, 1.0), u_pearl * (0.35 + 0.65 * facing * facing));
  float spec = pow(max(dot(n, normalize(vec3(-0.35, -0.5, 0.8))), 0.0), 18.0);
  col += u_sheen * spec * 0.55;
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),

  defineShader({
    id: 'gradient.holographic',
    name: 'Holographic',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#dfe4ee', '#b9c2d6', '#f2eefc', '#c8d6e8'], moods: ['soft', 'mono', 'cool'] },
    params: {
      rainbow: { type: 'float', label: 'Rainbow', group: 'color', hint: 'How much spectral colour shows over the foil.', default: 0.75, min: 0, max: 1, rand: [0.55, 0.95] },
      density: { type: 'float', label: 'Stripe density', group: 'shape', default: 2.2, min: 0.5, max: 8, rand: [1.4, 4] },
      angle: { type: 'angle', label: 'Tilt', group: 'shape', default: 28, rand: [0, 360] },
      warp: { type: 'float', label: 'Warp', group: 'distort', default: 0.7, min: 0, max: 2, rand: [0.3, 1.2] },
      sparkle: { type: 'float', label: 'Sparkle', group: 'texture', hint: 'Tiny glinting flakes, like printed foil.', default: 0.45, min: 0, max: 1, rand: [0.15, 0.7] },
      flakeSize: { type: 'float', label: 'Flake size', group: 'texture', default: 2.4, min: 1, max: 10, rand: [1.6, 4], when: (p) => Number(p.sparkle) > 0 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
vec3 holoSpectrum(float t) { return 0.5 + 0.5 * cos(TAU * (t + vec3(0.0, 0.33, 0.67))); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float travel = 0.08 * u_speed * u_duration;
  float bend = loopFbm(p * 1.3 + u_seed * 0.17, travel, 3);
  vec2 dir = vec2(cos(u_angle), sin(u_angle));
  // Tilting the foil slides the rainbow: one whole pass per loop.
  float tilt = cyc(0.05 * u_speed) * u_phase;
  // 'still' is the pattern without the tilt; anything not a whole multiple of the tilt must use it, or the loop would jump.
  float still = dot(p, dir) * u_density + bend * u_warp * 1.6;
  float t = still + tilt;

  vec3 foil = ramp(0.5 + 0.5 * sin(TAU * (dot(p, vec2(-dir.y, dir.x)) * 0.6 + bend * 0.5)));
  vec3 rain = holoSpectrum(t);
  // Rainbow bands are strongest where the foil "catches the light".
  float catchLight = 0.55 + 0.45 * sin(TAU * (still * 0.5 + tilt + bend * 0.8));
  vec3 col = mix(foil, mix(foil, rain, 0.85), u_rainbow * catchLight);
  col += 0.18 * pow(max(catchLight, 0.0), 6.0);

  // Flakes: each cell glints at its own point in the tilt.
  vec2 cell = floor(fragCoord / (u_unit * u_flakeSize));
  vec2 r = hash22(cell + floor(u_seed));
  float glint = pow(max(0.0, sin(TAU * (r.x + tilt * (1.0 + floor(r.y * 3.0)) + still * 0.15))), 14.0);
  col += u_sparkle * glint * (0.35 + 0.65 * holoSpectrum(r.y + t));
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),

  defineShader({
    id: 'gradient.metallic',
    name: 'Metallic',
    palette: { mode: 'ramp', min: 2, max: 10, default: ['#2a1c08', '#7a5416', '#c8962f', '#f1d27a', '#fff6d6'], moods: ['warm', 'mono', 'soft'] },
    params: {
      angle: { type: 'angle', label: 'Angle', group: 'shape', default: 100, rand: [0, 360] },
      bands: { type: 'float', label: 'Reflections', group: 'shape', hint: 'How many bright bands cross the metal.', default: 1.6, min: 0.4, max: 6, rand: [1, 3] },
      curve: { type: 'float', label: 'Curvature', group: 'distort', hint: 'Bends the reflections as if the metal were curved.', default: 0.5, min: 0, max: 1.5, rand: [0.2, 0.9] },
      polish: { type: 'float', label: 'Polish', group: 'light', hint: 'Low is satin, high is mirror-sharp.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
      brushed: { type: 'float', label: 'Brushed', group: 'texture', hint: 'Fine streaks along the grain.', default: 0.35, min: 0, max: 1, rand: [0.1, 0.6] },
      speed: { type: 'float', label: 'Light sweep', group: 'motion', default: 1, min: 0, max: 3, rand: [0.4, 1.3] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = rot(-u_angle) * ((uv - 0.5) * aspect());
  float travel = 0.06 * u_speed * u_duration;
  float bend = loopFbm(vec2(p.x * 0.7, p.y * 1.8) + u_seed * 0.23, travel, 2);
  float sweep = cyc(0.04 * u_speed) * u_phase;
  float t = p.x * u_bands + bend * u_curve + p.y * p.y * u_curve * 0.6 + sweep;
  float wave = 0.5 + 0.5 * sin(TAU * t);
  // The palette runs from the metal's shadow to its highlight. Polish deepens the contrast between them.
  float shaped = mix(wave, smoothstep(0.08, 0.92, wave), u_polish);
  vec3 col = ramp(0.12 + 0.82 * shaped);

  // Brushing: long thin streaks along the grain (the y direction in this rotated space).
  vec2 g = rot(-u_angle) * (fragCoord - 0.5 * u_resolution) / u_unit;
  float streak = vnoise(vec2(g.x * 0.9, g.y * 0.012) + u_seed) - 0.5;
  streak += 0.5 * (vnoise(vec2(g.x * 2.3, g.y * 0.03) + 7.0 + u_seed) - 0.5);
  col *= 1.0 + u_brushed * 0.5 * streak;
  col += u_polish * 0.3 * pow(wave, 28.0);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),

  defineShader({
    id: 'gradient.spectral',
    name: 'Spectral',
    params: {
      layout: {
        type: 'select',
        label: 'Layout',
        group: 'shape',
        default: 'band',
        animatable: false,
        options: [
          { value: 'band', label: 'Band' },
          { value: 'rings', label: 'Rings' },
          { value: 'fan', label: 'Fan' },
        ],
        rand: ['band', 'rings', 'fan'],
      },
      angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [0, 360], when: (p) => p.layout !== 'rings' },
      center: { type: 'point', label: 'Centre', group: 'shape', default: [0.5, 0.5], rand: { x: [0.3, 0.7], y: [0.3, 0.7] }, when: (p) => p.layout !== 'band' },
      from: { type: 'float', label: 'From', group: 'color', unit: 'nm', hint: 'Shortest wavelength shown. 380 is violet.', default: 400, min: 380, max: 600, step: 5, rand: [385, 440] },
      to: { type: 'float', label: 'To', group: 'color', unit: 'nm', hint: 'Longest wavelength shown. 700 is deep red.', default: 690, min: 480, max: 720, step: 5, rand: [640, 700] },
      repeats: { type: 'float', label: 'Repeats', group: 'shape', default: 1, min: 0.5, max: 6, rand: [1, 2.5] },
      glow: { type: 'float', label: 'Glow', group: 'light', hint: 'Spreads light into the dark ends of the spectrum.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.6] },
      brightness: { type: 'float', label: 'Brightness', group: 'light', default: 1.1, min: 0.4, max: 2, rand: [0.9, 1.4] },
      wave: { type: 'float', label: 'Waviness', group: 'distort', default: 0.25, min: 0, max: 1, rand: [0, 0.5] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.4, 1.3] },
    },
    frag: /* glsl */ `
${SPECTRUM}
float mirrorT(float t) { float m = mod(t, 2.0); return m > 1.0 ? 2.0 - m : m; }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  float travel = 0.08 * u_speed * u_duration;
  float bend = loopFbm((uv - 0.5) * asp * 1.4 + u_seed * 0.2, travel, 2) * u_wave;
  float slide = cyc(0.04 * u_speed) * u_phase;
  float t;
  if (u_layout == 0) {
    vec2 dir = vec2(sin(u_angle), -cos(u_angle));
    t = dot((uv - 0.5) * asp, dir) / (0.5 * (abs(dir.x) * asp.x + abs(dir.y))) * 0.5 + 0.5;
  } else if (u_layout == 1) {
    t = length((uv - u_center) * asp) * 1.6;
  } else {
    vec2 d = (uv - u_center) * asp;
    t = fract((atan(d.x, -d.y) - u_angle) / TAU);
  }
  // Mirrored repeats so the spectrum runs out and back with no seam; two units per loop for the slide.
  // Around a full turn the count must be even, or the fan would have a seam.
  float reps = u_layout == 2 ? 2.0 * max(1.0, floor(u_repeats + 0.5)) : u_repeats;
  t = mirrorT((t + bend) * reps + 2.0 * slide);
  vec3 lin = wavelengthToLinear(mix(u_from, u_to, t)) * u_brightness;
  // A little white light lifts the ends, where the eye is least sensitive.
  lin += u_glow * 0.06 * vec3(1.0);
  lin = lin / (1.0 + max(0.0, max(lin.r, max(lin.g, lin.b)) - 1.0));
  return vec4(toSrgb(lin), 1.0);
}
`,
  }),
];
