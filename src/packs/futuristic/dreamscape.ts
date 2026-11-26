import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * A surreal pastel courtyard: a wall of arches against a glowing sky, a staircase up to a terrace,
 * a sphere on a plinth, a hoop hanging in the air and a still pool that mirrors it all. Low sun
 * rakes across, drawing long arch-shaped light and soft shadows over the floor.
 */
export const generators = [
  defineShader({
    id: 'futuristic.dreamscape',
    name: 'Pastel courtyard',
    palette: { mode: 'discrete', min: 5, max: 5, default: ['#f4c7b3', '#e58f73', '#8fd0dc', '#fbeadc', '#c3b3ec'], moods: ['soft', 'warm', 'cool'] },
    params: {
      arches: { type: 'int', label: 'Arches', group: 'shape', default: 4, min: 2, max: 6, rand: [3, 5] },
      hoop: { type: 'bool', label: 'Floating hoop', group: 'shape', default: true, rand: 0.6 },
      sunHeight: { type: 'angle', label: 'Sun height', group: 'light', default: 26, rand: [18, 40] },
      sunAngle: { type: 'angle', label: 'Sun direction', group: 'light', default: 292, rand: [275, 315] },
      softness: { type: 'float', label: 'Shadow softness', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      ripples: { type: 'float', label: 'Pool ripples', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      speed: { type: 'float', label: 'Drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
const float WATER_Y = -0.14;
const vec3 POOL_C = vec3(-0.7, 0.0, 2.1);
const vec3 POOL_H = vec3(1.8, 0.5, 1.15);

float sdBox2(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// x floor, y wall, z stairs + terrace + plinth, w sphere + hoop
vec4 parts(vec3 p) {
  float floorD = max(p.y, -sdBox(p - POOL_C, POOL_H));
  // wall with a row of round-topped arches
  float n = float(u_arches);
  float span = 2.3;
  float wx = n * span * 0.5;
  float wall = sdBox(p - vec3(0.0, 1.7, -2.3), vec3(wx + 1.2, 1.7, 0.28));
  float ax = clamp(floor((p.x + wx) / span), 0.0, n - 1.0);
  float lx = p.x + wx - (ax + 0.5) * span;
  float open2 = min(sdBox2(vec2(lx, p.y - 1.05), vec2(0.62, 1.05)), length(vec2(lx, p.y - 2.1)) - 0.62);
  wall = max(wall, -max(open2, abs(p.z + 2.3) - 0.5));
  // terrace and stairs on the right
  float terrace = sdBox(p - vec3(3.55, 0.8, -1.1), vec3(1.0, 0.8, 0.95));
  float h = 0.267, d = 0.26;
  float k = clamp(floor((1.42 - p.z) / d), 0.0, 5.0);
  float st = 1e9;
  for (int j = -1; j <= 1; j++) {
    float kk = clamp(k + float(j), 0.0, 5.0);
    st = min(st, sdBox(p - vec3(3.55, (kk + 1.0) * h * 0.5, 1.42 - (kk + 0.5) * d), vec3(0.75, (kk + 1.0) * h * 0.5, d * 0.5)));
  }
  float plinth = sdCylinder(p - vec3(-3.3, 0.42, -0.7), 0.42, 0.48);
  float solids = min(min(terrace, st), plinth);
  // sphere and hoop
  float a = loopAngle(0.05 * u_speed);
  float sph = length(p - vec3(-3.3, 1.42 + 0.08 * sin(a), -0.7)) - 0.55;
  float hoop = u_hoop ? sdTorus(rotX(PI * 0.5) * rotY(0.6 * sin(a) + 0.3) * (p - vec3(0.9, 2.05 + 0.12 * sin(a + 1.0), -0.4)), vec2(0.75, 0.06)) : 1e9;
  return vec4(floorD, wall, solids, min(sph, hoop));
}
float map(vec3 p) {
  vec4 k = parts(p);
  return min(min(k.x, k.y), min(k.z, k.w));
}
${RAYMARCH}
${MARCH_LITE}

vec3 sunDir() { return normalize(vec3(cos(u_sunHeight) * sin(u_sunAngle), sin(u_sunHeight), cos(u_sunHeight) * cos(u_sunAngle))); }

vec3 skyCol(vec3 rd) {
  vec3 low = colLin(0) * 1.1 + 0.05;
  vec3 high = colLin(4);
  vec3 col = mix(low, high, smoothstep(-0.05, 0.6, rd.y));
  vec3 s = sunDir();
  float sd = max(dot(rd, normalize(vec3(s.x, 0.12, s.z))), 0.0);
  col += vec3(1.0, 0.92, 0.8) * smoothstep(0.996, 0.998, sd) * 0.8 + colLin(0) * pow(sd, 20.0) * 0.4;
  return col;
}

vec3 shade(vec3 p, vec3 rd) {
  vec3 n = calcNormal(p);
  vec4 k = parts(p);
  float m = min(min(k.x, k.y), min(k.z, k.w));
  vec3 alb = k.x == m ? colLin(3) : k.y == m ? colLin(0) : k.z == m ? colLin(1) : colLin(2);
  if (k.x == m && p.y < -0.01) alb = mix(colLin(2), vec3(1.0), 0.3);      // pool lining
  vec3 s = sunDir();
  float dif = max(dot(n, s), 0.0);
  float sh = dif > 0.0 ? shadowLite(p + n * 0.01, s, 0.02, 12.0, mix(24.0, 6.0, u_softness), 56) : 0.0;
  float ao = calcAO(p, n);
  vec3 sunC = vec3(1.25, 1.08, 0.92);
  vec3 skyA = mix(colLin(4), vec3(1.0), 0.4) * 0.55;
  vec3 bounce = colLin(0) * 0.25 * max(-n.y * 0.5 + 0.5, 0.0);
  return alb * (sunC * dif * sh + (skyA * (0.6 + 0.4 * n.y) + bounce) * ao);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = loopAngle(0.03 * u_speed);
  vec3 ro = vec3(0.3 + 0.8 * sin(a), 2.0, 9.6);
  vec3 rd = cameraRay(uv, ro, vec3(0.2, 1.25, -1.0), 1.5);
  vec3 col = skyCol(rd);
  float t = march(ro, rd, 40.0);
  float tw = (WATER_Y - ro.y) / rd.y;
  vec3 pw = ro + rd * tw;
  bool inPool = tw > 0.0 && all(lessThan(abs(pw.xz - POOL_C.xz), POOL_H.xz)) && (t < 0.0 || tw < t);
  if (inPool) {
    float ra = loopAngle(0.1 * u_speed);
    vec2 q = pw.xz;
    float e = 0.02;
    float h0 = sin(q.x * 5.0 + ra) * sin(q.y * 4.0 - ra) + 0.5 * sin(q.x * 9.0 - q.y * 7.0 + ra * 2.0);
    float hx = sin((q.x + e) * 5.0 + ra) * sin(q.y * 4.0 - ra) + 0.5 * sin((q.x + e) * 9.0 - q.y * 7.0 + ra * 2.0);
    float hz = sin(q.x * 5.0 + ra) * sin((q.y + e) * 4.0 - ra) + 0.5 * sin(q.x * 9.0 - (q.y + e) * 7.0 + ra * 2.0);
    vec3 n = normalize(vec3(-(hx - h0) / e * 0.012 * u_ripples, 1.0, -(hz - h0) / e * 0.012 * u_ripples));
    vec3 r = reflect(rd, n);
    vec3 refl = skyCol(r);
    float tr = marchLite(pw + n * 0.01, r, 0.0, 30.0, 64);
    if (tr > 0.0) refl = shade(pw + n * 0.01 + r * tr, r);
    vec3 rf = refract(rd, n, 0.75);
    float tf = marchLite(pw, rf, 0.0, 3.0, 24);
    vec3 under = tf > 0.0 ? shade(pw + rf * tf, rf) : colLin(2);
    under = mix(under, colLin(2), 0.35) * mix(vec3(1.0), colLin(2) * 1.3, 0.4);
    float F = fresnel(n, rd, 0.04);
    col = mix(under, refl, 0.25 + 0.75 * F);
  } else if (t > 0.0) {
    col = shade(ro + rd * t, rd);
    col = mix(col, skyCol(rd), smoothstep(18.0, 38.0, t));
  }
  return finish(col, fragCoord);
}
`,
  }),
];
