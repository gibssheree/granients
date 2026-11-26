import { defineShader } from '@/engine/shader';

/**
 * Bloom: the bright parts of the picture beneath spill soft light around themselves, as in a camera lens.
 * Four passes: keep the bright parts at half size, blur across and down at quarter size, then add back.
 */
export const generators = [
  defineShader({
    id: 'light.bloom',
    name: 'Bloom',
    effect: true,
    caps: { tile: 'none', exports: [] },
    params: {
      threshold: { type: 'float', label: 'Threshold', group: 'light', hint: 'Only parts brighter than this glow.', default: 0.6, min: 0, max: 1, rand: [0.45, 0.75] },
      intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1, min: 0, max: 3, rand: [0.7, 1.5] },
      radius: { type: 'float', label: 'Radius', group: 'shape', hint: 'How far the glow spreads.', default: 1, min: 0.2, max: 3, rand: [0.7, 1.6] },
      tint: { type: 'color', label: 'Tint', group: 'color', default: '#ffffff' },
    },
    common: /* glsl */ `
const float W[5] = float[](0.2270270, 0.1945946, 0.1216216, 0.0540540, 0.0162162);
vec3 blurAlong(sampler2D t, vec2 uv, vec2 step) {
  vec3 sum = P(t, uv).rgb * W[0];
  for (int i = 1; i < 5; i++) {
    sum += P(t, uv + step * float(i) * 1.385).rgb * W[i];
    sum += P(t, uv - step * float(i) * 1.385).rgb * W[i];
  }
  return sum;
}
`,
    passes: [
      {
        name: 'bright',
        scale: 0.5,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  // Average a 2×2 block so thin bright lines are not lost when shrinking.
  vec2 o = passTexel() * 0.25;
  vec3 c = (backdrop(uv + vec2(-o.x, -o.y)).rgb + backdrop(uv + vec2(o.x, -o.y)).rgb + backdrop(uv + vec2(-o.x, o.y)).rgb + backdrop(uv + vec2(o.x, o.y)).rgb) * 0.25;
  c = toLinear(c);
  float l = max(c.r, max(c.g, c.b));
  float knee = 0.12;
  // The threshold is in linear light, so only genuinely bright parts glow.
  float t = u_threshold;
  float soft = clamp(l - t + knee, 0.0, 2.0 * knee);
  float w = max(soft * soft / (4.0 * knee + 1e-5), l - t) / max(l, 1e-5);
  return vec4(c * w, 1.0);
}`,
      },
      {
        name: 'blurX',
        scale: 0.25,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) { return vec4(blurAlong(u_bright, uv, vec2(passTexel().x * u_radius, 0.0)), 1.0); }`,
      },
      {
        name: 'blurY',
        scale: 0.25,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) { return vec4(blurAlong(u_blurX, uv, vec2(0.0, passTexel().y * u_radius)), 1.0); }`,
      },
      {
        name: 'wide',
        scale: 0.125,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  vec2 s = passTexel() * u_radius;
  vec3 c = vec3(0.0);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) c += P(u_blurY, uv + vec2(float(x), float(y)) * s).rgb;
  return vec4(c / 25.0, 1.0);
}`,
      },
    ],
    frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec3 glow = (P(u_blurY, uv).rgb * 0.55 + P(u_wide, uv).rgb * 0.75) * u_intensity * toLinear(u_tint);
  // Screen the glow over the picture: it brightens, but can never flatten everything to white.
  vec3 col = 1.0 - (1.0 - toLinear(src.rgb)) * (1.0 - clamp(glow, 0.0, 1.0));
  float a = max(src.a, clamp(max(glow.r, max(glow.g, glow.b)), 0.0, 1.0));
  return vec4(toSrgb(col), a);
}
`,
  }),
];
