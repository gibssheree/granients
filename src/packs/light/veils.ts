import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Aurora lights as pure abstraction: folded veils of light crossing the whole frame at different
 * angles and depths, with no sky and no ground. Each veil has a bright lower hem and fine rays
 * rising from it, and it glows brighter where it folds back on itself and is seen edge-on, as a
 * real aurora does. Far veils are soft, near ones crisp.
 */
export const generators = [
  defineShader({
    id: 'light.veils',
    name: 'Aurora veils',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#12e6a0', '#20c9e8', '#7a5cff', '#ff4fc8'], moods: ['vivid', 'cool', 'soft', 'warm'] },
    params: {
      veils: { type: 'int', label: 'Veils', group: 'shape', default: 5, min: 2, max: 7, rand: [4, 6] },
      folds: { type: 'float', label: 'Folds', group: 'distort', hint: 'How much each veil ripples and folds.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      tilt: { type: 'angle', label: 'Tilt', group: 'shape', default: -24, rand: [-35, 35] },
      rays: { type: 'float', label: 'Rays', group: 'texture', default: 0.65, min: 0, max: 1, rand: [0.45, 0.85] },
      depth: { type: 'float', label: 'Depth of field', group: 'texture', hint: 'How soft the far veils are.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.8] },
      intensity: { type: 'float', label: 'Brightness', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#04050c' },
      speed: { type: 'float', label: 'Flow', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
// Height of veil 'f' at position x along it.
float hem(float x, float f, float seed, float travel) {
  float off = f * 17.3 + seed;
  return loopNoise(vec2(x * 0.9 + off, off * 0.31), travel) * 0.55
       + loopNoise(vec2(x * 2.4 - off, 3.0 + off), travel * 1.5) * 0.35 * u_folds
       + loopNoise(vec2(x * 5.5 + off * 0.7, 7.0 - off), travel * 2.0) * 0.1 * u_folds;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p0 = (uv - 0.5) * asp;
  float s = floor(u_seed);
  float travel = 0.25 * min(u_speed, 3.0);
  float n = float(u_veils);

  vec3 light = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    if (i >= u_veils) break;
    float f = float(i);
    float h1 = hash11(f * 7.0 + s * 3.0 + 1.0), h2 = hash11(f * 11.0 + s * 5.0 + 2.0), h3 = hash11(f * 13.0 + s * 7.0 + 3.0);
    // Each veil at its own angle and depth: far ones (k near 0) are soft and dim, near ones crisp.
    float k = (f + 0.5) / n;
    float ang = u_tilt + (h1 - 0.5) * 1.7 + (mod(f, 2.0) - 0.5) * 0.5;
    vec2 p = rot(ang) * p0;
    float y0 = mix(-0.36, 0.4, fract(f * 0.618 + 0.37 * h2 + 0.1 * s));
    float x = p.x * (0.8 + 0.5 * h3) + f * 3.0;
    float e = 0.01;
    float amp = 0.3 + 0.25 * h2;
    float yA = hem(x - e, f, s, travel), yB = hem(x + e, f, s, travel);
    float edge = y0 + 0.5 * (yA + yB) * amp;
    // Seen edge-on where the veil folds: a steep hem packs more light into each pixel.
    float slope = abs(yB - yA) / (2.0 * e) * amp;
    float fold = 1.0 + 1.4 * smoothstep(0.2, 1.4, slope) * u_folds;
    float soft = mix(0.003, 0.045, (1.0 - k) * u_depth);
    float dy = p.y - edge;                      // < 0 above the hem: the veil rises from it
    float reach = mix(0.06, 0.14, h3);
    float up = max(-dy, 0.0);
    float body = dy < 0.0 ? exp(-up / reach) * smoothstep(0.0, soft + 0.004, up) * 0.75 + exp(-up / (soft + 0.006)) : exp(-dy * dy / (soft * soft));
    body += 0.12 * exp(-abs(dy) / 0.12);
    // Rays: stripes running up the veil.
    float rx = x * (30.0 + 22.0 * h1);
    float ray = loopNoise(vec2(rx, f * 5.0 + s + up * 2.0), travel * 3.0) * 0.5 + 0.5;
    float rayBlur = mix(1.0, 0.35, (1.0 - k) * u_depth);
    ray = mix(1.0, mix(0.55, 0.12 + 1.8 * ray * ray, rayBlur), u_rays);
    // Colour climbs the palette from the hem upward.
    float shade = clamp(0.08 + 0.45 * h2 + 0.5 * clamp(up / (reach * 2.0), 0.0, 1.0) + 0.1 * sin(x * 0.6 + f), 0.0, 1.0);
    vec3 col = toLinear(ramp(shade));
    float w = (0.4 + 0.6 * k) * (0.7 + 0.5 * h1);
    light += col * body * ray * fold * w;
  }
  light *= u_intensity * 1.3 / sqrt(n * 0.5);
  vec3 bg = toLinear(u_background);
  // A low haze of the veils' own light fills the dark.
  vec3 col = bg + light + toLinear(ramp(0.4)) * 0.01;
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
