import { defineShader } from '@/engine/shader';

/** Repeatedly bends space with sine waves, then reads the palette across it: silky, folded colour. */
export const generators = [
  defineShader({
    id: 'gradient.fluid',
    name: 'Fluid',
    palette: { mode: 'ramp', min: 2, max: 16, default: ['#12063b', '#5b2bff', '#ff3d9a', '#ffb86b', '#fff1d0'] },
    params: {
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1.1, min: 0.3, max: 4, rand: [0.7, 1.9] },
      angle: { type: 'angle', label: 'Angle', group: 'shape', default: 20, rand: [0, 360] },
      complexity: { type: 'int', label: 'Folds', group: 'distort', hint: 'How many times space is bent.', default: 5, min: 1, max: 8, rand: [3, 6] },
      turbulence: { type: 'float', label: 'Turbulence', group: 'distort', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
      bands: { type: 'float', label: 'Colour bands', group: 'color', hint: 'How often the palette repeats.', default: 1, min: 0.2, max: 4, rand: [0.6, 1.6] },
      shift: { type: 'float', label: 'Palette shift', group: 'color', default: 0, min: 0, max: 1, rand: [0, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = rot(u_angle) * ((uv - 0.5) * aspect()) * u_scale * 3.0;
  float a = TAU * cyc(0.04 * u_speed) * u_phase;
  for (int i = 1; i <= 8; i++) {
    if (i > u_complexity) break;
    float f = float(i);
    float k = u_turbulence * 0.6 / f;
    p.x += k * sin(f * p.y + a + u_seed + 0.3 * f);
    p.y += k * cos(f * p.x - a + u_seed * 1.7 + 0.7 * f);
  }
  float t = 0.5 + 0.5 * sin(u_bands * (p.x * 0.8 + p.y * 0.6) + u_shift * TAU);
  return vec4(ramp(t), 1.0);
}
`,
  }),
];
