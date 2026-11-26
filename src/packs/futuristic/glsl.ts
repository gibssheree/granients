/** GLSL shared by several renderers in this pack. This file registers nothing itself. */

/**
 * Helpers that need nothing but the engine's built-ins: palette access in linear colour,
 * looping angles and 3D noise, a camera for analytic scenes, ray/shape intersections and the
 * final highlight roll-off + sRGB conversion (with a whisper of dither against banding).
 */
export const FX = /* glsl */ `
vec3 palLin(float t) { return toLinear(ramp(t)); }
vec3 colLin(int i) { int n = max(u_colorCount, 1); return toLinear(u_colors[i % n]); }
// The palette colour pushed to full brightness: good for light sources, whatever the palette holds.
vec3 glowCol(vec3 c) { return c / max(max(c.r, max(c.g, c.b)), 0.02); }
float seedHash(float k) { return hash11(floor(u_seed) * 7.0 + k); }

// An angle that turns a whole number of times per loop for a rate in turns per second.
float loopAngle(float rate) { return TAU * fract(cyc(rate) * u_phase); }

// 3D gradient noise that drifts through the loop and returns exactly to where it started.
float loopNoise3(vec3 p, float travel) {
  float f = fract(u_phase);
  vec3 dir = vec3(0.37, 0.61, 0.70);
  float n = mix(gnoise(p + dir * (f * travel)), gnoise(p + dir * ((f - 1.0) * travel)), f);
  return travel > 0.0 ? n / sqrt(f * f + (1.0 - f) * (1.0 - f)) : n;
}

// Camera for analytic scenes (the same lens as cameraRay).
vec3 viewRay(vec2 uv, vec3 ro, vec3 ta, float zoom) {
  vec2 p = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  p.y = -p.y;
  vec3 f = normalize(ta - ro);
  vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f));
  vec3 u = cross(f, r);
  return normalize(p.x * r + p.y * u + zoom * f);
}

// Entry and exit distances of a ray through a sphere; x < 0 and y < 0 when missed.
vec2 iSphere(vec3 ro, vec3 rd, vec3 c, float r) {
  vec3 oc = ro - c;
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + r * r;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
// Distance along a ray to the plane dot(p, n) = h, or -1.
float iPlane(vec3 ro, vec3 rd, vec3 n, float h) {
  float d = dot(rd, n);
  if (abs(d) < 1e-5) return -1.0;
  float t = (h - dot(ro, n)) / d;
  return t > 0.0 ? t : -1.0;
}
// Entry/exit of an axis-aligned box centred at c with half size b.
vec2 iBox(vec3 ro, vec3 rd, vec3 c, vec3 b) {
  vec3 m = 1.0 / rd;
  vec3 n = m * (ro - c);
  vec3 k = abs(m) * b;
  vec3 t1 = -n - k, t2 = -n + k;
  float tn = max(max(t1.x, t1.y), t1.z);
  float tf = min(min(t2.x, t2.y), t2.z);
  if (tn > tf || tf < 0.0) return vec2(-1.0);
  return vec2(tn, tf);
}

// Highlights ease toward white instead of clipping; the colour's hue survives.
vec3 rolloff(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.8) {
    float np = 0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) / 0.2));
    vec3 s = c * (np / peak);
    float w = clamp((peak - 0.8) / 3.0, 0.0, 1.0);
    c = mix(s, vec3(np), w * w);
  }
  return c;
}
// Linear colour to the final straight sRGB pixel.
vec4 finish(vec3 lin, vec2 fragCoord) {
  vec3 c = toSrgb(rolloff(max(lin, 0.0)));
  c += (hash21(fragCoord) - 0.5) / 255.0;
  return vec4(c, 1.0);
}
`;

/** Marching helpers that need `float map(vec3 p)` declared before them. */
export const MARCH_LITE = /* glsl */ `
// Like march(), but from tmin with a fixed step budget (for reflections and secondary rays).
float marchLite(vec3 ro, vec3 rd, float tmin, float far, int maxSteps) {
  float t = tmin;
  for (int i = 0; i < 128; i++) {
    if (i >= maxSteps) break;
    float d = map(ro + rd * t);
    if (abs(d) < 0.001 * (1.0 + t)) return t;
    t += d * 0.9;
    if (t > far) break;
  }
  return -1.0;
}
// A cheaper soft shadow with a fixed step budget.
float shadowLite(vec3 ro, vec3 rd, float tmin, float tmax, float k, int maxSteps) {
  float res = 1.0, t = tmin;
  for (int i = 0; i < 64; i++) {
    if (i >= maxSteps) break;
    float h = map(ro + rd * t);
    res = min(res, k * h / t);
    t += clamp(h, 0.02, 0.3);
    if (res < 0.002 || t > tmax) break;
  }
  return clamp(res, 0.0, 1.0);
}
`;
