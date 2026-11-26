import { defineShader } from '@/engine/shader';

/** Curtains of light: wavy lower edges, glow fading upward, fine vertical rays, over a night sky. */
export const generators = [
  defineShader({
    id: 'gradient.aurora',
    name: 'Aurora',
    palette: { mode: 'ramp', min: 2, max: 12, default: ['#19f5a0', '#22d3ee', '#6d5cff', '#e04fd8'], moods: ['vivid', 'cool', 'soft', 'warm'] },
    params: {
      sky: { type: 'color', label: 'Sky', group: 'color', default: '#050818' },
      bands: { type: 'int', label: 'Curtains', group: 'shape', default: 4, min: 1, max: 6, rand: [3, 5], animatable: false },
      height: {
        type: 'float',
        label: 'Height',
        group: 'shape',
        hint: 'Where the curtains hang, from the top (0) to the bottom (1).',
        default: 0.62,
        min: 0.1,
        max: 0.95,
        rand: [0.5, 0.72],
      },
      spread: { type: 'float', label: 'Reach', group: 'shape', default: 0.32, min: 0.05, max: 0.8, rand: [0.22, 0.42] },
      waviness: { type: 'float', label: 'Waviness', group: 'distort', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      rays: { type: 'float', label: 'Rays', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      stars: { type: 'float', label: 'Stars', group: 'texture', default: 0.35, min: 0, max: 1, rand: [0, 0.6] },
      intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1, min: 0.2, max: 2, rand: [0.8, 1.3] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
float starField(vec2 fragCoord) {
  vec2 g = fragCoord / (u_unit * 9.0);
  vec2 id = floor(g);
  vec2 r = hash22(id + floor(u_seed));
  float keep = step(0.9, hash21(id + 31.0 + floor(u_seed)));
  float d = length(fract(g) - 0.15 - 0.7 * r);
  float twinkle = 0.7 + 0.3 * sin(TAU * cyc(0.2 + 0.3 * r.x) * u_phase + r.y * TAU);
  return keep * smoothstep(0.14, 0.0, d) * twinkle * (0.35 + 0.65 * r.y);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float ar = u_resolution.x / u_resolution.y;
  float x = uv.x * ar;
  float travel = 0.07 * u_speed * u_duration;

  // Night sky, a touch lighter toward the horizon.
  vec3 col = u_sky * (0.55 + 0.9 * uv.y * uv.y);
  col += vec3(starField(fragCoord)) * u_stars * (1.0 - 0.6 * uv.y);

  float n = float(u_bands);
  vec3 light = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= u_bands) break;
    float f = float(i);
    float off = f * 11.3 + u_seed;
    float y0 = u_height + (n > 1.0 ? f / (n - 1.0) - 0.5 : 0.0) * 0.2;
    float wave = loopNoise(vec2(x * (0.75 + 0.22 * f) + off, off * 0.37), travel) * 0.5
               + loopNoise(vec2(x * 2.3 + off * 1.7, 4.0 + off), travel * 1.6) * 0.16;
    float edge = y0 + wave * u_waviness * 0.42;
    float d = edge - uv.y;                                   // > 0 above the curtain's lower edge
    float reach = u_spread * (0.65 + 0.6 * hash11(f + 2.0 + floor(u_seed)));
    float body = exp(-max(d, 0.0) / reach) * smoothstep(-0.035, 0.0, d);
    float ray = loopNoise(vec2(x * 26.0 + off * 3.0 + d * 2.0, off), travel * 2.6) * 0.5 + 0.5;
    ray = mix(1.0, 0.25 + 1.6 * ray * ray, u_rays);
    float shade = clamp(d / (reach * 1.6) + (n > 1.0 ? f / (n - 1.0) - 0.5 : 0.0) * 0.3, 0.0, 1.0);
    light += ramp(shade) * body * ray * (0.5 + 0.5 * hash11(f + 9.0 + floor(u_seed)));
  }
  // Overlapping curtains add up. Compress the brightest channel so bright areas keep their
  // colour instead of burning out to white.
  light *= u_intensity * 1.5 / sqrt(n);
  float peak = max(light.r, max(light.g, light.b));
  light *= (1.0 - exp(-peak * 1.25)) / max(peak, 1e-4);
  return vec4(clamp(col + light * (1.0 - 0.35 * col), 0.0, 1.0), 1.0);
}
`,
  }),
];
