import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * Inflatables bobbing in a pool: a striped ring, a star, a heart and a beach ball. Each flat shape
 * is blown up into 3D (its outline puffed into a rounded cushion that is fattest in the middle,
 * with a welded seam around the edge) and given a wet, glossy vinyl finish. The water reflects
 * them, refracts the tiled floor and throws moving caustics and soft shadows onto it.
 */
export const generators = [
  defineShader({
    id: 'futuristic.inflatable',
    name: 'Pool inflatables',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#ff5c8a', '#ffd23f', '#ff8a3d', '#4d9fff'], moods: ['vivid', 'warm', 'soft'] },
    params: {
      water: { type: 'color', label: 'Water', group: 'color', default: '#27c4d6' },
      puff: { type: 'float', label: 'Inflation', group: 'shape', hint: 'How fat the inflatables are blown up.', default: 0.6, min: 0.2, max: 1, rand: [0.45, 0.85] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.7, max: 1.3, rand: [0.9, 1.15] },
      waves: { type: 'float', label: 'Ripples', group: 'distort', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      caustics: { type: 'float', label: 'Caustics', group: 'light', hint: 'Bright light patterns on the pool floor.', default: 0.8, min: 0, max: 1.5, rand: [0.5, 1.2] },
      gloss: { type: 'float', label: 'Shine', group: 'light', default: 0.85, min: 0.2, max: 1, rand: [0.65, 1] },
      speed: { type: 'float', label: 'Drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
const float POOL_FLOOR = -1.1;
const vec3 SUN = vec3(-0.45, 0.85, 0.3);

float dot2(vec2 v) { return dot(v, v); }
float sdStar5(vec2 p, float r, float rf) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292);
  const vec2 k2 = vec2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}

// A flat outline (distance d2, negative inside) blown up into a cushion of height y.
float inflate(float d2, float y, float R) {
  float fat = 1.0 + 0.9 * u_puff * smoothstep(0.0, 0.5, -d2);
  float d = length(vec2(max(d2 + R, 0.0), y / fat)) - R;
  d += 0.012 * exp(-y * y / 0.0012) * smoothstep(-0.15, 0.0, d2);   // welded seam
  return d * 0.75;
}

vec4 floatPose(int i) {
  float a = loopAngle(0.04 * u_speed);
  float f = float(i);
  vec2 base = i == 0 ? vec2(-1.55, 0.15) : i == 1 ? vec2(1.35, -0.55) : i == 2 ? vec2(0.55, 1.35) : vec2(-0.25, -1.35);
  base += 0.22 * vec2(cos(a + f * 1.7), sin(a + f * 1.7));
  float bob = 0.04 * sin(loopAngle(0.15 * u_speed) + f * 2.0);
  return vec4(base.x, bob, base.y, a * (mod(f, 2.0) < 0.5 ? 0.3 : -0.3) + f);
}

// x ring, y star, z heart, w ball
vec4 parts(vec3 p) {
  float s = u_size;
  float R = 0.13 + 0.17 * u_puff;
  vec4 pz = floatPose(0);
  vec3 q = rotY(pz.w) * (p - pz.xyz);
  float ring = sdTorus(q, vec2(0.78 * s, (0.2 + 0.14 * u_puff) * s));
  pz = floatPose(1);
  q = rotY(pz.w) * (p - pz.xyz);
  float star = inflate(sdStar5(q.xz, 0.95 * s, 0.5), q.y - 0.05, R * s);
  pz = floatPose(2);
  q = rotY(pz.w) * (p - pz.xyz);
  float hs = 0.95 * s;
  float heart = inflate(sdHeart(q.xz / hs * vec2(1.0, -1.0) + vec2(0.0, 0.55)) * hs, q.y - 0.05, R * s);
  pz = floatPose(3);
  float ball = length(p - pz.xyz - vec3(0.0, 0.28 * s, 0.0)) - 0.48 * s;
  return vec4(ring, star, heart, ball);
}
float map(vec3 p) {
  vec4 k = parts(p);
  return min(min(k.x, k.y), min(k.z, k.w));
}
${RAYMARCH}
${MARCH_LITE}

float waveH(vec2 x) {
  float h = 0.0;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    vec2 dir = vec2(cos(f * 2.3 + 0.4), sin(f * 2.3 + 0.4));
    float k = 2.2 + f * 1.7;
    h += sin(dot(dir, x) * k + loopAngle(0.1 * u_speed) * (f + 1.0)) / k;
  }
  return h * 0.06 * u_waves;
}
vec3 waterNormal(vec2 x) {
  float e = 0.01;
  float h = waveH(x);
  return normalize(vec3(-(waveH(x + vec2(e, 0.0)) - h) / e, 1.0, -(waveH(x + vec2(0.0, e)) - h) / e));
}

vec3 skyCol(vec3 d) {
  return mix(vec3(0.85, 0.92, 1.0), vec3(0.35, 0.6, 0.95), smoothstep(0.0, 0.8, d.y)) * 1.1 + vec3(3.0) * pow(max(dot(d, normalize(SUN)), 0.0), 200.0);
}

vec3 vinyl(vec3 p, vec3 rd) {
  vec3 n = calcNormal(p);
  vec4 k = parts(p);
  float m = min(min(k.x, k.y), min(k.z, k.w));
  vec3 alb;
  if (k.x == m) {
    vec4 pz = floatPose(0);
    vec3 q = rotY(pz.w) * (p - pz.xyz);
    float seg = floor((atan(q.z, q.x) / TAU + 0.5) * 8.0);
    alb = mod(seg, 2.0) < 0.5 ? colLin(0) : vec3(0.92);
  } else if (k.y == m) alb = colLin(1);
  else if (k.z == m) alb = colLin(2);
  else {
    vec4 pz = floatPose(3);
    vec3 q = rotY(pz.w * 2.0) * (p - pz.xyz);
    float seg = floor((atan(q.z, q.x) / TAU + 0.5) * 6.0);
    alb = mod(seg, 2.0) < 0.5 ? colLin(int(seg) / 2 + 1) : vec3(0.93);
    if (abs(normalize(q - vec3(0.0, 0.28 * u_size, 0.0)).y) > 0.93) alb = vec3(0.93);
  }
  if (luma(alb) < 0.1) alb = glowCol(alb) * 0.5;
  vec3 L = normalize(SUN);
  float wrap = clamp((dot(n, L) + 0.3) / 1.3, 0.0, 1.0);
  float sh = shadowLite(p + n * 0.01, L, 0.02, 4.0, 10.0, 24);
  vec3 col = alb * (0.25 + 0.85 * wrap * mix(0.5, 1.0, sh));
  col += alb * 0.25 * pow(1.0 - max(dot(n, -rd), 0.0), 2.0);       // light glowing through thin vinyl
  vec3 r = reflect(rd, n);
  float fr = fresnel(n, rd, 0.05);
  col += skyCol(r) * fr * 0.6 * u_gloss;
  col += vec3(1.0) * pow(max(dot(r, L), 0.0), 60.0) * 1.6 * u_gloss * sh;
  col += vec3(1.0) * pow(max(dot(r, normalize(vec3(0.6, 0.5, 0.6))), 0.0), 25.0) * 0.25 * u_gloss;
  return col;
}

// The pool floor: tiles, caustics, shadows of the floats.
vec3 poolFloor(vec3 p) {
  vec2 g = abs(fract(p.xz * 2.2) - 0.5);
  float grout = smoothstep(0.47, 0.49, max(g.x, g.y));
  vec3 tile = mix(vec3(0.85, 0.95, 0.97), vec3(0.95), grout);
  vec2 q = p.xz * 1.6;
  float c1 = 1.0 - abs(loopNoise(q, 1.5 * u_speed));
  float c2 = 1.0 - abs(loopNoise(q * 1.7 + 4.0, 2.0 * u_speed));
  float caust = pow(c1, 8.0) + pow(c2, 10.0) * 0.8;
  vec3 L = normalize(SUN);
  float sh = shadowLite(p, L, 0.05, 6.0, 6.0, 24);
  return tile * (0.55 + 0.45 * sh) * (0.8 + caust * 1.6 * u_caustics * sh);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.4, 6.3, 5.0);
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.0, 0.25), 1.6);
  vec3 wc = toLinear(u_water);
  float tw = -ro.y / rd.y;
  float t = march(ro, rd, tw + 0.01);
  vec3 col;
  if (t > 0.0 && t < tw) {
    col = vinyl(ro + rd * t, rd);
  } else {
    vec3 P = ro + rd * tw;
    vec3 n = waterNormal(P.xz);
    float F = fresnel(n, rd, 0.02);
    // reflection: the sky and the floats
    vec3 rr = reflect(rd, n);
    rr.y = abs(rr.y);
    vec3 refl = skyCol(rr);
    float tr = marchLite(P + vec3(0.0, 0.01, 0.0), rr, 0.0, 4.0, 40);
    if (tr > 0.0) refl = vinyl(P + rr * tr, rr);
    // refraction: through the water to the floor (or a submerged part of a float)
    vec3 rf = refract(rd, n, 1.0 / 1.33);
    float tf = (POOL_FLOOR - P.y) / rf.y;
    vec3 under;
    float tu = marchLite(P - vec3(0.0, 0.01, 0.0), rf, 0.0, tf, 32);
    float depth;
    if (tu > 0.0) { under = vinyl(P + rf * tu, rf); depth = tu; }
    else { under = poolFloor(P + rf * tf); depth = tf; }
    vec3 absorb = exp(-(1.0 - wc) * depth * 1.6);
    under *= absorb * mix(vec3(1.0), wc * 1.4, 0.35);
    // contact ripples where the water touches the floats
    float near = map(P);
    under += vec3(0.25) * smoothstep(0.08, 0.0, near) * smoothstep(0.0, 0.02, near);
    col = mix(under, refl, F);
  }
  return finish(col, fragCoord);
}
`,
  }),
];
