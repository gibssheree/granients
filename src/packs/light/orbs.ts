import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * A few large spheres of light floating over a dark glossy floor. Each orb is brightest through its
 * middle, where the glowing volume is deepest, with a slowly turning swirl inside, a hot core and a
 * wide halo. The floor mirrors them softly and is lit in pools beneath each one.
 */
export const generators = [
  defineShader({
    id: 'light.orbs',
    name: 'Glowing orbs',
    palette: { mode: 'discrete', min: 1, max: 7, default: ['#ff9a3c', '#ff4f8b', '#7a6bff', '#38d6ff', '#ffe27a'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      count: { type: 'int', label: 'Orbs', group: 'shape', default: 4, min: 1, max: 7, rand: [3, 5] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.8, 1.2] },
      halo: { type: 'float', label: 'Halo', group: 'light', default: 1, min: 0, max: 2, rand: [0.7, 1.4] },
      swirl: { type: 'float', label: 'Inner swirl', group: 'texture', hint: 'Moving glow inside each orb.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
      floor: { type: 'bool', label: 'Mirror floor', group: 'shape', default: true, rand: 0.7 },
      background: { type: 'color', label: 'Background', group: 'color', default: '#06060d' },
      speed: { type: 'float', label: 'Float', group: 'motion', hint: 'How much the orbs drift and bob.', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
// Light from one orb at p (frame-height units). 'inside' returns how much of the orb covers p.
vec3 orbLight(vec2 p, vec2 c, float R, vec3 col, float spin, float seed, out float cover) {
  vec2 q = (p - c) / R;
  float d = length(q);
  float px = 1.5 / (u_resolution.y * R);
  cover = smoothstep(1.0, 1.0 - px, d);
  float z = sqrt(max(1.0 - d * d, 0.0));
  // Inside: the glow is deepest through the middle. A swirl turns slowly on the surface.
  vec3 nrm = vec3(q, z);
  vec2 sw = vec2(nrm.x * cos(spin) - nrm.z * sin(spin), nrm.y);
  float swirl = gnoise(vec3(sw * 2.2 + seed, z * 1.5 + seed)) * 0.5 + gnoise(vec3(sw * 5.0 - seed, seed)) * 0.25;
  float body = (0.3 + 0.7 * z) * max(1.0 + u_swirl * 1.5 * swirl, 0.2);
  vec3 inside = col * body * 0.95 + mix(col, vec3(1.0), 0.35) * pow(z, 8.0) * 0.9;
  // A rim where the glow is seen edge-on.
  inside += col * pow(1.0 - z, 3.0) * 0.5;
  float e = max(d - 1.0, 0.0);
  vec3 halo = col * u_halo * (0.55 * exp(-e * 5.0) + 0.22 * exp(-e * 1.3)) * (1.0 - cover);
  return inside * cover + halo;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = uv * asp;
  float s = floor(u_seed);
  float horizon = u_floor ? 0.74 : 2.0;
  float n = float(u_count);

  vec3 light = vec3(0.0), refl = vec3(0.0), pools = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    if (i >= u_count) break;
    float f = float(i);
    float h1 = hash11(f * 7.0 + s * 3.0 + 1.0), h2 = hash11(f * 11.0 + s * 5.0 + 2.0), h3 = hash11(f * 13.0 + s * 7.0 + 3.0);
    float R = mix(0.08, 0.165, h2) * u_size * min(1.0, asp.x / 1.2) * (n > 4.0 ? 0.85 : 1.0);
    float x = clamp(asp.x * ((f + 0.25 + 0.5 * h1) / n), R + 0.06, asp.x - R - 0.06);
    float y = mix(0.3, 0.55, h3);
    float ph = TAU * (cyc(0.05 * u_speed) * u_phase + h1);
    vec2 c = vec2(x, y) + u_speed * vec2(0.025 * sin(ph), 0.03 * sin(ph * 2.0 + h2 * TAU)) / max(u_speed, 1.0);
    if (u_floor) c.y = min(c.y, horizon - R - 0.03);
    vec3 col = palLight(i);
    float spin = TAU * cyc(0.05 * u_speed) * u_phase * (h2 > 0.5 ? 1.0 : -1.0) + h3 * 6.0;
    float cover;
    light += orbLight(p, c, R, col, spin, f * 9.0 + s, cover);
    if (u_floor && p.y > horizon) {
      // The mirror image, a little blurred by stretching and fading with depth below the line.
      vec2 m = vec2(p.x, 2.0 * horizon - p.y);
      float cm;
      vec3 r = orbLight(vec2(m.x, mix(m.y, c.y, 0.25)), c, R * 1.05, col, spin, f * 9.0 + s, cm);
      refl += r * 0.22 * exp(-(p.y - horizon) * 7.0);
      vec2 q = vec2((p.x - c.x) / (R * 1.5), (p.y - horizon - 0.02) / (R * 0.35));
      pools += col * exp(-dot(q, q)) * 0.12 / (1.0 + 6.0 * (horizon - c.y - R));
    }
  }

  vec3 bg = toLinear(u_background);
  vec3 col = bg * (1.1 - 0.4 * uv.y);
  if (u_floor && p.y > horizon) col = bg * 0.6 + refl + pools;
  // Halos fade where they reach the floor, which is lit only by what lands on it.
  col += light * (u_floor && p.y > horizon ? 0.35 : 1.0);
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
