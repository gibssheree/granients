import type { BlendMode } from '../types';

export const BLEND_INDEX: Record<BlendMode, number> = {
  normal: 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  'soft-light': 4,
  'hard-light': 5,
  'color-dodge': 6,
  'color-burn': 7,
  darken: 8,
  lighten: 9,
  difference: 10,
  exclusion: 11,
  add: 12,
  hue: 13,
  saturation: 14,
  color: 15,
  luminosity: 16,
};

/**
 * Composite one layer over the accumulated image.
 * Both inputs are premultiplied; blending happens on straight colour (W3C compositing rules).
 */
export const BLEND_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_dst;
uniform sampler2D u_src;
uniform int u_mode;
uniform float u_opacity;
out vec4 fragColor;

float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 clipColor(vec3 c) {
  float l = lum(c), n = min(c.r, min(c.g, c.b)), x = max(c.r, max(c.g, c.b));
  if (n < 0.0) c = l + (c - l) * l / (l - n);
  if (x > 1.0) c = l + (c - l) * (1.0 - l) / (x - l);
  return c;
}
vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lum(c))); }
float sat(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
vec3 setSat(vec3 c, float s) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  return mx > mn ? (c - mn) * s / (mx - mn) : vec3(0.0);
}
float softLight(float b, float s) {
  if (s <= 0.5) return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
  return b + (2.0 * s - 1.0) * (d - b);
}
float dodge(float b, float s) { return b <= 0.0 ? 0.0 : (s >= 1.0 ? 1.0 : min(1.0, b / (1.0 - s))); }
float burn(float b, float s) { return b >= 1.0 ? 1.0 : (s <= 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - b) / s)); }

vec3 blend(vec3 b, vec3 s) {
  if (u_mode == 1) return b * s;
  if (u_mode == 2) return b + s - b * s;
  if (u_mode == 3) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, b));
  if (u_mode == 4) return vec3(softLight(b.r, s.r), softLight(b.g, s.g), softLight(b.b, s.b));
  if (u_mode == 5) return mix(2.0 * b * s, 1.0 - 2.0 * (1.0 - b) * (1.0 - s), step(0.5, s));
  if (u_mode == 6) return vec3(dodge(b.r, s.r), dodge(b.g, s.g), dodge(b.b, s.b));
  if (u_mode == 7) return vec3(burn(b.r, s.r), burn(b.g, s.g), burn(b.b, s.b));
  if (u_mode == 8) return min(b, s);
  if (u_mode == 9) return max(b, s);
  if (u_mode == 10) return abs(b - s);
  if (u_mode == 11) return b + s - 2.0 * b * s;
  if (u_mode == 12) return min(vec3(1.0), b + s);
  if (u_mode == 13) return setLum(setSat(s, sat(b)), lum(b));
  if (u_mode == 14) return setLum(setSat(b, sat(s)), lum(b));
  if (u_mode == 15) return setLum(s, lum(b));
  if (u_mode == 16) return setLum(b, lum(s));
  return s;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 d = texelFetch(u_dst, p, 0);
  vec4 s = texelFetch(u_src, p, 0);
  float sa = s.a * u_opacity;
  vec3 cb = d.a > 0.0 ? d.rgb / d.a : vec3(0.0);
  vec3 cs = s.a > 0.0 ? s.rgb / s.a : vec3(0.0);
  vec3 mixed = blend(cb, cs);
  vec3 co = sa * (1.0 - d.a) * cs + sa * d.a * mixed + (1.0 - sa) * d.a * cb;
  fragColor = vec4(co, sa + d.a * (1.0 - sa));
}
`;

/**
 * Last pass: global adjustments and a 1-bit dither so smooth gradients do not band.
 * Writes premultiplied colour to the screen, or straight colour for transparent export.
 */
export const FINAL_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform vec4 u_adjust;       // temperature, saturation, brightness, contrast: each -1..1
uniform vec2 u_tileOffset;
uniform vec2 u_targetSize;
uniform bool u_straight;
out vec4 fragColor;

uint hashU(uint x) { x ^= x >> 16; x *= 0x7feb352dU; x ^= x >> 15; x *= 0x846ca68bU; x ^= x >> 16; return x; }

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(u_src, p, 0);
  vec3 rgb = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);

  float t = u_adjust.x;
  rgb *= vec3(1.0 + 0.16 * t, 1.0 + 0.02 * t, 1.0 - 0.16 * t);
  rgb *= pow(2.0, u_adjust.z);
  float k = u_adjust.w;
  rgb = (rgb - 0.5) * (k > 0.0 ? 1.0 + 1.5 * k : 1.0 + k) + 0.5;
  float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(vec3(l), rgb, 1.0 + u_adjust.y);

  // Triangular dither, keyed to artwork pixels so tiles line up.
  ivec2 q = ivec2(int(gl_FragCoord.x + u_tileOffset.x), int(u_tileOffset.y + u_targetSize.y - gl_FragCoord.y));
  uint h = hashU(uint(q.x) ^ hashU(uint(q.y) + 0x9e3779b9U));
  float n = (float(h & 0xffffU) + float(h >> 16)) / 65535.0 - 1.0;
  rgb = clamp(rgb + n / 255.0, 0.0, 1.0);

  fragColor = u_straight ? vec4(rgb, c.a) : vec4(rgb * c.a, c.a);
}
`;

/**
 * Composite a layer that has been moved, scaled, rotated, tilted, recoloured or distorted.
 * Distortions happen on screen; then the 3D tilt and the move/scale/rotate are undone to find
 * which pixel of the layer lands here. Outside the layer is transparent.
 */
export const BLEND_TRANSFORM_FRAG = BLEND_FRAG.replace(
  'void main() {',
  /* glsl */ `
uniform vec2 u_res;
uniform vec2 u_tileOffset;
uniform vec2 u_targetSize;
uniform mat3 u_inv;
uniform vec2 u_tilt;
uniform float u_hue;
uniform float u_warp;
uniform float u_push;
uniform float u_reach;
uniform float u_ripple;
uniform float u_rippleAge;
uniform vec2 u_rippleAt;
uniform vec2 u_pointer;
uniform float u_phase;
uniform float u_seed;
uniform int u_transformed;

vec3 hashG(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return normalize(fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0 + 1e-4);
}
float gnoiseX(vec3 x) {
  vec3 i = floor(x), f = fract(x), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dot(hashG(i), f), dot(hashG(i + vec3(1, 0, 0)), f - vec3(1, 0, 0)), u.x),
                 mix(dot(hashG(i + vec3(0, 1, 0)), f - vec3(0, 1, 0)), dot(hashG(i + vec3(1, 1, 0)), f - vec3(1, 1, 0)), u.x), u.y),
             mix(mix(dot(hashG(i + vec3(0, 0, 1)), f - vec3(0, 0, 1)), dot(hashG(i + vec3(1, 0, 1)), f - vec3(1, 0, 1)), u.x),
                 mix(dot(hashG(i + vec3(0, 1, 1)), f - vec3(0, 1, 1)), dot(hashG(i + vec3(1, 1, 1)), f - vec3(1, 1, 1)), u.x), u.y), u.z) * 1.8;
}
// Noise that returns to its start at the loop point.
float loopN(vec2 p, float travel) {
  float f = fract(u_phase);
  return mix(gnoiseX(vec3(p, f * travel)), gnoiseX(vec3(p, (f - 1.0) * travel)), f);
}
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1, 0, 0, 0, c, s, 0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0, -s, 0, 1, 0, s, 0, c); }

vec4 sampleLayer(ivec2 frag) {
  if (u_transformed == 0) return texelFetch(u_src, frag, 0);
  vec2 art = vec2(gl_FragCoord.x + u_tileOffset.x, u_tileOffset.y + u_targetSize.y - gl_FragCoord.y);
  vec2 asp = vec2(u_res.x / u_res.y, 1.0);
  vec2 q = (art / u_res - 0.5) * asp;

  // Push away from (or pull toward) the pointer.
  if (u_push != 0.0) {
    vec2 d = q - (u_pointer - 0.5) * asp;
    float r = length(d);
    float fall = exp(-(r * r) / (u_reach * u_reach));
    q -= (r > 1e-5 ? d / r : vec2(0.0)) * u_push * 0.45 * u_reach * fall;
  }
  // Rings spreading from the last click.
  if (u_ripple > 0.0) {
    vec2 d = q - (u_rippleAt - 0.5) * asp;
    float r = length(d);
    float front = r - u_rippleAge * 0.45;
    float w = sin(front * 40.0) * exp(-front * front * 10.0) * exp(-u_rippleAge * 0.45);
    q -= (r > 1e-5 ? d / r : vec2(0.0)) * u_ripple * 0.05 * w;
  }
  // Flowing noise.
  if (u_warp > 0.0) {
    vec2 n = vec2(loopN(q * 2.2 + u_seed, 1.6), loopN(q * 2.2 + 17.3 + u_seed, 1.6));
    q += n * u_warp * 0.09;
  }
  // Undo the 3D tilt: find where the screen ray meets the tilted card.
  if (u_tilt != vec2(0.0)) {
    const float D = 2.2;
    mat3 R = ry(u_tilt.x * 0.9) * rx(u_tilt.y * 0.9);
    vec3 n = R * vec3(0.0, 0.0, 1.0);
    vec3 o = vec3(0.0, 0.0, -D);
    vec3 dir = vec3(q, D);
    float t = -dot(o, n) / dot(dir, n);
    if (t <= 0.0) return vec4(0.0);
    q = (transpose(R) * (o + dir * t)).xy;
  }
  q = (u_inv * vec3(q, 1.0)).xy;
  vec2 uv = q / asp + 0.5;
  vec2 l = (uv * u_res - u_tileOffset) / u_targetSize;
  l.y = 1.0 - l.y;
  if (any(lessThan(l, vec2(0.0))) || any(greaterThan(l, vec2(1.0)))) return vec4(0.0);
  vec4 c = texture(u_src, l);
  if (u_hue != 0.0 && c.a > 0.0) {
    // Turn the hue in YIQ space, keeping brightness.
    vec3 rgb = c.rgb / c.a;
    vec3 yiq = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312) * rgb;
    float cs = cos(u_hue), sn = sin(u_hue);
    yiq.yz = mat2(cs, sn, -sn, cs) * yiq.yz;
    rgb = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703) * yiq;
    c.rgb = clamp(rgb, 0.0, 1.0) * c.a;
  }
  return c;
}

void main() {`,
).replace('vec4 s = texelFetch(u_src, p, 0);', 'vec4 s = sampleLayer(p);');
