/**
 * GLSL shared by the glitch pack's renderers. This file holds no renderer of its own:
 * each chunk is pasted in front of a shader that needs it.
 */

/**
 * Digital timing, seeded random numbers and safe reads of the picture beneath.
 *
 * Glitches hold, then jump. The loop is cut into a whole number of steps; every random choice is
 * hashed from the step index, so step 0 comes round again exactly when the loop ends, and a rate
 * of 0 is a single still step.
 */
export const GLITCH = /* glsl */ `
float seedInt() { return floor(u_seed * 64.0 + 0.5); }

float stepCount(float rate) { return max(1.0, floor(rate * u_duration + 0.5)); }
// Index of the current step, 0 .. stepCount - 1.
float stepAt(float rate) { float n = stepCount(rate); return mod(floor(fract(u_phase) * n + 1e-4), n); }
// How far through the current step, 0..1.
float stepFrac(float rate) { float n = stepCount(rate); return fract(fract(u_phase) * n + 1e-4); }

// Random numbers fixed for step k. 'salt' is a whole number naming what the number is for.
float rnd(float k, float salt) { return unorm(hash3U(ivec3(int(k), int(seedInt()), int(salt)))); }
vec2 rnd2(float k, float salt) { uint h = hash3U(ivec3(int(k), int(seedInt()), int(salt))); return vec2(unorm(h), unorm(hashU(h))); }
// Random numbers for a cell (two whole numbers) in step k.
float cellRnd(vec2 id, float k, float salt) {
  return unorm(hash3U(ivec3(ivec2(floor(id)), int(k) * 7919 + int(seedInt()) * 131 + int(salt))));
}
vec2 cellRnd2(vec2 id, float k, float salt) {
  uint h = hash3U(ivec3(ivec2(floor(id)), int(k) * 7919 + int(seedInt()) * 131 + int(salt)));
  return vec2(unorm(h), unorm(hashU(h)));
}
// 1 on the steps that break badly, 0 on the rest. 'chance' is the share of bad steps.
float burstAt(float k, float chance) { return step(1.0 - chance, rnd(k, 977.0)); }

// The picture beneath, held inside the frame.
vec4 under(vec2 uv) { return backdrop(clamp(uv, 0.0, 1.0)); }
// The picture beneath, wrapping round sideways like a digital frame buffer.
vec4 underWrap(vec2 uv) { return backdrop(vec2(fract(uv.x), clamp(uv.y, 0.0, 1.0))); }
vec2 mirrorUv(vec2 u) { return 1.0 - abs(1.0 - mod(u, 2.0)); }
vec4 underMirror(vec2 uv) { return backdrop(mirrorUv(uv)); }

// Ease the brightest channel toward white instead of clipping it.
vec3 rolloff(vec3 c) {
  c = max(c, 0.0);
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.85) c *= (0.85 + 0.15 * (1.0 - exp(-(peak - 0.85) / 0.15))) / peak;
  return c;
}

// YIQ, the colour space of analogue television: brightness plus two colour axes.
vec3 toYiq(vec3 c) { return mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312) * c; }
vec3 fromYiq(vec3 c) { return mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703) * c; }
vec3 hueTurn(vec3 c, float a) { vec3 y = toYiq(c); y.yz = rot(a) * y.yz; return fromYiq(y); }
`;
