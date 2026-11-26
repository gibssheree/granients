import { defineShader } from '@/engine/shader';

/**
 * Turns the word into a window onto whatever is beneath. Inside the letters the picture shows
 * untouched; outside it is dimmed, covered in a solid colour or turned into a duotone. The window
 * drifts and slowly zooms, and a fine keyline traces the letter edges.
 */
export const generators = [
  defineShader({
    id: 'type.masking',
    name: 'Text window',
    effect: true,
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'REVEAL', maxLength: 16, rand: ['REVEAL', 'WINDOW', 'INSIDE', 'LOOK', 'OPEN', 'LIGHT', 'VIEW', 'DEEP'] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 400, max: 900, rand: [800, 900] },
      outside: {
        type: 'select',
        label: 'Outside the letters',
        group: 'color',
        default: 'colour',
        options: [
          { value: 'dim', label: 'Dimmed' },
          { value: 'colour', label: 'Solid colour' },
          { value: 'duotone', label: 'Duotone' },
        ],
        rand: ['dim', 'colour', 'colour', 'duotone'],
      },
      strength: { type: 'float', label: 'Strength', group: 'color', default: 0.92, min: 0, max: 1, rand: [0.75, 1] },
      color: { type: 'color', label: 'Colour', group: 'color', default: '#0e0e12' },
      keyline: { type: 'float', label: 'Edge line', group: 'shape', default: 0.5, min: 0, max: 1, rand: [0, 0.8] },
      drift: { type: 'float', label: 'Drift', group: 'motion', hint: 'How far the window wanders and zooms.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      invert: { type: 'bool', label: 'Swap inside and out', group: 'shape', default: false, rand: 0.2 },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'REVEAL'), size: 0.5, weight: Number(p.weight), fitWidth: 0.9 }),
    },
    frag: /* glsl */ `
float windowAt(vec2 uv) {
  float a = TAU * fract(cyc(0.1 * u_speed) * u_phase);
  vec2 ax = aspect();
  vec2 p = (uv - 0.5) * ax;
  float z = 1.0 + 0.14 * u_drift * sin(a);
  p = rot(0.05 * u_drift * sin(a + 1.1)) * p / z;
  p -= vec2(0.05 * ax.x * sin(a + 0.4), 0.025 * cos(a)) * u_drift;
  float m = textAt(u_word, p / ax + 0.5);
  return u_invert ? 1.0 - m : m;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 b = backdrop(uv);
  float m = windowAt(uv);
  vec3 outer;
  if (u_outside == 0) {
    vec3 grey = vec3(luma(b.rgb));
    outer = mix(b.rgb, mix(grey, b.rgb, 0.4) * 0.22, u_strength);
  } else if (u_outside == 1) {
    outer = mix(b.rgb, u_color, u_strength);
  } else {
    float l = luma(b.rgb);
    vec3 duo = mix(u_color * 0.35, mix(u_color, vec3(1.0), 0.55), smoothstep(0.1, 0.9, l));
    outer = mix(b.rgb, duo, u_strength);
  }
  vec3 col = mix(outer, b.rgb, m);
  if (u_keyline > 0.0) {
    float w = 2.2 * u_unit / u_resolution.y;
    vec2 ax = aspect();
    float lo = 1.0, hi = 0.0;
    for (int i = 0; i < 6; i++) {
      float t = float(i) * TAU / 6.0;
      float s = windowAt(uv + vec2(cos(t) / ax.x, sin(t)) * w);
      lo = min(lo, s);
      hi = max(hi, s);
    }
    float edge = smoothstep(0.25, 0.75, hi - lo);
    vec3 lineCol = luma(u_color) > 0.5 ? vec3(0.05) : vec3(1.0);
    col = mix(col, lineCol, edge * u_keyline * 0.85);
  }
  return vec4(col, b.a);
}
`,
  }),
];
