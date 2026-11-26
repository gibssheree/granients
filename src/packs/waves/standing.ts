import { defineShader } from '@/engine/shader';

/**
 * Standing waves from several directions laid over each other. Each direction carries two
 * wavelengths that are slightly out of tune, so they beat: the fine pattern swells and fades
 * in slow, larger patches.
 */
export const generators = [
  defineShader({
    id: 'waves.standing',
    name: 'Standing waves',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#160f30', '#3d2c8d', '#916bbf', '#f0a6ca', '#ffe5d9'] },
    params: {
      waves: { type: 'int', label: 'Directions', group: 'shape', hint: '3 gives a honeycomb, 5 or 7 give patterns that never quite repeat.', default: 5, min: 2, max: 9, rand: [3, 7], animatable: false },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [0, 360] },
      beat: { type: 'float', label: 'Beat', group: 'distort', hint: 'How far the second set of waves is out of tune. Small values give slow, wide beats.', default: 0.3, min: 0, max: 1, rand: [0.12, 0.55] },
      loose: { type: 'float', label: 'Looseness', group: 'distort', hint: '0 keeps the pattern perfectly symmetrical around the centre.', default: 0, min: 0, max: 1, rand: [0, 0.5] },
      contrast: { type: 'float', label: 'Contrast', group: 'color', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  vec2 p = rot(u_angle) * ((uv - 0.5) * u_resolution / m) * (TAU * 7.5 / u_scale);
  float n = float(u_waves);
  float s = floor(u_seed);
  float turn = TAU * cyc(0.07 * u_speed) * u_phase;
  float detune = 1.0 + 0.32 * u_beat;

  float h = 0.0;
  for (int i = 0; i < 9; i++) {
    if (i >= u_waves) break;
    float f = float(i);
    float th = PI * f / n;
    float x = dot(p, vec2(cos(th), sin(th)));
    float o1 = hash11(f * 5.0 + 3.0 + s) * TAU * u_loose;
    float o2 = hash11(f * 9.0 + 7.0 + s) * TAU * u_loose;
    // A standing wave keeps its still points in place while everything between them rises and falls.
    h += cos(x + o1) * cos(turn + f * 2.399);
    h += cos(x * detune + o2) * cos(turn + f * 2.399 + 1.7) * step(0.001, u_beat);
  }
  h /= sqrt(n);

  float t = 0.5 + 0.38 * h * u_contrast;
  return vec4(ramp(t), 1.0);
}
`,
  }),
];
