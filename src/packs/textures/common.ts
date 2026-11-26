/**
 * GLSL shared by the texture pack's renderers. This file holds no renderer of its own:
 * each chunk is pasted in front of a shader that needs it.
 */

/** A whole-number seed and seed-dependent offsets, so every seed gives a different but stable picture. */
export const SEED = /* glsl */ `
float seedInt() { return floor(u_seed * 64.0 + 0.5); }
// A stable 2-D offset for noise coordinates. 'k' picks which one.
vec2 seedShift(float k) {
  float s = seedInt() + k * 131.0;
  return vec2(hash11(s), hash11(s + 57.0)) * 61.0;
}
`;

/** Cellular (Worley) noise. */
export const CELLS = /* glsl */ `
// x: distance to the nearest point, y: to the second nearest, z: a random number for the nearest cell.
vec3 cellular(vec2 p, float jitter) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 r = hash22(i + g);
      vec2 d = g + 0.5 + jitter * (r - 0.5) - f;
      float dist = dot(d, d);
      if (dist < d1) { d2 = d1; d1 = dist; id = fract(r.x * 7.31 + r.y * 3.17); }
      else if (dist < d2) d2 = dist;
    }
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}
`;

/** Lighting helpers. Angles are clockwise from the top, like a compass, in the artwork's y-down space. */
export const LIGHT = /* glsl */ `
// Unit vector from the surface toward a light. 'height' is 0 (grazing) .. 1 (straight above).
vec3 lightFrom(float angle, float height) {
  float e = clamp(height, 0.02, 1.0) * 0.5 * PI;
  return vec3(sin(angle) * cos(e), -cos(angle) * cos(e), sin(e));
}
// Unit normal of a height field from its slope.
vec3 normalFrom(vec2 slope) { return normalize(vec3(-slope, 1.0)); }
`;

/** The k-th darkest colour of a discrete palette, so palettes work whatever order they are in. */
export const PALETTE_RANK = /* glsl */ `
vec3 paletteByRank(int k) {
  int n = max(u_colorCount, 1);
  vec3 found = u_colors[0];
  for (int i = 0; i < 12; i++) {
    if (i >= n) break;
    float li = luma(u_colors[i]);
    int rank = 0;
    for (int j = 0; j < 12; j++) {
      if (j >= n) break;
      float lj = luma(u_colors[j]);
      if (lj < li || (lj == li && j < i)) rank++;
    }
    if (rank == k) found = u_colors[i];
  }
  return found;
}
`;
