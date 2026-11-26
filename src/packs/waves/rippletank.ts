import { defineShader } from '@/engine/shader';

/**
 * A ripple tank seen from above: every source sends out circular waves and the heights add up.
 * Where crests meet troughs the water stays flat, which draws the still lines between the fringes.
 */
export const generators = [
  defineShader({
    id: 'waves.rippleTank',
    name: 'Ripple tank',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#020b1f', '#0a3d7a', '#1f8fd6', '#9be4ff', '#f4fdff'] },
    params: {
      sources: {
        type: 'points',
        label: 'Sources',
        group: 'shape',
        hint: 'Drag the wave sources on the canvas.',
        default: [
          [0.39, 0.5],
          [0.61, 0.5],
        ],
        min: 1,
        max: 6,
        animatable: false,
      },
      wavelength: { type: 'float', label: 'Wave length', group: 'shape', hint: 'Distance between crests, as a fraction of the short side.', default: 0.055, min: 0.02, max: 0.25, step: 0.001, rand: [0.04, 0.09] },
      crisp: { type: 'float', label: 'Crispness', group: 'color', hint: 'Soft swells at 0, sharp light and dark fringes at 1.', default: 0.8, min: 0, max: 1, rand: [0.6, 1] },
      falloff: { type: 'float', label: 'Fade with distance', group: 'shape', default: 0.45, min: 0, max: 1, rand: [0.2, 0.7] },
      dots: { type: 'bool', label: 'Show sources', group: 'render', default: true },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  vec2 scale = u_resolution / m;
  vec2 p = uv * scale;
  float px = 1.0 / m;
  float turn = TAU * cyc(0.35 * u_speed) * u_phase;

  float h = 0.0;
  float nearest = 10.0;
  for (int i = 0; i < 12; i++) {
    if (i >= u_sourcesCount) break;
    float r = length(p - u_sources[i] * scale);
    float amp = inversesqrt(1.0 + u_falloff * 26.0 * r);
    h += amp * cos(TAU * r / u_wavelength - turn);
    nearest = min(nearest, r);
  }
  h /= sqrt(float(max(u_sourcesCount, 1)));

  // Push the heights toward light and dark. The limit keeps the fringes at least a pixel soft.
  float gain = mix(1.2, 12.0, u_crisp * u_crisp);
  gain = min(gain, 1.3 * u_wavelength / (TAU * px));
  float t = 0.5 + 0.5 * tanh(h * gain);
  vec3 col = ramp(t);

  if (u_dots) {
    float r0 = 0.009;
    float dotMask = 1.0 - smoothstep(r0 - px, r0 + px, nearest);
    float ringMask = (1.0 - smoothstep(r0 + 0.006 - px, r0 + 0.006 + px, nearest)) - dotMask;
    col = mix(col, ramp(0.0), ringMask);
    col = mix(col, ramp(1.0), dotMask);
  }
  return vec4(col, 1.0);
}
`,
  }),
];
