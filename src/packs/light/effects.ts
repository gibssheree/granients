import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/** Soft knee around a threshold, as in a camera's highlight response. Linear light in, weight out. */
const KNEE = /* glsl */ `
float kneeWeight(float l, float t, float knee) {
  float soft = clamp(l - t + knee, 0.0, 2.0 * knee);
  return max(soft * soft / (4.0 * knee + 1e-5), l - t) / max(l, 1e-5);
}
// Brightness as the eye picks out highlights: between luminance and the strongest channel.
float brightness(vec3 c) { return 0.5 * (luma(c) + max(c.r, max(c.g, c.b))); }
// The picture beneath in linear light, averaged over a 2×2 block so thin bright lines survive shrinking.
vec4 backdropLin(vec2 uv, vec2 o) {
  vec4 a = backdrop(uv + vec2(-o.x, -o.y)), b = backdrop(uv + vec2(o.x, -o.y)), c = backdrop(uv + vec2(-o.x, o.y)), d = backdrop(uv + vec2(o.x, o.y));
  return vec4((toLinear(a.rgb) * a.a + toLinear(b.rgb) * b.a + toLinear(c.rgb) * c.a + toLinear(d.rgb) * d.a) * 0.25, (a.a + b.a + c.a + d.a) * 0.25);
}
`;

/**
 * God rays: crepuscular light streaming from the bright parts of the picture, radiating out from a
 * source point. The bright parts are kept, then smeared toward the source in two radial passes (a
 * long coarse one and a short fine one that fills the gaps), so rays are smooth without banding.
 */
const godRays = defineShader({
  id: 'light.godRays',
  name: 'God rays',
  effect: true,
  caps: { tile: 'none', exports: [] },
  params: {
    source: { type: 'point', label: 'Light source', group: 'light', hint: 'Drag it on the canvas: the rays fan out from here.', default: [0.5, 0.3], rand: { x: [0.3, 0.7], y: [0.18, 0.42] } },
    threshold: { type: 'float', label: 'Threshold', group: 'light', hint: 'Only parts brighter than this send out rays.', default: 0.7, min: 0, max: 1, rand: [0.6, 0.8] },
    length: { type: 'float', label: 'Ray length', group: 'shape', default: 0.8, min: 0.1, max: 1, rand: [0.6, 0.95] },
    intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1.4, min: 0, max: 3, rand: [1, 1.7] },
    shimmer: { type: 'float', label: 'Shafts', group: 'texture', hint: 'Breaks the light into separate shafts, as if passing through moving dust.', default: 0.75, min: 0, max: 1, rand: [0.5, 0.9] },
    tint: { type: 'color', label: 'Light colour', group: 'color', default: '#ffd7a1' },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  common: /* glsl */ `
${LIGHT}
${KNEE}
vec3 radialBlur(sampler2D t, vec2 uv, float span, int n) {
  vec2 toSrc = (u_source - uv) * span;
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  // Jitter the start per pixel so the steps do not show as rings.
  float j = hash21(uv * u_resolution + 7.0);
  for (int i = 0; i < 24; i++) {
    if (i >= n) break;
    float k = (float(i) + j) / float(n);
    float w = exp(-1.1 * k);
    sum += P(t, uv + toSrc * k).rgb * w;
    wsum += w;
  }
  return sum / wsum;
}
`,
  passes: [
    {
      name: 'bright',
      scale: 0.5,
      frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  vec4 c = backdropLin(uv, passTexel() * 0.25);
  float l = brightness(c.rgb);
  vec3 b = c.rgb * kneeWeight(l, u_threshold, 0.15);
  // Shafts: the light is broken up by angle around the source, drifting slowly.
  vec2 d = (uv - u_source) * aspect();
  float ang = atan(d.y, d.x);
  float trav = 0.6 * min(u_speed, 3.0);
  float n1 = circleNoise(vec2(cos(ang), sin(ang)) * 2.6 + u_seed, trav, cyc(0.1 * u_speed));
  float n2 = circleNoise(vec2(cos(ang), sin(ang)) * 7.5 + u_seed + 11.0, trav * 1.4, cyc(0.1 * u_speed));
  float shafts = smoothstep(0.15, 0.85, 0.5 + 0.9 * n1 + 0.5 * n2);
  b *= mix(1.0, shafts * 2.0, u_shimmer);
  // Strongest close to the source, as light from a sun just behind the picture.
  b *= 0.35 + 1.3 * exp(-length(d) * 2.2);
  return vec4(b, 1.0);
}`,
    },
    {
      name: 'longRays',
      scale: 0.5,
      frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) { return vec4(radialBlur(u_bright, uv, u_length, 24), 1.0); }`,
    },
    {
      name: 'rays',
      scale: 0.5,
      frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) { return vec4(radialBlur(u_longRays, uv, u_length / 20.0, 12), 1.0); }`,
    },
  ],
  frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec3 base = toLinear(src.rgb);
  vec3 rays = P(u_rays, uv).rgb * toLinear(u_tint) * u_intensity * 2.6;
  // A soft glow where the light comes from, so the source reads as a light.
  vec2 d = (uv - u_source) * aspect();
  rays += toLinear(u_tint) * u_intensity * 0.06 * exp(-dot(d, d) / 0.02);
  vec3 col = rolloff(base * src.a + rays);
  float a = max(src.a, clamp(max(rays.r, max(rays.g, rays.b)), 0.0, 1.0));
  return vec4(toSrgb(col / max(a, 1e-4)) + dither(fragCoord), a);
}
`,
});

/**
 * Anamorphic lens streaks: long thin horizontal lines of light through every highlight, as from a
 * cinema lens. Highlights are kept, then smeared along one direction in three passes of growing
 * reach, with no vertical spread at all.
 */
const streaks = defineShader({
  id: 'light.streaks',
  name: 'Light streaks',
  effect: true,
  caps: { tile: 'none', exports: [] },
  params: {
    threshold: { type: 'float', label: 'Threshold', group: 'light', hint: 'Only highlights brighter than this make streaks.', default: 0.84, min: 0, max: 1, rand: [0.78, 0.88] },
    length: { type: 'float', label: 'Streak length', group: 'shape', default: 1, min: 0.2, max: 2, rand: [0.7, 1.4] },
    intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1.3, min: 0, max: 3, rand: [0.9, 1.7] },
    tilt: { type: 'angle', label: 'Tilt', group: 'shape', default: 0, rand: [-5, 5] },
    tint: { type: 'color', label: 'Streak colour', group: 'color', default: '#5fa8ff' },
    keep: { type: 'float', label: 'Picture colour', group: 'color', hint: 'How much each streak keeps the colour of the highlight it comes from.', default: 0.25, min: 0, max: 1, rand: [0, 0.5] },
  },
  common: /* glsl */ `
${LIGHT}
${KNEE}
vec3 streakAlong(sampler2D t, vec2 uv, float stepTexels, vec2 texel) {
  vec2 dir = vec2(cos(u_tilt), sin(u_tilt)) * texel * stepTexels * u_length;
  vec3 sum = P(t, uv).rgb;
  float wsum = 1.0;
  for (int i = 1; i <= 10; i++) {
    float w = exp(-float(i) / 4.0);
    sum += (P(t, uv + dir * float(i)).rgb + P(t, uv - dir * float(i)).rgb) * w;
    wsum += 2.0 * w;
  }
  return sum / wsum;
}
`,
  passes: [
    {
      name: 'bright',
      scale: 0.5,
      frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  vec4 c = backdropLin(uv, passTexel() * 0.25);
  float l = brightness(c.rgb);
  vec3 hue = c.rgb / max(max(c.r, max(c.g, c.b)), 1e-4);
  float w = l * kneeWeight(l, u_threshold, 0.08);
  vec3 tint = mix(toLinear(u_tint), hue, u_keep);
  return vec4(tint * w, 1.0);
}`,
    },
    { name: 'near', scale: 0.5, frag: /* glsl */ `vec4 process(vec2 uv, vec2 fragCoord) { return vec4(streakAlong(u_bright, uv, 1.5, passTexel()), 1.0); }` },
    { name: 'mid', scale: 0.5, frag: /* glsl */ `vec4 process(vec2 uv, vec2 fragCoord) { return vec4(streakAlong(u_near, uv, 9.0, passTexel()), 1.0); }` },
    { name: 'far', scale: 0.5, frag: /* glsl */ `vec4 process(vec2 uv, vec2 fragCoord) { return vec4(streakAlong(u_mid, uv, 42.0, passTexel()), 1.0); }` },
  ],
  frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec3 base = toLinear(src.rgb) * src.a;
  vec3 s = (P(u_near, uv).rgb * 2.4 + P(u_mid, uv).rgb * 5.0 + P(u_far, uv).rgb * 2.6) * u_intensity;
  vec3 col = rolloff(base + s);
  float a = max(src.a, clamp(max(s.r, max(s.g, s.b)), 0.0, 1.0));
  return vec4(toSrgb(col / max(a, 1e-4)) + dither(fragCoord), a);
}
`,
});

/**
 * Glow: a coloured halo around the shapes in the picture, outside them only, as a neon sign or a
 * graphic outer glow. The shapes are found by brightness, by edges or by opacity, blurred at two
 * sizes, and the blur outside each shape becomes the glow. Unlike bloom, which spills only from
 * the brightest light in its own colour, this outlines every shape in a colour you choose.
 */
const glow = defineShader({
  id: 'light.glow',
  name: 'Glow',
  effect: true,
  caps: { tile: 'none', exports: [] },
  params: {
    around: {
      type: 'select',
      label: 'Glow around',
      group: 'shape',
      default: 'bright',
      options: [
        { value: 'bright', label: 'Bright shapes' },
        { value: 'edges', label: 'Edges' },
        { value: 'opaque', label: 'Opaque areas' },
      ],
      rand: ['bright', 'bright', 'edges'],
    },
    threshold: { type: 'float', label: 'Threshold', group: 'shape', hint: 'Parts brighter than this count as shapes.', default: 0.55, min: 0.05, max: 0.95, rand: [0.45, 0.65], when: (p) => p.around === 'bright' },
    color: { type: 'color', label: 'Glow colour', group: 'color', default: '#3ee0ff' },
    keep: { type: 'float', label: 'Picture colour', group: 'color', hint: 'Mix in the colour of each shape.', default: 0, min: 0, max: 1, rand: [0, 0.5] },
    radius: { type: 'float', label: 'Glow size', group: 'shape', default: 0.6, min: 0.15, max: 3, rand: [0.45, 0.9] },
    intensity: { type: 'float', label: 'Intensity', group: 'light', default: 2.2, min: 0, max: 4, rand: [1.7, 2.6] },
  },
  common: /* glsl */ `
${LIGHT}
const float GW[5] = float[](0.2270270, 0.1945946, 0.1216216, 0.0540540, 0.0162162);
vec4 blur(sampler2D t, vec2 uv, vec2 step) {
  vec4 sum = P(t, uv) * GW[0];
  for (int i = 1; i < 5; i++) {
    sum += P(t, uv + step * float(i) * 1.385) * GW[i];
    sum += P(t, uv - step * float(i) * 1.385) * GW[i];
  }
  return sum;
}
// How much of a pixel belongs to a shape, by the chosen rule. 'o' is a pixel step for edges.
float shapeMask(vec2 uv, vec2 o) {
  vec4 c = backdrop(uv);
  if (u_around == 2) return c.a;
  if (u_around == 0) return smoothstep(u_threshold - 0.05, u_threshold + 0.05, luma(c.rgb)) * c.a;
  float l = luma(c.rgb) * c.a;
  float lx = luma(backdrop(uv + vec2(o.x, 0.0)).rgb) - luma(backdrop(uv - vec2(o.x, 0.0)).rgb);
  float ly = luma(backdrop(uv + vec2(0.0, o.y)).rgb) - luma(backdrop(uv - vec2(0.0, o.y)).rgb);
  return clamp(length(vec2(lx, ly)) * 2.5, 0.0, 1.0);
}
`,
  passes: [
    {
      name: 'mask',
      scale: 0.5,
      frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  vec2 o = passTexel();
  float m = shapeMask(uv, o);
  vec4 c = backdrop(uv);
  vec3 lin = toLinear(c.rgb);
  vec3 hue = lin / max(max(lin.r, max(lin.g, lin.b)), 0.05);
  return vec4(hue * m, m);
}`,
    },
    { name: 'nearX', scale: 0.25, frag: /* glsl */ `vec4 process(vec2 uv, vec2 f) { return blur(u_mask, uv, vec2(passTexel().x * u_radius, 0.0)); }` },
    { name: 'nearY', scale: 0.25, frag: /* glsl */ `vec4 process(vec2 uv, vec2 f) { return blur(u_nearX, uv, vec2(0.0, passTexel().y * u_radius)); }` },
    { name: 'wideX', scale: 0.125, frag: /* glsl */ `vec4 process(vec2 uv, vec2 f) { return blur(u_nearY, uv, vec2(passTexel().x * u_radius * 1.6, 0.0)); }` },
    { name: 'wideY', scale: 0.125, frag: /* glsl */ `vec4 process(vec2 uv, vec2 f) { return blur(u_wideX, uv, vec2(0.0, passTexel().y * u_radius * 1.6)); }` },
  ],
  frag: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec3 base = toLinear(src.rgb) * src.a;
  vec4 g = P(u_nearY, uv) + P(u_wideY, uv) * 0.1;
  float inside = u_around == 1 ? 0.0 : shapeMask(uv, vec2(0.0));
  // Strongest right at the edge, falling away fast, with a faint wide tail.
  float amount = g.a * (1.0 - inside);
  amount = amount * amount * 2.6 + P(u_wideY, uv).a * (1.0 - inside) * 0.03;
  vec3 hue = g.a > 1e-4 ? g.rgb / g.a : vec3(1.0);
  vec3 tint = mix(toLinear(u_color), hue, u_keep);
  vec3 light = tint * amount * u_intensity;
  // The glow lights what it falls on and adds its own light where there is nothing.
  // Glow shows most where the picture is dark, as light does; bright areas take only a tint.
  vec3 col = rolloff(base + light * (0.15 + 0.85 * pow(1.0 - clamp(luma(base), 0.0, 1.0), 2.0)));
  float a = max(src.a, clamp(amount * u_intensity, 0.0, 1.0));
  return vec4(toSrgb(col / max(a, 1e-4)) + dither(fragCoord), a);
}
`,
});

/**
 * Light leaks: warm light from a film camera's gaps washing in from the edges of the frame. Each
 * leak is a soft burn anchored to an edge, hottest at the border and fading inward through the
 * palette (deep red at the fringe to pale gold at the core), streaked across like light on moving
 * film. It only reads the pixel beneath, so it tiles for large exports.
 */
const leaks = defineShader({
  id: 'light.leaks',
  name: 'Light leaks',
  effect: true,
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#b3121c', '#ff4d1a', '#ffa23a', '#ffe7b0'], moods: ['warm', 'vivid', 'soft'] },
  params: {
    leaks: { type: 'int', label: 'Leaks', group: 'shape', default: 3, min: 1, max: 5, rand: [2, 4] },
    reach: { type: 'float', label: 'Reach', group: 'shape', hint: 'How far the light washes in from the edge.', default: 0.5, min: 0.15, max: 1, rand: [0.38, 0.65] },
    intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1.25, min: 0, max: 2, rand: [0.9, 1.4] },
    streaks: { type: 'float', label: 'Streaks', group: 'texture', hint: 'Bands across the leak, as on film that moved past the gap.', default: 0.5, min: 0, max: 1, rand: [0.25, 0.75] },
    fade: { type: 'float', label: 'Faded film', group: 'color', hint: 'Lifts the shadows with a warm cast.', default: 0.25, min: 0, max: 1, rand: [0.1, 0.4] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${LIGHT}
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  vec3 base = toLinear(src.rgb) * src.a;
  vec2 asp = aspect();
  vec2 p = uv * asp;
  float s = floor(u_seed);
  float trav = 0.35 * min(u_speed, 3.0);

  float heat = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= u_leaks) break;
    float f = float(i);
    float h1 = hash11(f * 7.0 + s * 3.0 + 1.0), h2 = hash11(f * 13.0 + s * 5.0 + 2.0), h3 = hash11(f * 3.0 + s * 11.0 + 3.0);
    // Which edge (left, right, top, bottom; sides more often) and where along it. Anchors slide slowly.
    int side = int(floor(h1 * 6.0)) % 4;
    float along = 0.12 + 0.76 * h2 + 0.1 * sin(TAU * (cyc(0.05 * u_speed) * u_phase + h3));
    vec2 anchor, inward;
    if (side == 0) { anchor = vec2(0.0, along); inward = vec2(1.0, 0.0); }
    else if (side == 1) { anchor = vec2(asp.x, along); inward = vec2(-1.0, 0.0); }
    else if (side == 2) { anchor = vec2(along * asp.x, 0.0); inward = vec2(0.0, 1.0); }
    else { anchor = vec2(along * asp.x, 1.0); inward = vec2(0.0, -1.0); }
    vec2 tang = vec2(-inward.y, inward.x);
    vec2 q = p - anchor;
    float depth = dot(q, inward);
    float lat = dot(q, tang);
    // Wobble the outline so it is never a clean ellipse.
    float wob = circleNoise(vec2(lat * 2.2, depth * 1.5) + f * 9.0 + s, trav, cyc(0.1 * u_speed));
    float width = (0.32 + 0.3 * h3) * (0.7 + 0.6 * u_reach);
    float reach = u_reach * (0.6 + 0.5 * h2) * (1.0 + 0.35 * wob);
    float body = exp(-pow(max(depth, 0.0) / max(reach, 0.02), 1.4)) * exp(-pow(abs(lat + 0.06 * wob) / width, 2.0));
    // Bands across the leak, drifting.
    float band = circleNoise(vec2(lat * 7.0 + f * 3.0, 0.5 + f), trav * 0.8, cyc(0.1 * u_speed));
    body *= mix(1.0, clamp(0.75 + 0.9 * band, 0.0, 1.6), u_streaks);
    float breathe = 0.8 + 0.2 * sin(TAU * (cyc(0.1 * u_speed) * u_phase + h1));
    heat += body * breathe * (0.75 + 0.5 * h3);
  }
  heat *= u_intensity;

  // The colour runs through the palette with the strength of the light: red at the fringe, gold at the core.
  vec3 tone = toLinear(ramp(clamp(heat * 0.62, 0.0, 1.0)));
  vec3 leak = tone * heat * 2.2;
  vec3 lifted = base + toLinear(ramp(0.4)) * 0.05 * u_fade * (1.0 - base);
  lifted = mix(lifted, lifted * vec3(1.03, 0.98, 0.9) + 0.012, u_fade);
  // The leak stains what is under it with its colour, then adds its light (screen in linear light).
  lifted *= mix(vec3(1.0), tone * 1.6 / max(max(tone.r, tone.g), max(tone.b, 1e-3)), clamp(heat * 0.55, 0.0, 0.6));
  vec3 col = rolloff(1.0 - (1.0 - min(lifted, 1.0)) * exp(-leak));
  float a = max(src.a, clamp(heat, 0.0, 1.0));
  return vec4(toSrgb(col / max(a, 1e-4)) + dither(fragCoord), a);
}
`,
});

export const generators = [godRays, streaks, glow, leaks];
