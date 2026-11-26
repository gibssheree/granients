import { defineShader } from '@/engine/shader';

/**
 * One large soft blob (optionally with a few companions) whose outline is a circle bent by a
 * handful of slow waves travelling around it. Each blob is filled with a drifting gradient and
 * shaded like a soft pillow, with a coloured glow on the ground behind it.
 */
export const generators = [
  defineShader({
    id: 'liquid.blob',
    name: 'Blob',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#ff5f6d', '#ffb26b', '#a15cff', '#3ec9ff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#f4efe8' },
      count: { type: 'int', label: 'Blobs', group: 'shape', default: 2, min: 1, max: 4, rand: [1, 3], animatable: false },
      size: { type: 'float', label: 'Size', group: 'shape', default: 0.33, min: 0.12, max: 0.5, rand: [0.28, 0.37] },
      wobble: { type: 'float', label: 'Wobble', group: 'distort', hint: 'How far the outline strays from a circle.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
      blend: { type: 'float', label: 'Colour spread', group: 'color', hint: 'How much of the palette crosses each blob.', default: 0.7, min: 0.1, max: 1.5, rand: [0.5, 1] },
      shading: { type: 'float', label: 'Shading', group: 'light', hint: 'Soft highlight and darker edge.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      glow: { type: 'float', label: 'Glow', group: 'light', hint: 'Colour spilling onto the background.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
// The outline at angle 'ang': a circle of radius 1 bent by four waves that travel around it.
float blobOutline(float ang, float idx) {
  float s = floor(u_seed) + idx * 19.0;
  float r = 1.0;
  for (int m = 2; m <= 5; m++) {
    float fm = float(m);
    float h = hash11(fm * 5.0 + s), h2 = hash11(fm * 9.0 + 3.0 + s);
    float turn = (h2 < 0.5 ? 1.0 : -1.0) * fract(cyc(0.07 * u_speed * (0.6 + h2)) * u_phase);
    r += u_wobble * 0.2 / (fm - 0.7) * sin(fm * ang + TAU * (h + turn));
  }
  return r;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float ar = u_resolution.x / u_resolution.y;
  vec2 p = (uv - 0.5) * vec2(ar, 1.0);
  float s = floor(u_seed);
  float px = 1.0 / u_resolution.y;
  float travel = 0.05 * u_speed * u_duration;
  vec3 bg = toLinear(u_background);
  vec3 col = bg;

  for (int i = 0; i < 4; i++) {
    if (i >= u_count) break;
    float f = float(i);
    float h1 = hash11(f * 11.0 + 2.0 + s), h2 = hash11(f * 5.0 + 7.0 + s);
    // The first blob sits in the middle; companions circle it slowly.
    // Sizes follow the short side of the artwork, so a tall canvas does not get an oversized blob.
    float R = u_size * min(ar, 1.0) * (i == 0 ? 1.0 : 0.42 + 0.2 * h1);
    float orbit = TAU * (h2 + (h1 < 0.5 ? 1.0 : -1.0) * fract(cyc(0.035 * u_speed) * u_phase) + f * 0.31);
    vec2 c = i == 0
      ? 0.035 * vec2(sin(TAU * (fract(cyc(0.05 * u_speed) * u_phase) + h1)), cos(TAU * (fract(cyc(0.05 * u_speed) * u_phase) + h2)))
      : u_size * min(ar, 1.0) * (0.95 + 0.25 * h2) * vec2(cos(orbit), sin(orbit)) * (ar >= 1.0 ? vec2(min(ar, 1.25), 0.9) : vec2(0.9, min(1.0 / ar, 1.25)));
    vec2 q = (p - c) / R;
    float len = length(q);
    float d = (len - blobOutline(atan(q.y, q.x), f)) * R;      // about the distance to the outline
    float inside = smoothstep(px, -px, d);

    // Gradient across the blob, bent by slow noise so it never looks like a plain linear fade.
    float ga = TAU * (h1 + fract(cyc(0.04 * u_speed) * u_phase) * (h2 < 0.5 ? 1.0 : -1.0));
    float tone = 0.5 + u_blend * (0.42 * dot(q, vec2(cos(ga), sin(ga))) + 0.22 * loopNoise(q * 1.3 + f * 7.3 + u_seed, travel)) + f * 0.23;
    tone = abs(fract(tone * 0.5) * 2.0 - 1.0);               // fold, so the palette never jumps
    vec3 fill = toLinear(ramp(tone));

    float depth = clamp(-d / (R * 0.8), 0.0, 1.0);
    vec2 hl = q - vec2(-0.32, -0.36);
    fill *= 1.0 - u_shading * 0.3 * (1.0 - smoothstep(0.0, 0.7, depth));
    fill += u_shading * 0.3 * exp(-dot(hl, hl) * 4.5) * (1.0 - 0.6 * fill);

    // Glow first (behind the blob), then the blob itself.
    float halo = exp(-max(d, 0.0) / (R * 0.38));
    col = mix(col, toLinear(ramp(tone)), halo * u_glow * 0.42 * (1.0 - inside));
    col = mix(col, fill, inside * (i == 0 ? 1.0 : 0.92));
  }
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
