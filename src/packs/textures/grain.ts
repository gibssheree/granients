import { defineShader } from '@/engine/shader';

/** Film grain over everything beneath: per-cell noise, weighted by how bright the picture is. */
export const generators = [
  defineShader({
    id: 'texture.grain',
    name: 'Grain',
    effect: true,
    params: {
      amount: { type: 'float', label: 'Amount', group: 'texture', default: 0.28, min: 0, max: 1, rand: [0.14, 0.42] },
      size: {
        type: 'float',
        label: 'Grain size',
        group: 'texture',
        hint: 'Relative to the artwork, so exports match the preview.',
        default: 1.2,
        min: 0.4,
        max: 8,
        rand: [0.8, 2.4],
      },
      softness: { type: 'float', label: 'Softness', group: 'texture', default: 0.35, min: 0, max: 1, rand: [0.1, 0.6] },
      chroma: { type: 'float', label: 'Colour noise', group: 'color', default: 0.15, min: 0, max: 1, rand: [0, 0.35] },
      response: {
        type: 'select',
        label: 'Strongest in',
        group: 'texture',
        default: 'midtones',
        options: [
          { value: 'even', label: 'Everywhere' },
          { value: 'midtones', label: 'Midtones' },
          { value: 'shadows', label: 'Shadows' },
          { value: 'highlights', label: 'Highlights' },
        ],
      },
      animate: { type: 'bool', label: 'Animate', group: 'motion', default: true },
      fps: {
        type: 'float',
        label: 'Grain rate',
        group: 'motion',
        unit: 'fps',
        default: 12,
        min: 2,
        max: 30,
        step: 1,
        rand: [8, 18],
        when: (p) => p.animate === true,
      },
    },
    frag: /* glsl */ `
vec3 grainCell(vec2 cell, float frame) {
  uint h = hash3U(ivec3(ivec2(cell), int(frame) + int(u_seed) * 131));
  uint h2 = hashU(h);
  return vec3(unorm(h), unorm(h2), unorm(hashU(h2))) * 2.0 - 1.0;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec2 g = fragCoord / max(u_unit * u_size, 0.05);
  float frames = max(1.0, floor(u_fps * u_duration + 0.5));
  float frame = u_animate ? mod(floor(fract(u_phase) * frames + 1e-4), frames) : 0.0;

  vec2 i = floor(g - 0.5), f = fract(g - 0.5);
  vec3 smoothGrain = mix(mix(grainCell(i, frame), grainCell(i + vec2(1, 0), frame), f.x),
                         mix(grainCell(i + vec2(0, 1), frame), grainCell(i + vec2(1, 1), frame), f.x), f.y) * 1.5;
  vec3 n = mix(grainCell(floor(g), frame), smoothGrain, u_softness);
  vec3 grain = mix(vec3(n.x), n, u_chroma);

  float l = luma(src.rgb);
  float w = 1.0;
  if (u_response == 1) w = 0.25 + 3.0 * l * (1.0 - l);
  else if (u_response == 2) w = 1.0 - 0.85 * l;
  else if (u_response == 3) w = 0.15 + 0.85 * l;
  return vec4(src.rgb + grain * u_amount * 0.42 * w, src.a);
}
`,
  }),
];
