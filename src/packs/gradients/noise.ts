import { defineShader } from '@/engine/shader';

/** Fractal gradient noise, bent by a second layer of noise, mapped through the palette. */
export const generators = [
  defineShader({
    id: 'gradient.noise',
    name: 'Noise',
    palette: { mode: 'ramp', min: 2, max: 16, default: ['#0b1026', '#2b3ea8', '#b455d6', '#ffb37a', '#fff4d6'] },
    params: {
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1.4, min: 0.3, max: 6, rand: [0.8, 2.6] },
      stretch: { type: 'float', label: 'Stretch', group: 'shape', default: 1, min: 0.2, max: 5, rand: [0.7, 2.2] },
      angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [0, 360] },
      detail: { type: 'int', label: 'Detail', group: 'texture', hint: 'Layers of noise. 1 is a single smooth layer.', default: 4, min: 1, max: 8, rand: [2, 5] },
      warp: { type: 'float', label: 'Warp', group: 'distort', default: 0.6, min: 0, max: 2, rand: [0.2, 1.2] },
      contrast: { type: 'float', label: 'Contrast', group: 'color', default: 1.4, min: 0.4, max: 3, rand: [1.1, 1.8] },
      balance: { type: 'float', label: 'Balance', group: 'color', hint: 'Shifts toward one end of the palette.', default: 0, min: -0.5, max: 0.5, rand: [-0.1, 0.1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = rot(u_angle) * ((uv - 0.5) * aspect());
  p.x /= u_stretch;
  p = p * u_scale + vec2(u_seed * 0.37, u_seed * 0.11);
  float travel = 0.1 * u_speed * u_duration;
  float n;
  if (u_warp > 0.0) {
    vec2 w = vec2(loopFbm(p + vec2(3.1, 7.7), travel, 3), loopFbm(p + vec2(8.3, 1.9), travel, 3));
    n = loopFbm(p + u_warp * 1.5 * w, travel, u_detail);
  } else {
    n = loopFbm(p, travel, u_detail);
  }
  float t = 0.5 + 0.8 * n * u_contrast + u_balance;
  return vec4(ramp(t), 1.0);
}
`,
  }),
];
