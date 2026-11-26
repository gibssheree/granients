import { defineShader } from '@/engine/shader';

/** Rings of colour spreading from one or more centres. Where two sets of rings meet they melt into each other. */
export const generators = [
  defineShader({
    id: 'waves.radial',
    name: 'Radial waves',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#1d0b3a', '#6a1b9a', '#e0457b', '#ff9e5e', '#ffe9b0'] },
    params: {
      centres: {
        type: 'points',
        label: 'Centres',
        group: 'shape',
        hint: 'Drag the centres on the canvas.',
        default: [
          [0.3, 0.4],
          [0.72, 0.64],
        ],
        min: 1,
        max: 5,
        animatable: false,
      },
      rings: { type: 'float', label: 'Rings', group: 'shape', hint: 'How many rings fit across the short side.', default: 7, min: 1.5, max: 24, rand: [4.5, 10] },
      merge: { type: 'float', label: 'Melt together', group: 'shape', hint: 'How softly rings from different centres join.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.85] },
      steps: { type: 'int', label: 'Colour steps', group: 'color', hint: 'Flat colour steps inside each ring.', default: 5, min: 2, max: 12, rand: [3, 7] },
      soft: { type: 'float', label: 'Softness', group: 'color', hint: '0 gives flat steps with crisp edges, 1 a smooth blend.', default: 0.12, min: 0, max: 1, rand: [0, 0.5] },
      wobble: { type: 'float', label: 'Wobble', group: 'distort', hint: 'Bends the rings out of true.', default: 0.25, min: 0, max: 1, rand: [0, 0.5] },
      inward: { type: 'bool', label: 'Move inward', group: 'motion', default: false },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  vec2 scale = u_resolution / m;
  vec2 p = uv * scale;
  float px = 1.0 / m;

  float travel = 0.08 * u_speed * u_duration;
  vec2 bend = vec2(loopNoise(p * 2.2 + u_seed * 0.31, travel), loopNoise(p * 2.2 + 31.7 + u_seed * 0.17, travel));
  vec2 w = p + u_wobble * 0.09 * bend;

  float d = 10.0;
  float k = 0.02 + 0.6 * u_merge;
  for (int i = 0; i < 12; i++) {
    if (i >= u_centresCount) break;
    float di = length(w - u_centres[i] * scale);
    d = i == 0 ? di : smin(d, di, k);
  }

  float x = d * u_rings + (u_inward ? 1.0 : -1.0) * cyc(0.1 * u_speed) * u_phase;
  float tri = abs(fract(x) * 2.0 - 1.0);                    // up and back down once per ring
  float n = float(u_steps);
  float v = tri * n;
  float aa = clamp(2.4 * u_rings * n * px, 0.0, 1.0);
  float stepped = clamp((floor(v) + smoothstep(1.0 - aa, 1.0, fract(v))) / (n - 1.0), 0.0, 1.0);
  float smoothT = 0.5 - 0.5 * cos(PI * tri);
  return vec4(ramp(mix(stepped, smoothT, u_soft)), 1.0);
}
`,
  }),
];
