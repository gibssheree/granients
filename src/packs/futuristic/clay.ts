import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * Playful clay toys on a pastel table, seen from above: spheres, donuts, pills, rounded cubes and
 * cones that hop and squash in turn. The clay is matte with a soft wrap of light, a little sheen
 * and fingerprint-sized bumps, sitting in soft shadows with deep occlusion where it meets the table.
 */
export const generators = [
  defineShader({
    id: 'futuristic.clay',
    name: 'Clay toys',
    palette: { mode: 'discrete', min: 3, max: 7, default: ['#ff9eb5', '#ffd27a', '#8fd3ff', '#b9a7ff', '#9ee6c0', '#ffb38a'], moods: ['soft', 'vivid', 'warm'] },
    params: {
      ground: { type: 'color', label: 'Table', group: 'color', default: '#f7dfe6' },
      count: { type: 'int', label: 'Toys', group: 'shape', default: 7, min: 3, max: 9, rand: [5, 9] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.6, max: 1.4, rand: [0.85, 1.15] },
      pastel: { type: 'float', label: 'Pastel', group: 'color', hint: 'Mix white into the clay colours.', default: 0.25, min: 0, max: 1, rand: [0.1, 0.45] },
      bumps: { type: 'float', label: 'Fingerprints', group: 'texture', hint: 'Small dents in the clay surface.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      softness: { type: 'float', label: 'Shadow softness', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      bounce: { type: 'float', label: 'Hop', group: 'motion', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
vec4 gToy[9];     // xyz position, w size
vec4 gPose[9];    // x spin, y squash, z kind

void setupToys() {
  float sd = floor(u_seed);
  float n = float(u_count);
  for (int i = 0; i < 9; i++) {
    if (i >= u_count) break;
    float f = float(i);
    float r = 0.35 + 2.05 * sqrt((f + 0.5) / n);
    float th = f * 2.39996 + hash11(sd * 3.0 + 1.0) * TAU;
    vec2 xz = vec2(cos(th), sin(th) * 0.8) * r;
    xz += (vec2(hash11(sd + f * 13.0 + 2.0), hash11(sd + f * 17.0 + 5.0)) - 0.5) * 0.35;
    float s = mix(0.42, 0.62, hash11(sd + f * 29.0 + 7.0)) * u_size;
    float kind = floor(hash11(sd * 5.0 + f * 31.0 + 9.0) * 5.0);
    // a hop every loop, staggered: up, squash on landing
    float ph = fract(cyc(0.1 * u_speed) * u_phase + f / n);
    float hop = u_bounce * 0.55 * s * max(0.0, sin(ph * TAU)) * step(0.0, sin(ph * TAU));
    float squash = 1.0 - 0.14 * u_bounce * exp(-pow((ph - 0.5) * 9.0, 2.0)) - 0.14 * u_bounce * exp(-pow(ph * 9.0, 2.0)) - 0.14 * u_bounce * exp(-pow((ph - 1.0) * 9.0, 2.0));
    float spin = f * 1.3 + 0.6 * sin(TAU * ph);
    gToy[i] = vec4(xz.x, hop, xz.y, s);
    gPose[i] = vec4(spin, squash, kind, 0.0);
  }
}

float toyShape(vec3 q, float kind, float s) {
  if (kind < 0.5) return length(q - vec3(0.0, s, 0.0)) - s;
  if (kind < 1.5) return sdRoundBox(q - vec3(0.0, s * 0.8, 0.0), vec3(s * 0.8), s * 0.32);
  if (kind < 2.5) return sdTorus(q - vec3(0.0, s * 0.42, 0.0), vec2(s * 0.78, s * 0.42));
  if (kind < 3.5) return sdCapsule(q, vec3(-s * 0.8, s * 0.55, 0.0), vec3(s * 0.8, s * 0.55, 0.0), s * 0.55);
  return opSmoothUnion(sdCone(q - vec3(0.0, s * 1.75, 0.0), vec2(0.5, 0.86), s * 1.6) - s * 0.12, length(q - vec3(0.0, s * 0.45, 0.0)) - s * 0.55, 0.2 * s);
}

float toys(vec3 p, out int id) {
  float d = 1e9;
  id = -1;
  for (int i = 0; i < 9; i++) {
    if (i >= u_count) break;
    vec4 t = gToy[i];
    vec4 ps = gPose[i];
    vec3 q = p - t.xyz;
    q = rotY(ps.x) * q;
    float sq = ps.y;
    q.y /= sq;
    q.xz *= sqrt(sq);
    float di = toyShape(q, ps.z, t.w) * sq;
    if (di < d) { d = di; id = i; }
  }
  return d;
}
float map(vec3 p) {
  int id;
  return min(toys(p, id), p.y);
}
${RAYMARCH}
${MARCH_LITE}

vec3 clayCol(int i) {
  vec3 c = colLin(i);
  if (luma(c) < 0.15) c = glowCol(c) * 0.5;
  return mix(c, vec3(0.9), u_pastel * 0.6);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  setupToys();
  vec3 ro = vec3(0.0, 6.6, 5.4);
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.2, 0.15), 1.75);
  vec3 L = normalize(vec3(-0.55, 0.9, 0.35));
  vec3 ground = toLinear(u_ground);
  vec3 col = ground;
  float t = march(ro, rd, 20.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    int id;
    float dt = toys(p, id);
    bool isGround = p.y < dt;
    vec3 n = calcNormal(p);
    vec3 alb = isGround ? ground : clayCol(id);
    if (!isGround && u_bumps > 0.0) {
      vec3 q = p * 14.0;
      vec3 b = vec3(gnoise(q), gnoise(q + 17.0), gnoise(q + 31.0));
      n = normalize(n + b * 0.08 * u_bumps);
    }
    float k = mix(16.0, 4.0, u_softness);
    float sh = softShadow(p + n * 0.01, L, 0.02, 6.0, k);
    float ao = calcAO(p, n);
    float wrap = clamp((dot(n, L) + 0.35) / 1.35, 0.0, 1.0);
    vec3 sky = mix(ground, vec3(0.85, 0.9, 1.0), 0.5);
    vec3 lit = alb * (vec3(1.05, 1.0, 0.95) * wrap * mix(0.35, 1.0, sh) * 0.95 + sky * 0.35 * ao);
    if (!isGround) {
      vec3 h = normalize(L - rd);
      lit += vec3(0.12) * pow(max(dot(n, h), 0.0), 14.0) * sh;
      lit += alb * 0.2 * pow(1.0 - max(dot(n, -rd), 0.0), 2.5) * ao;      // soft rim
      lit *= 0.75 + 0.25 * ao;
    } else {
      lit *= 0.6 + 0.4 * ao;
    }
    col = lit;
  }
  vec2 c = (uv - 0.5) * aspect();
  col *= 1.0 - 0.18 * dot(c, c);
  return finish(col, fragCoord);
}
`,
  }),
];
