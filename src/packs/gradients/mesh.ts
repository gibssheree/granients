import { defineShader } from '@/engine/shader';

/** Colour points blended by inverse distance, in linear light, through a slowly bending space. */
export const generators = [
  defineShader({
    id: 'gradient.mesh',
    name: 'Mesh',
    palette: {
      mode: 'discrete',
      min: 2,
      max: 8,
      default: ['#1fd8e8', '#2f5bff', '#7b3bff', '#ff1fa8', '#ff2a6d', '#35e04f'],
    },
    params: {
      points: {
        type: 'points',
        label: 'Colour points',
        group: 'shape',
        hint: 'Drag the points on the canvas. One point per colour.',
        default: [
          [0.12, 0.1],
          [0.9, 0.16],
          [0.1, 0.54],
          [0.5, 0.5],
          [0.2, 0.92],
          [0.92, 0.92],
        ],
        min: 2,
        max: 8,
        linkPalette: true,
        animatable: false,
      },
      softness: {
        type: 'float',
        label: 'Softness',
        group: 'shape',
        hint: 'Low values give each colour a firmer territory.',
        default: 0.6,
        min: 0,
        max: 1,
        rand: [0.4, 0.8],
      },
      warp: { type: 'float', label: 'Warp', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      warpScale: { type: 'float', label: 'Warp scale', group: 'distort', default: 1.6, min: 0.4, max: 4, rand: [1, 2.6] },
      vibrance: { type: 'float', label: 'Vibrance', group: 'color', default: 1.2, min: 0.5, max: 1.6, rand: [1.05, 1.3] },
      drift: {
        type: 'float',
        label: 'Drift',
        group: 'motion',
        hint: 'How far each colour wanders from its point.',
        default: 0.2,
        min: 0,
        max: 0.5,
        rand: [0.08, 0.28],
      },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec2 meshWarp(vec2 p) {
  float amount = u_warp * 0.4;
  for (int i = 1; i <= 3; i++) {
    float f = float(i);
    float a = TAU * cyc(0.055 * u_speed * f) * u_phase;
    p += (amount / f) * vec2(
      sin(f * u_warpScale * 1.3 * p.y + a + f * 1.7 + u_seed),
      cos(f * u_warpScale * 1.1 * p.x - a + f * 2.3 + u_seed * 1.3));
  }
  return p;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 stretch = vec2(mix(1.0, u_resolution.x / u_resolution.y, 0.5), 1.0);
  vec2 p = meshWarp(uv);
  float power = mix(4.2, 1.3, u_softness);
  float s = floor(u_seed);
  vec3 acc = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 12; i++) {
    if (i >= u_pointsCount) break;
    float f = float(i);
    float r1 = hash11(f * 7.0 + 3.0 + s);
    float r2 = hash11(f * 13.0 + 11.0 + s);
    vec2 pos = u_points[i] + u_drift * vec2(
      sin(TAU * cyc((0.03 + 0.03 * r1) * u_speed) * u_phase + r1 * TAU),
      cos(TAU * cyc((0.03 + 0.03 * r2) * u_speed) * u_phase + r2 * TAU));
    vec2 d = (p - pos) * stretch;
    float w = 1.0 / pow(dot(d, d) + 0.012, power);
    acc += toLinear(u_colors[i % max(u_colorCount, 1)]) * w;
    total += w;
  }
  vec3 col = toSrgb(acc / total);
  return vec4(clamp(vibrance(col, u_vibrance), 0.0, 1.0), 1.0);
}
`,
  }),
];
