import { defineShader } from '@/engine/shader';

/**
 * Contour bands in motion: the levels climb steadily, so stripes are born in the hollows,
 * travel up the slopes and close in on the summits.
 */
export const generators = [
  defineShader({
    id: 'waves.contourFlow',
    name: 'Flowing contours',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#ff2e63', '#ff7b54', '#ffd56b', '#9ef0c9', '#3ec1d3'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Gap colour', group: 'color', default: '#12101f' },
      bands: { type: 'float', label: 'Bands', group: 'shape', hint: 'How many stripes run from the lowest ground to the highest.', default: 9, min: 2, max: 30, rand: [6, 13] },
      fill: { type: 'float', label: 'Stripe width', group: 'shape', hint: 'How much of each band is colour and how much is gap.', default: 0.62, min: 0.1, max: 0.95, rand: [0.45, 0.78] },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.4] },
      detail: { type: 'int', label: 'Roughness', group: 'texture', default: 2, min: 1, max: 5, rand: [1, 3] },
      shading: { type: 'float', label: 'Stripe shading', group: 'light', hint: 'Fades each stripe from its leading edge to its tail.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
      downhill: { type: 'bool', label: 'Flow downhill', group: 'motion', default: false },
      speed: { type: 'float', label: 'Flow speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      morph: { type: 'float', label: 'Land movement', group: 'motion', hint: 'How quickly the ground itself changes shape.', default: 0.4, min: 0, max: 2, rand: [0.2, 0.7] },
    },
    frag: /* glsl */ `
float ground(vec2 p) {
  float travel = 0.04 * u_morph * u_duration;
  return clamp(0.5 + 0.9 * loopFbm(p, travel, u_detail), 0.0, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float m = min(u_resolution.x, u_resolution.y);
  float zoom = 1.9 * u_scale;
  vec2 p = (uv - 0.5) * u_resolution / m * zoom + vec2(u_seed * 0.37, u_seed * 0.11);
  float px = zoom / m;

  float h = ground(p);
  vec2 dh = vec2(ground(p + vec2(px, 0.0)) - h, ground(p + vec2(0.0, px)) - h);
  float grad = max(length(dh) * u_bands, 1e-5);             // bands per pixel

  // Shifting the levels by whole bands per loop makes the stripes travel and still loop exactly.
  float v = h * u_bands + (u_downhill ? 1.0 : -1.0) * cyc(0.12 * u_speed) * u_phase;
  float fr = fract(v);
  float aa = clamp(grad, 1e-4, 0.5);
  float stripe = smoothstep(0.0, aa, fr) * (1.0 - smoothstep(u_fill, u_fill + aa, fr));
  // Where stripes get thinner than a pixel or two, settle to their average instead of flickering.
  stripe = mix(u_fill, stripe, smoothstep(0.25, 0.5, 1.0 / max(grad * 4.0, 1e-4)));

  vec3 tint = ramp(h * 1.15 - 0.075);
  float along = clamp(fr / u_fill, 0.0, 1.0);
  tint *= mix(1.0, 0.5 + 0.5 * along, u_shading);
  vec3 col = mix(u_background, tint, stripe);
  return vec4(col, 1.0);
}
`,
  }),
];
