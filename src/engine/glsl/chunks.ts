/** Shared GLSL available to every shader renderer. */

export const HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform vec2 u_resolution;   // full artwork size in pixels
uniform vec2 u_tileOffset;   // top-left of the tile being drawn, in artwork pixels
uniform vec2 u_targetSize;   // size of the tile being drawn
uniform float u_time;        // seconds
uniform float u_phase;       // time / duration
uniform float u_duration;    // seconds
uniform float u_seed;
uniform float u_unit;        // min(width, height) / 1000: use it for sizes so previews match exports
uniform float u_quality;     // 0.5 draft, 1 balanced, 2 high
uniform vec2 u_pointer;      // 0..1, top-left origin
uniform vec2 u_pointerVel;   // pointer movement per second, in canvas fractions
uniform sampler2D u_ramp;    // the layer palette as a gradient
uniform vec3 u_colors[12];   // the layer palette as separate sRGB colours
uniform int u_colorCount;
uniform sampler2D u_backdrop; // composite beneath this layer (effects only)

out vec4 fragColor;

#define PI 3.14159265359
#define TAU 6.28318530718

// Whole number of cycles per loop for a rate in cycles per second, so motion loops exactly.
float cyc(float rate) { return rate <= 0.0 ? 0.0 : max(1.0, floor(rate * u_duration + 0.5)); }

// Palette gradient at t (0..1).
vec3 ramp(float t) { return texture(u_ramp, vec2(clamp(t, 0.0, 1.0) * (255.0 / 256.0) + 0.5 / 256.0, 0.5)).rgb; }

// Aspect-corrected coordinates: x is stretched so circles stay round. Centre is (0.5 * aspect, 0.5).
vec2 aspect() { return vec2(u_resolution.x / u_resolution.y, 1.0); }

// Straight-alpha colour of the composite beneath, at artwork uv.
vec4 backdrop(vec2 uv) {
  vec2 l = (uv * u_resolution - u_tileOffset) / u_targetSize;
  l.y = 1.0 - l.y;
  vec4 c = texture(u_backdrop, l);
  return c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0);
}
`;

export const COLOR = /* glsl */ `
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 vibrance(vec3 c, float amount) { return mix(vec3(luma(c)), c, amount); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;

export const NOISE = /* glsl */ `
// Integer hashing: identical on every GPU, no sine banding.
uint hashU(uint x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }
uint hash2U(ivec2 p) { return hashU(uint(p.x) ^ hashU(uint(p.y) + 0x9e3779b9U)); }
uint hash3U(ivec3 p) { return hashU(uint(p.x) ^ hashU(uint(p.y) ^ hashU(uint(p.z) + 0x9e3779b9U) + 0x85ebca6bU)); }
float unorm(uint h) { return float(h) * (1.0 / 4294967295.0); }

float hash11(float p) { return unorm(hashU(uint(int(floor(p))) + 0x68bc21ebU)); }
float hash21(vec2 p) { return unorm(hash2U(ivec2(floor(p)))); }
vec2 hash22(vec2 p) { uint h = hash2U(ivec2(floor(p))); return vec2(unorm(h), unorm(hashU(h))); }
float hash31(vec3 p) { return unorm(hash3U(ivec3(floor(p)))); }

// Value noise, 0..1.
float vnoise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}

vec3 grad3(ivec3 p) {
  uint h = hash3U(p);
  vec3 g = vec3(float(h & 1023U), float((h >> 10) & 1023U), float((h >> 20) & 1023U)) * (2.0 / 1023.0) - 1.0;
  return normalize(g + 1e-4);
}

// Gradient noise, roughly -1..1.
float gnoise(vec3 x) {
  ivec3 i = ivec3(floor(x));
  vec3 f = fract(x);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad3(i), f);
  float b = dot(grad3(i + ivec3(1, 0, 0)), f - vec3(1, 0, 0));
  float c = dot(grad3(i + ivec3(0, 1, 0)), f - vec3(0, 1, 0));
  float d = dot(grad3(i + ivec3(1, 1, 0)), f - vec3(1, 1, 0));
  float e = dot(grad3(i + ivec3(0, 0, 1)), f - vec3(0, 0, 1));
  float g = dot(grad3(i + ivec3(1, 0, 1)), f - vec3(1, 0, 1));
  float h = dot(grad3(i + ivec3(0, 1, 1)), f - vec3(0, 1, 1));
  float k = dot(grad3(i + ivec3(1, 1, 1)), f - vec3(1, 1, 1));
  return 1.6 * mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}

// Fractal noise, roughly -1..1. 'octaves' up to 8.
float fbm(vec3 p, int octaves) {
  float sum = 0.0, amp = 0.5, norm = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    sum += amp * gnoise(p);
    norm += amp;
    p = p * 2.03 + vec3(17.13, 3.71, 9.37);
    amp *= 0.5;
  }
  return sum / norm;
}

// Noise that evolves through the loop and returns exactly to where it started.
// 'travel' is how far it moves through the noise per loop (0 = still).
float loopNoise(vec2 p, float travel) {
  float f = fract(u_phase);
  float z = f * travel;
  float n = mix(gnoise(vec3(p, z)), gnoise(vec3(p, z - travel)), f);
  return travel > 0.0 ? n / sqrt(f * f + (1.0 - f) * (1.0 - f)) : n;
}

float loopFbm(vec2 p, float travel, int octaves) {
  float f = fract(u_phase);
  float z = f * travel;
  float n = mix(fbm(vec3(p, z), octaves), fbm(vec3(p, z - travel), octaves), f);
  return travel > 0.0 ? n / sqrt(f * f + (1.0 - f) * (1.0 - f)) : n;
}
`;

export const FOOTER = /* glsl */ `
void main() {
  // Artwork pixel coordinates with the origin at the top-left, independent of tiling.
  vec2 fragCoord = vec2(gl_FragCoord.x + u_tileOffset.x, u_tileOffset.y + u_targetSize.y - gl_FragCoord.y);
  vec2 uv = fragCoord / u_resolution;
  vec4 c = clamp(mainImage(uv, fragCoord), 0.0, 1.0);
  fragColor = vec4(c.rgb * c.a, c.a);
}
`;
