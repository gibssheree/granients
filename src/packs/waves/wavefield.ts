import { defineShader } from '@/engine/shader';

/**
 * Several trains of waves crossing a surface seen from above. Each train has its own direction,
 * wavelength and speed, and its crests come and go in groups; the surface is lit from one side.
 */
export const generators = [
  defineShader({
    id: 'waves.field',
    name: 'Wave field',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#061a3a', '#0b4f8a', '#1fa2c4', '#8be3dd', '#f4fff8'] },
    params: {
      trains: { type: 'int', label: 'Wave trains', group: 'shape', hint: 'How many sets of waves cross each other.', default: 4, min: 1, max: 9, rand: [3, 6], animatable: false },
      wavelength: { type: 'float', label: 'Wave length', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.75, 1.5] },
      angle: { type: 'angle', label: 'Direction', group: 'shape', default: 25, rand: [0, 360] },
      spread: { type: 'float', label: 'Direction spread', group: 'shape', hint: '0 sends every wave the same way; 1 lets them cross from all sides.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.85] },
      sharp: { type: 'float', label: 'Crest sharpness', group: 'shape', hint: 'Round swells at 0, narrow crests with wide troughs at 1.', default: 0.45, min: 0, max: 1, rand: [0.2, 0.7] },
      contrast: { type: 'float', label: 'Colour depth', group: 'color', default: 1, min: 0.3, max: 2, rand: [0.85, 1.25] },
      relief: { type: 'float', label: 'Relief', group: 'light', hint: 'How strongly the light picks out the crests.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      light: { type: 'angle', label: 'Light from', group: 'light', default: 225, rand: [180, 270] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.4, min: 0, max: 1, rand: [0.15, 0.6] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
// Height of the water, 0..1.
float surface(vec2 p) {
  float s = floor(u_seed);
  float h = 0.0, total = 0.0;
  float power = 1.0 + 2.6 * u_sharp;
  for (int i = 0; i < 9; i++) {
    if (i >= u_trains) break;
    float f = float(i);
    float r1 = hash11(f * 7.0 + 1.0 + s);
    float r2 = hash11(f * 13.0 + 5.0 + s);
    float r3 = hash11(f * 17.0 + 9.0 + s);
    // The first train sets the main direction; the others cross it.
    float ang = u_angle + (i == 0 ? 0.0 : (r1 - 0.5) * u_spread * PI * 1.5);
    vec2 d = vec2(cos(ang), sin(ang));
    float k = i == 0 ? 1.0 : 0.7 + 1.2 * r2;
    float amp = (i == 0 ? 1.0 : 0.5 + 0.4 * r3) / k;
    float across = dot(p, d);
    float along = dot(p, vec2(-d.y, d.x));
    float ph = TAU * k * across + r3 * TAU - TAU * cyc(u_speed * 0.1 * (0.7 + 0.6 * r2)) * u_phase;
    // Crests come in groups, as they do on open water.
    float group = 0.62 + 0.38 * sin(1.9 * k * along + r1 * TAU) * sin(1.1 * k * across + r2 * TAU);
    h += amp * group * pow(0.5 + 0.5 * sin(ph), power);
    total += amp;
  }
  return h / total;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  float zoom = 4.5 / u_wavelength;
  vec2 p = (uv - 0.5) * u_resolution / m * zoom;
  float e = max(zoom / m, 0.012);

  float h = surface(p);
  vec2 g = vec2(surface(p + vec2(e, 0.0)) - h, surface(p + vec2(0.0, e)) - h) / e;

  // Sharper crests sit lower on average, so stretch them back over the whole palette.
  float level = h * (1.5 + 1.4 * u_sharp);
  vec3 col = ramp(0.5 + (level - 0.42) * 1.25 * u_contrast);

  // Light the surface as a height map: slopes facing the light brighten, the far sides darken.
  vec3 n = normalize(vec3(-g * u_relief * 0.55, 1.0));
  vec3 l = normalize(vec3(cos(u_light), sin(u_light), 0.9));
  float shade = dot(n, l) / l.z;
  col *= mix(1.0, clamp(shade, 0.3, 1.8), 0.8);
  vec3 hv = normalize(l + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(n, hv), 0.0), 48.0) * u_gloss * step(0.001, u_relief);
  col += spec * (1.0 - col) * 0.75;

  // Compress instead of clipping, so bright crests keep their colour.
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.9) col *= (0.9 + 0.1 * (1.0 - exp(-(peak - 0.9) * 10.0))) / peak;
  return vec4(col, 1.0);
}
`,
  }),
];
