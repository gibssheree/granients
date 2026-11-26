import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * A row of turning spheres, each carved from a different procedural material computed in 3D:
 * veined marble, ringed wood, hammered copper, obsidian with glowing cracks and banded malachite.
 * Because the patterns are solid (defined throughout the volume), they flow correctly as the
 * spheres turn. They sit on a dark gloss floor that mirrors them.
 */
export const generators = [
  defineShader({
    id: 'futuristic.materials',
    name: 'Procedural materials',
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#15161b' },
      scale: { type: 'float', label: 'Pattern scale', group: 'texture', default: 1, min: 0.5, max: 2, rand: [0.75, 1.4] },
      veins: { type: 'float', label: 'Vein contrast', group: 'texture', hint: 'Marble veins and wood grain strength.', default: 0.7, min: 0.2, max: 1, rand: [0.5, 0.9] },
      glow: { type: 'float', label: 'Lava glow', group: 'light', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
      lightAngle: { type: 'angle', label: 'Light direction', group: 'light', default: 35, rand: [10, 60] },
      floorShine: { type: 'float', label: 'Floor shine', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      speed: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
float map(vec3 p) { return length(p) - 1.0; }
${RAYMARCH}

const float R = 0.62;
vec3 ballC(int i) { return vec3((float(i) - 2.0) * 1.5, R, 0.0); }

vec3 vor(vec3 p) {
  // x: nearest distance, y: second nearest, z: cell id
  vec3 ip = floor(p), fp = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = vec3(hash31(ip + g), hash31(ip + g + 17.0), hash31(ip + g + 41.0));
    vec3 r = g + o - fp;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = hash31(ip + g + 7.0); } else if (d < d2) d2 = d;
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}

// Material at object-space point q with normal n. Returns albedo; sets roughness, metal, emission.
vec3 material(int i, vec3 q, inout vec3 n, out float rough, out float metal, out vec3 emit) {
  q *= u_scale;
  emit = vec3(0.0);
  metal = 0.0;
  if (i == 0) {          // marble
    float f = fbm(q * 1.6, 5);
    float v = sin(q.x * 2.2 + q.y * 1.3 + f * 6.0);
    float vein = pow(1.0 - abs(v), 10.0);
    float fine = pow(1.0 - abs(sin(q.z * 5.0 + fbm(q * 3.0 + 4.0, 4) * 5.0)), 18.0);
    vec3 base = mix(vec3(0.86, 0.85, 0.82), vec3(0.95, 0.94, 0.92), fbm(q * 3.0, 3) * 0.5 + 0.5);
    rough = 0.15;
    return mix(base, vec3(0.32, 0.3, 0.3), (vein * 0.85 + fine * 0.35) * u_veins) + vec3(0.18, 0.12, 0.0) * vein * 0.3;
  }
  if (i == 1) {          // wood
    vec3 w = rotX(0.5) * rotZ(0.2) * q;
    float rings = length(w.xz) * 7.0 + fbm(w * vec3(0.6, 2.5, 0.6), 4) * 1.6;
    float ring = fract(rings);
    float grain = fbm(w * vec3(18.0, 1.5, 18.0), 3) * 0.5 + 0.5;
    vec3 light = vec3(0.62, 0.38, 0.2), dark = vec3(0.3, 0.15, 0.07);
    rough = 0.45;
    return mix(light, dark, (smoothstep(0.0, 0.6, ring) * smoothstep(1.0, 0.7, ring)) * u_veins + grain * 0.12);
  }
  if (i == 2) {          // hammered copper
    vec3 v = vor(q * 3.5);
    float dent = v.x * v.x;
    // dents tilt the normal toward the cell centre
    vec3 e = vec3(0.02, 0.0, 0.0);
    float dx = vor((q + e.xyy) * 3.5).x - v.x, dy = vor((q + e.yxy) * 3.5).x - v.x, dz = vor((q + e.yyx) * 3.5).x - v.x;
    n = normalize(n + vec3(dx, dy, dz) * 12.0 * 0.35);
    rough = 0.22;
    metal = 1.0;
    return mix(vec3(0.95, 0.55, 0.35), vec3(0.8, 0.42, 0.26), dent + v.z * 0.15);
  }
  if (i == 3) {          // obsidian with lava cracks
    vec3 v = vor(q * 2.2);
    float crack = 1.0 - smoothstep(0.0, 0.07, v.y - v.x);
    float flow = fbm(q * 2.0, 3) * 0.5 + 0.5;
    emit = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.75, 0.2), flow) * crack * 3.0 * u_glow * (0.8 + 0.2 * sin(loopAngle(0.1 * u_speed) + flow * 6.0));
    rough = 0.08;
    return vec3(0.025, 0.022, 0.03) * (1.0 - crack);
  }
  // malachite
  float m = length(q.xy + vec2(0.6, 0.2)) * 6.0 + fbm(q * 1.5, 4) * 3.0;
  float b = 0.5 + 0.5 * sin(m * TAU * 0.5);
  b = pow(b, 1.5);
  rough = 0.12;
  return mix(vec3(0.02, 0.2, 0.12), vec3(0.15, 0.62, 0.38), b * u_veins + (1.0 - u_veins) * 0.5);
}

vec3 envCol(vec3 d) {
  vec3 bg = toLinear(u_background);
  vec3 c = studioEnv(d) * 0.9 + bg * 0.5;
  c += vec3(0.45) * smoothstep(0.1, 0.7, d.y) + vec3(1.2) * smoothstep(0.06, 0.02, abs(d.y - 0.12)) * smoothstep(-0.2, 0.4, d.z);
  return c;
}

vec3 shadeBall(int i, vec3 p, vec3 rd, vec3 L) {
  vec3 c = ballC(i);
  vec3 n = (p - c) / R;
  mat3 spin = rotY(loopAngle(0.03 * u_speed) * (mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0) + float(i) * 1.7);
  vec3 q = spin * (p - c) + float(i) * 3.7;
  vec3 nl = spin * n;
  float rough, metal;
  vec3 emit;
  vec3 alb = material(i, q, nl, rough, metal, emit);
  n = transpose(spin) * nl;
  float dif = max(dot(n, L), 0.0);
  // analytic sphere shadows from the neighbours
  float sh = 1.0;
  for (int j = 0; j < 5; j++) {
    if (j == i) continue;
    vec3 oc = ballC(j) - p;
    float b = dot(oc, L);
    if (b > 0.0) sh = min(sh, smoothstep(R - 0.05, R + 0.25 * b * 0.3, length(oc - L * b)));
  }
  vec3 r = reflect(rd, n);
  float F = fresnel(n, rd, metal > 0.5 ? 0.6 : 0.04);
  vec3 spec = envCol(r) * mix(F, 1.0, metal) * (1.0 - rough * 0.6);
  vec3 specL = vec3(1.0) * pow(max(dot(r, L), 0.0), mix(200.0, 12.0, rough)) * sh * (1.0 - rough * 0.5);
  vec3 col = metal > 0.5 ? alb * (spec + specL * 1.5) : alb * (vec3(1.05, 1.0, 0.95) * dif * sh + 0.18 * (0.6 + 0.4 * n.y)) + spec * 0.6 + specL;
  return col + emit;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 2.1, 8.6);
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.45, 0.0), 1.6);
  vec3 L = normalize(vec3(-sin(u_lightAngle), 0.9, cos(u_lightAngle) * 0.8));
  vec3 bg = toLinear(u_background);
  vec3 col = bg * (1.1 - 0.4 * uv.y) + vec3(0.05) * exp(-pow((uv.y - 0.45) * 4.0, 2.0));
  float best = 1e9;
  int hit = -1;
  for (int i = 0; i < 5; i++) {
    vec2 h = iSphere(ro, rd, ballC(i), R);
    if (h.x > 0.0 && h.x < best) { best = h.x; hit = i; }
  }
  float tf = rd.y < 0.0 ? -ro.y / rd.y : -1.0;
  if (hit >= 0 && (tf < 0.0 || best < tf)) {
    col = shadeBall(hit, ro + rd * best, rd, L);
  } else if (tf > 0.0) {
    vec3 p = ro + rd * tf;
    // floor: soft shadows and contact occlusion from the balls, and their mirror images
    float sh = 1.0, ao = 1.0;
    for (int j = 0; j < 5; j++) {
      vec3 oc = ballC(j) - p;
      float b = dot(oc, L);
      if (b > 0.0) sh = min(sh, smoothstep(R * 0.6, R + 0.35 * b * 0.4, length(oc - L * b)));
      float dd = length(oc);
      ao *= 1.0 - 0.6 * R * R / (dd * dd) * smoothstep(3.0, 0.0, dd);
    }
    vec3 fl = bg * 1.4 * (0.45 + 0.55 * sh) * ao + vec3(0.03) * exp(-dot(p.xz, p.xz) * 0.05);
    vec3 rr = reflect(rd, vec3(0.0, 1.0, 0.0));
    float rb = 1e9;
    int rh = -1;
    for (int i = 0; i < 5; i++) {
      vec2 h = iSphere(p, rr, ballC(i), R);
      if (h.x > 0.0 && h.x < rb) { rb = h.x; rh = i; }
    }
    float F = mix(0.08, 0.5, u_floorShine) * (0.4 + 0.6 * pow(1.0 - max(-rd.y, 0.0), 3.0));
    vec3 refl = rh >= 0 ? shadeBall(rh, p + rr * rb, rr, L) * exp(-rb * 0.8) : envCol(rr) * 0.15;
    fl += refl * F;
    col = mix(fl, col, smoothstep(8.0, 20.0, tf));
  }
  return finish(col, fragCoord);
}
`,
  }),
];
