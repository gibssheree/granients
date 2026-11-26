/**
 * GLSL shared by the nature pack's renderers. This file holds no renderer of its own: each chunk
 * is pasted in front of a shader that needs it.
 */

export const NATURE = /* glsl */ `
// A whole-number seed, so seeded offsets stay stable.
float seedInt() { return floor(u_seed); }

// Compress the brightest channel above 'knee' instead of clipping, so bright light keeps its colour.
vec3 softClip(vec3 c, float knee) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak > knee) c *= (knee + (1.0 - knee) * (1.0 - exp(-(peak - knee) / (1.0 - knee)))) / peak;
  return c;
}

// Smooth 3-D value noise, 0..1. Cheaper than gradient noise; good for volumes.
float vnoise3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = hash31(i), b = hash31(i + vec3(1, 0, 0)), c = hash31(i + vec3(0, 1, 0)), d = hash31(i + vec3(1, 1, 0));
  float e = hash31(i + vec3(0, 0, 1)), g = hash31(i + vec3(1, 0, 1)), h = hash31(i + vec3(0, 1, 1)), k = hash31(i + vec3(1, 1, 1));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}

// Fractal value noise, 0..1.
float vfbm3(vec3 p, int octaves) {
  float sum = 0.0, amp = 0.5, norm = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    sum += amp * vnoise3(p);
    norm += amp;
    p = p * 2.02 + vec3(5.1, 1.7, 3.3);
    amp *= 0.5;
  }
  return sum / norm;
}

// Fractal 2-D value noise, 0..1.
float vfbm2(vec2 p, int octaves) {
  float sum = 0.0, amp = 0.5, norm = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    sum += amp * vnoise(p);
    norm += amp;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 7.7);
    amp *= 0.5;
  }
  return sum / norm;
}

// Colour of a star from its temperature, 0 (cool red) .. 1 (hot blue-white). Linear.
vec3 starTint(float t) {
  vec3 c = mix(vec3(1.0, 0.52, 0.28), vec3(1.0, 0.9, 0.78), smoothstep(0.0, 0.45, t));
  return mix(c, vec3(0.62, 0.75, 1.0), smoothstep(0.5, 1.0, t));
}
`;
