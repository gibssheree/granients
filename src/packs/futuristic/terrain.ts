import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * A raymarched mountain range: a ridged noise height field with valleys, rock and snow, lit by a low
 * sun with shadows cast across the peaks, aerial haze that turns distant ridges blue and a sky with
 * a glowing sun. The camera glides around a loop over the range.
 */
export const generators = [
  defineShader({
    id: 'futuristic.terrain',
    name: 'Mountain range',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#25301f', '#5b4d3f', '#9b8c7d', '#f3f5f8'], moods: ['warm', 'mono'] },
    params: {
      sky: { type: 'color', label: 'Sky', group: 'color', default: '#6a98d8' },
      relief: { type: 'float', label: 'Mountain height', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.8, 1.3] },
      snow: { type: 'float', label: 'Snow line', group: 'texture', hint: 'Lower puts snow further down the slopes.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      sunHeight: { type: 'angle', label: 'Sun height', group: 'light', default: 14, rand: [8, 30] },
      sunAngle: { type: 'angle', label: 'Sun direction', group: 'light', default: 75, rand: [40, 140] },
      haze: { type: 'float', label: 'Haze', group: 'light', default: 0.3, min: 0, max: 1, rand: [0.15, 0.6] },
      water: { type: 'bool', label: 'Lakes', group: 'shape', default: true, rand: 0.6 },
      speed: { type: 'float', label: 'Flight', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
const mat2 M2 = mat2(1.6, 1.2, -1.2, 1.6);
const float WATER = 0.18;

float terrainH(vec2 x, int octaves) {
  vec2 p = x * 0.22 + vec2(floor(u_seed) * 0.37, floor(u_seed) * 0.21);
  float h = 0.0, a = 0.55, w = 1.0;
  for (int i = 0; i < 9; i++) {
    if (i >= octaves) break;
    float n = vnoise(p);
    n = 1.0 - abs(n * 2.0 - 1.0);
    n *= n;
    h += a * n * w;
    w = clamp(n * 1.4, 0.25, 1.0);
    p = M2 * p;
    a *= 0.48;
  }
  // broad valleys between ranges
  float valley = vnoise(x * 0.05 + 3.0);
  return (h * 2.2 - 0.25) * u_relief * smoothstep(0.1, 0.65, valley + 0.15);
}
float map(vec3 p) { return p.y - terrainH(p.xz, 5); }
${RAYMARCH}

vec3 sunDir() { return normalize(vec3(cos(u_sunHeight) * sin(u_sunAngle), sin(u_sunHeight), cos(u_sunHeight) * cos(u_sunAngle))); }

vec3 skyCol(vec3 rd, vec3 s) {
  vec3 sky = toLinear(u_sky);
  float sd = max(dot(rd, s), 0.0);
  vec3 horizon = mix(vec3(0.9, 0.85, 0.8), vec3(1.0, 0.75, 0.5), smoothstep(0.4, 0.0, s.y) * 0.8);
  vec3 col = mix(horizon, sky, smoothstep(-0.02, 0.2, rd.y));
  col = mix(col, sky * 0.6, smoothstep(0.2, 1.0, rd.y));
  col += vec3(1.0, 0.75, 0.45) * pow(sd, 8.0) * 0.35;
  col += vec3(1.0, 0.9, 0.7) * smoothstep(0.9993, 0.9997, sd) * 6.0;
  // a thin veil of cloud
  if (rd.y > 0.0) {
    vec2 cp = rd.xz / (rd.y + 0.12) * 1.4;
    float c = smoothstep(0.45, 0.8, fbm(vec3(cp, 1.0), 4) * 0.5 + 0.5);
    col = mix(col, mix(vec3(0.95), horizon, 0.3) * (0.8 + 0.4 * pow(sd, 4.0)), c * 0.6 * smoothstep(0.0, 0.2, rd.y));
  }
  return col;
}

float terrainShadow(vec3 p, vec3 s) {
  float res = 1.0, t = 0.05;
  for (int i = 0; i < 40; i++) {
    vec3 q = p + s * t;
    float h = q.y - terrainH(q.xz, 4);
    res = min(res, 16.0 * h / t);
    t += clamp(h, 0.06, 0.6);
    if (res < 0.001 || t > 18.0) break;
  }
  return clamp(res, 0.0, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = 0.45 * sin(loopAngle(0.05 * u_speed)) + 0.6;
  vec2 c = vec2(sin(a), cos(a)) * 9.0;
  vec3 ro = vec3(c.x, 0.0, c.y);
  ro.y = max(terrainH(ro.xz, 4) + 1.1, 2.2 * u_relief + 0.6);
  vec2 ahead = vec2(sin(a + 0.35), cos(a + 0.35)) * 9.0 * 0.6;
  vec3 ta = vec3(ahead.x, ro.y - 0.55, ahead.y);
  vec3 rd = cameraRay(uv, ro, ta, 1.6);
  vec3 s = sunDir();
  vec3 col = skyCol(rd, s);

  float t = 0.05, hit = -1.0;
  int steps = int(clamp(150.0 * sqrt(u_quality), 90.0, 220.0));
  for (int i = 0; i < 220; i++) {
    if (i >= steps) break;
    vec3 p = ro + rd * t;
    float d = p.y - terrainH(p.xz, 5);
    if (d < 0.0015 * t) { hit = t; break; }
    t += max(0.4 * d, 0.01 + t * 0.002);
    if (t > 60.0) break;
  }
  bool water = false;
  if (u_water) {
    float tw = (WATER - ro.y) / rd.y;
    if (tw > 0.0 && (hit < 0.0 || tw < hit)) { hit = tw; water = true; }
  }
  if (hit > 0.0) {
    vec3 p = ro + rd * hit;
    vec3 sunC = vec3(1.0, 0.82, 0.6) * 3.2;
    vec3 skyAmb = toLinear(u_sky) * 0.55 + 0.05;
    vec3 c2;
    if (water) {
      vec3 n = normalize(vec3(0.02 * gnoise(vec3(p.xz * 3.0, 1.0)), 1.0, 0.02 * gnoise(vec3(p.xz * 3.0, 7.0))));
      vec3 r = reflect(rd, n);
      float F = fresnel(n, rd, 0.03);
      float sh = terrainShadow(p + vec3(0.0, 0.01, 0.0), s);
      c2 = mix(palLin(0.0) * 0.15, skyCol(r, s) * mix(0.4, 1.0, sh), 0.25 + 0.75 * F);
    } else {
      float e = 0.002 * hit + 0.001;
      float h0 = terrainH(p.xz, 8);
      vec3 n = normalize(vec3(h0 - terrainH(p.xz + vec2(e, 0.0), 8), e, h0 - terrainH(p.xz + vec2(0.0, e), 8)));
      float hn = clamp(p.y / (2.0 * u_relief), 0.0, 1.0);
      vec3 rock = mix(palLin(0.35), palLin(0.65), smoothstep(0.2, 0.9, hn) * 0.7 + 0.3 * vnoise(p.xz * 6.0));
      vec3 green = palLin(0.0) * (0.8 + 0.4 * vnoise(p.xz * 9.0));
      vec3 alb = mix(rock, green, smoothstep(0.75, 0.9, n.y) * smoothstep(0.55, 0.25, hn));
      float snowLine = mix(0.15, 0.85, u_snow);
      float snow = smoothstep(snowLine, snowLine + 0.08, hn + 0.15 * (n.y - 0.6) + 0.06 * vnoise(p.xz * 4.0)) * smoothstep(0.45, 0.7, n.y);
      alb = mix(alb, palLin(1.0) * 1.05, snow);
      float dif = max(dot(n, s), 0.0);
      float sh = dif > 0.0 ? terrainShadow(p + n * 0.01, s) : 0.0;
      float amb = 0.5 + 0.5 * n.y;
      c2 = alb * (sunC * dif * sh + skyAmb * amb * 0.6 + vec3(0.25, 0.2, 0.15) * max(dot(n, -s * vec3(1.0, 0.0, 1.0)), 0.0) * 0.15);
    }
    float fogAmt = 1.0 - exp(-hit * 0.03 * (0.3 + 1.2 * u_haze));
    vec3 fogC = skyCol(normalize(vec3(rd.x, 0.015, rd.z)), s);
    col = mix(c2, fogC, fogAmt);
  }
  return finish(col * 0.95, fragCoord);
}
`,
  }),
];
