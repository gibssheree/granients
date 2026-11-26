import { defineShader } from '@/engine/shader';

/** Lettering pushed around by flowing noise: the word bends, smears and recovers in a seamless loop. */
export const generators = [
  defineShader({
    id: 'type.displaced',
    name: 'Displaced lettering',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#0b0b12', '#ff3d81', '#ffd27a'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'FLUX', maxLength: 24, rand: ['FLUX', 'DRIFT', 'WAVE', 'SHIFT', 'FLOW'] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 300, max: 900, rand: [700, 900] },
      amount: { type: 'float', label: 'Displacement', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      scale: { type: 'float', label: 'Noise scale', group: 'distort', default: 2.5, min: 0.5, max: 8, rand: [1.5, 4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    texts: {
      word: (p) => ({ text: String(p.text), size: 0.42, weight: Number(p.weight), fitWidth: 0.86 }),
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float travel = 0.1 * u_speed * u_duration;
  vec2 n = vec2(loopFbm(p * u_scale, travel, 3), loopFbm(p * u_scale + 7.3, travel, 3));
  vec2 q = uv + n * 0.06 * u_amount;
  float ink = textAt(u_word, q);
  float glow = textAt(u_word, uv + n * 0.12 * u_amount) * 0.35;
  vec3 col = mix(ramp(0.0), ramp(1.0), ink);
  col = mix(col, ramp(0.55), glow * (1.0 - ink));
  return vec4(col, 1.0);
}
`,
  }),
];
