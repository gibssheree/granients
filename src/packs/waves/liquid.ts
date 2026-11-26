import { defineShader } from '@/engine/shader';

/** Translucent wave shapes layered one in front of another, the kind used along the edge of a page. */
export const generators = [
  defineShader({
    id: 'waves.liquid',
    name: 'Liquid waves',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#7bdff2', '#3a86ff', '#5e60ce', '#7400b8', '#3c096c'], moods: ['vivid', 'cool', 'warm', 'dark'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#f3f6ff' },
      layers: { type: 'int', label: 'Layers', group: 'shape', default: 5, min: 2, max: 8, rand: [4, 6], animatable: false },
      level: { type: 'float', label: 'Water level', group: 'shape', hint: 'Where the top wave sits, from the top (0) to the bottom (1).', default: 0.36, min: 0.05, max: 0.9, rand: [0.26, 0.48] },
      amplitude: { type: 'float', label: 'Wave height', group: 'shape', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      wavelength: { type: 'float', label: 'Wave length', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      opacity: { type: 'float', label: 'Layer opacity', group: 'color', hint: 'Lower values let the layers behind show through.', default: 0.72, min: 0.2, max: 1, rand: [0.55, 0.9] },
      crest: { type: 'float', label: 'Crest glow', group: 'light', hint: 'A light edge along the top of each wave.', default: 0.45, min: 0, max: 1, rand: [0.2, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
// Shape of one layer's top edge at x, roughly -1..1.
float crestLine(float x, float f, float s) {
  float r1 = hash11(f * 5.0 + 2.0 + s);
  float r2 = hash11(f * 11.0 + 7.0 + s);
  float r3 = hash11(f * 3.0 + 13.0 + s);
  float k = TAU / (1.3 * u_wavelength);
  float dir = mod(f, 2.0) < 0.5 ? 1.0 : -1.0;
  float a1 = TAU * cyc(0.1 * u_speed) * u_phase * dir;
  float a2 = TAU * cyc(0.2 * u_speed) * u_phase * dir;
  return 0.58 * sin(x * k * (0.75 + 0.5 * r1) + r2 * TAU + a1)
       + 0.24 * sin(x * k * (1.7 + 0.9 * r3) + r1 * TAU - a2)
       + 0.3 * sin(x * k * 0.42 + r3 * TAU - a1);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  vec2 scale = u_resolution / m;
  float x = uv.x * scale.x;
  float y = uv.y * scale.y;
  float bottom = scale.y;
  float px = 1.0 / m;
  float s = floor(u_seed);
  float n = float(u_layers);

  vec3 col = u_background;
  for (int i = 0; i < 8; i++) {
    if (i >= u_layers) break;
    float f = float(i);
    float v = n > 1.0 ? f / (n - 1.0) : 0.5;
    float base = mix(u_level, 0.9, pow(v, 0.9)) * bottom;
    float amp = u_amplitude * 0.085 * (1.15 - 0.4 * v);
    float edge = base + amp * crestLine(x, f, s);
    float slope = (base + amp * crestLine(x + px, f, s) - edge) / px;
    float d = (y - edge) / sqrt(1.0 + slope * slope);          // > 0 inside the wave
    float cover = clamp(d / px + 0.5, 0.0, 1.0);
    vec3 c = ramp(v);
    // Lighter just under the crest, deeper further down.
    c *= mix(1.1, 0.86, smoothstep(0.0, 0.4, d));
    c += (1.0 - c) * u_crest * 0.55 * exp(-max(d, 0.0) / 0.014);
    col = mix(col, c, cover * u_opacity);
  }
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),
];
