/**
 * GLSL shared by the light renderers: a highlight roll-off that keeps colour, emissive palette
 * colours, scattering phase functions and gradient noise that repeats exactly (for drifting fog
 * that loops). Include `${LIGHT}` in a shader's `frag` or `common`.
 */
export const LIGHT = /* glsl */ `
// Linear below the knee, then eases toward 1 without a visible kink.
float shoulder(float x) { return x < 0.62 ? x : 0.62 + 0.38 * (1.0 - exp(-(x - 0.62) / 0.38)); }

// Compress strong light by its brightest channel so it keeps its hue. Very strong light pales a
// little toward white, as on film, but never flattens to pure white.
vec3 rolloff(vec3 c) {
  c = max(c, 0.0);
  float peak = max(max(c.r, c.g), max(c.b, 1e-6));
  float m = shoulder(peak);
  vec3 col = c * (m / peak);
  return mix(col, vec3(m), 0.42 * smoothstep(1.3, 7.0, peak));
}

// A palette colour as light: linear, with its brightest channel at 1, so even dark swatches glow.
vec3 emissive(vec3 srgb) {
  vec3 c = toLinear(srgb);
  float p = max(max(c.r, c.g), c.b);
  return p < 1e-4 ? vec3(1.0) : c / p;
}

// Palette colour i as light, wrapping around the palette.
vec3 palLight(int i) {
  int n = max(u_colorCount, 1);
  return emissive(u_colors[((i % n) + n) % n]);
}

// Angle that makes whole turns over the loop at about 'rate' turns per second. Wrapped before the
// sine is taken, so the last frame matches the first bit for bit (ray-traced scenes amplify tiny errors).
float loopAngle(float rate) { return TAU * fract(cyc(rate) * u_phase); }

// Less than one 8-bit step of noise, to hide banding in smooth dark gradients.
float dither(vec2 fragCoord) { return (hash21(fragCoord + 17.0) - 0.5) / 255.0; }

// Henyey-Greenstein phase function: how much light scatters by an angle (g > 0 favours forward).
float phaseHG(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 1e-4), 1.5));
}

// Gradient noise that repeats every 'per' lattice cells on each axis (whole numbers). Sliding it by
// a whole period over the loop returns it exactly to where it started.
ivec3 wrapCell(ivec3 i, ivec3 per) { return i - per * ivec3(floor(vec3(i) / vec3(per))); }
float pnoise(vec3 x, ivec3 per) {
  ivec3 i = ivec3(floor(x));
  vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad3(wrapCell(i, per)), f);
  float b = dot(grad3(wrapCell(i + ivec3(1, 0, 0), per)), f - vec3(1, 0, 0));
  float c = dot(grad3(wrapCell(i + ivec3(0, 1, 0), per)), f - vec3(0, 1, 0));
  float d = dot(grad3(wrapCell(i + ivec3(1, 1, 0), per)), f - vec3(1, 1, 0));
  float e = dot(grad3(wrapCell(i + ivec3(0, 0, 1), per)), f - vec3(0, 0, 1));
  float g = dot(grad3(wrapCell(i + ivec3(1, 0, 1), per)), f - vec3(1, 0, 1));
  float h = dot(grad3(wrapCell(i + ivec3(0, 1, 1), per)), f - vec3(0, 1, 1));
  float k = dot(grad3(wrapCell(i + ivec3(1, 1, 1), per)), f - vec3(1, 1, 1));
  return 1.6 * mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}

// Noise that travels along a circle through noise space over the loop: smooth, full contrast and
// exactly periodic. 'radius' sets how far it changes over one loop (0 = still).
float circleNoise(vec2 p, float radius, float cycles) {
  float a = TAU * cycles * u_phase;
  return gnoise(vec3(p + radius * vec2(cos(a), sin(a)), 3.7 + 0.37 * p.x));
}
`;
