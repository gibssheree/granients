import { defineShader } from '@/engine/shader';

/**
 * Oil on wet tarmac. A swirling map gives the film's thickness, and the colour at each point
 * is computed from thin-film interference: light reflected from the top and the bottom of the
 * film cancels or reinforces depending on thickness and wavelength, which makes the rainbow bands.
 */
export const generators = [
  defineShader({
    id: 'liquid.oilslick',
    name: 'Oil slick',
    params: {
      background: { type: 'color', label: 'Ground', group: 'color', default: '#07080c' },
      scale: { type: 'float', label: 'Scale', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.7, 1.5] },
      coverage: { type: 'float', label: 'Coverage', group: 'shape', hint: 'How much of the ground the oil covers.', default: 0.55, min: 0.1, max: 1, rand: [0.45, 0.7] },
      swirl: { type: 'float', label: 'Swirl', group: 'distort', default: 0.9, min: 0, max: 2, rand: [0.5, 1.4] },
      bands: { type: 'float', label: 'Rainbow bands', group: 'color', hint: 'Thicker oil shows more repeats of the spectrum.', default: 2.6, min: 1, max: 7, rand: [1.8, 3.6] },
      sheen: { type: 'float', label: 'Sheen', group: 'light', default: 0.75, min: 0.2, max: 1.3, rand: [0.6, 0.95] },
      grain: { type: 'float', label: 'Ground grain', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
// Reflected colour of a film of the given thickness (nanometres), for red, green and blue light.
vec3 filmColour(float thickness) {
  vec3 wavelength = vec3(650.0, 530.0, 450.0);
  vec3 c = 0.5 - 0.5 * cos(TAU * 2.0 * 1.45 * thickness / wavelength);
  // Thick films wash out, because real light is not three single wavelengths.
  return mix(c, vec3(dot(c, vec3(0.333))), 0.55 * smoothstep(500.0, 1500.0, thickness));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * u_scale * 2.4 + u_seed * 0.71;
  float travel = 0.045 * u_speed * u_duration;
  vec2 w = vec2(loopFbm(p * 0.9 + vec2(3.7, 11.1), travel, 3), loopFbm(p * 0.9 + vec2(17.3, 5.9), travel, 3));
  vec2 q = p + u_swirl * 0.9 * w;
  float m = loopFbm(q * 0.75 + 40.0, travel, 4);
  float fine = loopFbm(q * 2.1 + 9.0 + 1.5 * w, travel * 1.4, 3);

  // Where the oil is: thin at the shore of each patch, thick in the middle.
  float shore = mix(0.55, -0.65, u_coverage);
  float body = smoothstep(shore, shore + 0.7, m + 0.12 * fine);
  // The film thickens quickly from its shore, leaving only a narrow silvery fringe.
  float thickness = smoothstep(0.0, 0.3, body) * (0.3 + 0.7 * body) * (0.8 + 0.4 * fine) * u_bands * 205.0;
  vec3 film = filmColour(max(thickness, 0.0));

  // Wet ground: dark, slightly gritty, a little lighter where the sky reflects.
  float grit = hash21(fragCoord / max(u_unit * 1.6, 0.25) + floor(u_seed));
  float pores = hash21(fragCoord / max(u_unit * 4.5, 0.25) + 91.0);
  vec3 ground = toLinear(u_background) * (1.0 + u_grain * (0.9 * (grit - 0.5) + 0.5 * (pores - 0.5)));
  float sky = 0.55 + 0.45 * smoothstep(-0.6, 0.6, loopNoise(p * 0.35 + 70.0, travel * 0.5));
  ground += vec3(0.018, 0.022, 0.032) * sky;

  float presence = smoothstep(0.0, 0.08, body);
  film = mix(vec3(dot(film, vec3(0.3, 0.5, 0.2))), film, 0.82) * (0.45 + 0.55 * film);   // oily, not neon
  vec3 col = ground * (1.0 - 0.35 * presence) + film * u_sheen * presence * (0.3 + 0.7 * sky) * (1.0 + 0.5 * u_grain * (grit - 0.5));
  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.85) col *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
