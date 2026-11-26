/** GLSL shared by several renderers in this pack. This file registers nothing itself. */

/**
 * `paletteLit(t, light)`: the palette colour at `t`, with its brightness replaced by `light`
 * (linear, 0..1). Renderers that shade a surface use it so that shadows stay dark and highlights
 * stay bright whatever colours the palette holds: the palette then only decides the tint.
 */
export const PALETTE_LIT = /* glsl */ `
vec3 paletteLit(float t, float light) {
  light = clamp(light, 0.0, 1.0);
  vec3 c = toLinear(ramp(t));
  vec3 lit = c * (light / max(luma(c), 0.03));
  // A colour too bright for its hue eases toward white rather than clipping.
  float peak = max(lit.r, max(lit.g, lit.b));
  if (peak > 1.0) lit = vec3(light) + (lit - light) * ((1.0 - light) / max(peak - light, 1e-4));
  return lit;
}
`;
