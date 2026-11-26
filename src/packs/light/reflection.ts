import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Reflection: mirror and glossy balls on a polished floor in a dark studio ringed with coloured
 * light panels. Rays are traced exactly and bounce up to four times, so the balls reflect each
 * other, the floor reflects them, and the reflections hold reflections of their own.
 */
export const generators = [
  defineShader({
    id: 'light.reflection',
    name: 'Reflections',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#ff3d7f', '#2fd1ff', '#ffb02e', '#7b5cff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      balls: { type: 'int', label: 'Balls', group: 'shape', default: 5, min: 2, max: 6, rand: [3, 6] },
      chrome: { type: 'float', label: 'Mirror balls', group: 'shape', hint: 'How many of the balls are polished metal rather than glossy colour.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      floorGloss: { type: 'float', label: 'Floor polish', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      checks: { type: 'bool', label: 'Chequered floor', group: 'texture', default: true, rand: 0.6 },
      panels: { type: 'float', label: 'Light panels', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
      bounces: { type: 'int', label: 'Bounces', group: 'render', hint: 'How many times a ray may reflect.', default: 4, min: 1, max: 5, rand: [3, 5] },
      speed: { type: 'float', label: 'Orbit', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
vec4 ballAt(int i) {
  float f = float(i);
  float s = floor(u_seed);
  float n = float(u_balls);
  float r = mix(0.38, 0.7, hash11(f * 5.0 + s));
  float ang = TAU * (f / n + 0.15 * hash11(f * 3.0 + s + 1.0)) + loopAngle(0.04 * u_speed);
  float rad = 1.15 + 0.5 * hash11(f * 7.0 + s + 2.0);
  if (i == 0) { r = 0.85; rad = 0.0; }
  return vec4(rad * cos(ang), r, rad * sin(ang), r);
}
bool isChrome(int i) { return i == 0 || hash11(float(i) * 11.0 + floor(u_seed) + 4.0) < u_chrome; }

// Studio: dark, with tall coloured light panels around and a soft top light. 'rough' blurs them,
// as a satin surface would, keeping the same total light.
vec3 env(vec3 d, float rough) {
  vec3 col = vec3(0.012, 0.012, 0.018) + vec3(0.05, 0.05, 0.06) * smoothstep(-0.1, 0.5, d.y) * smoothstep(1.0, 0.3, d.y);
  int n = max(u_colorCount, 1);
  float a = atan(d.z, d.x);
  for (int i = 0; i < 6; i++) {
    if (i >= n) break;
    float c = TAU * (float(i) + 0.5) / float(n) + 0.4;
    float da = abs(mod(a - c + PI, TAU) - PI);
    float w = 0.105 + rough;
    float panel = smoothstep(w + 0.015 + rough, w - 0.015 - rough, da) * smoothstep(0.02 - rough, 0.08 + rough, d.y) * smoothstep(0.75 + rough, 0.65 - rough, d.y);
    col += emissive(u_colors[i]) * panel * 2.6 * u_panels * 0.105 / w;
  }
  col += vec3(1.6) * smoothstep(0.9 - rough, 0.97, d.y) * u_panels;
  return col;
}

float hitSphere(vec3 ro, vec3 rd, vec4 b) {
  vec3 oc = ro - b.xyz;
  float bb = dot(oc, rd), c = dot(oc, oc) - b.w * b.w;
  float h = bb * bb - c;
  if (h < 0.0) return -1.0;
  return -bb - sqrt(h);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float cam = 0.6 + floor(u_seed) * 0.37;
  vec3 ro = vec3(7.4 * sin(cam), 2.7, 7.4 * cos(cam));
  vec3 ta = vec3(0.0, 0.5, 0.0);
  vec2 q = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  vec3 f = normalize(ta - ro), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), up = cross(f, r);
  vec3 rd = normalize(q.x * r - q.y * up + 2.0 * f);

  vec3 col = vec3(0.0);
  vec3 weight = vec3(1.0);
  float rough = 0.0;
  for (int bounce = 0; bounce < 6; bounce++) {
    float tBest = 1e9; int id = -1;
    for (int i = 0; i < 6; i++) {
      if (i >= u_balls) break;
      float t = hitSphere(ro, rd, ballAt(i));
      if (t > 1e-3 && t < tBest) { tBest = t; id = i; }
    }
    float tf = rd.y < -1e-4 ? -ro.y / rd.y : 1e9;
    if (id < 0 && tf > 1e8) { col += weight * env(rd, rough); break; }
    bool last = bounce >= u_bounces;
    if (id >= 0 && tBest < tf) {
      vec4 b = ballAt(id);
      vec3 p = ro + rd * tBest;
      vec3 n = (p - b.xyz) / b.w;
      vec3 rf = reflect(rd, n);
      float cosT = max(dot(n, -rd), 0.0);
      if (isChrome(id)) {
        vec3 metal = vec3(0.95, 0.93, 0.9);
        weight *= metal + (1.0 - metal) * pow(1.0 - cosT, 5.0);
      } else {
        // Glossy paint: a coloured diffuse base lit by the studio, with a clear-coat reflection.
        vec3 base = toLinear(u_colors[id % max(u_colorCount, 1)]);
        float fr = 0.04 + 0.96 * pow(1.0 - cosT, 5.0);
        vec3 diffuse = base * (0.06 + 0.5 * max(n.y, 0.0) + 0.25 * env(n, 0.3));
        col += weight * diffuse * (1.0 - fr);
        weight *= fr;
      }
      if (last) { col += weight * env(rf, rough); break; }
      ro = p + n * 1e-3;
      rd = rf;
    } else {
      vec3 p = ro + rd * tf;
      // Floor: dark polished stone, optionally chequered, with contact darkening under each ball.
      float ao = 1.0;
      for (int i = 0; i < 6; i++) {
        if (i >= u_balls) break;
        vec4 b = ballAt(i);
        float d = length(p.xz - b.xz);
        ao *= 1.0 - 0.7 * b.w * b.w / (d * d + b.w * b.w * 0.6) * smoothstep(b.w * 2.2, 0.0, d);
      }
      // Squares fade to their average in the distance, where they would only flicker.
      float chk = u_checks ? mix(mod(floor(p.x * 1.6) + floor(p.z * 1.6), 2.0), 0.5, smoothstep(5.0, 13.0, length(p - ro) + tf * 0.0)) : 0.0;
      vec3 base = mix(vec3(0.035), vec3(0.1, 0.097, 0.094), chk);
      float fade = exp(-length(p.xz) * 0.12);
      float cosT = max(-rd.y, 0.0);
      float fr = mix(0.04, 1.0, pow(1.0 - cosT, 5.0)) * u_floorGloss + 0.06 * u_floorGloss;
      col += weight * base * (0.35 + 0.3 * fade) * ao * (1.0 - fr);
      if (last || u_floorGloss <= 0.0) break;
      weight *= fr * ao * fade;
      ro = p + vec3(0.0, 1e-3, 0.0);
      rd = reflect(rd, vec3(0.0, 1.0, 0.0));
      rough = max(rough, 0.06 + 0.3 * (1.0 - u_floorGloss));
    }
    if (max(weight.r, max(weight.g, weight.b)) < 0.01) break;
  }
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
