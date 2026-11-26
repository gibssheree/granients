import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * Wobbling jellies on a pale table. Light enters each jelly, bends, travels through it and bends
 * again on the way out; the colour deepens with the distance it travelled inside (Beer–Lambert
 * absorption), light from behind glows through the thin parts, and the shadows on the table are
 * tinted by the jelly they passed through.
 */
export const generators = [
  defineShader({
    id: 'futuristic.jelly',
    name: 'Translucent jelly',
    palette: { mode: 'discrete', min: 2, max: 4, default: ['#ff3d6e', '#73d94a', '#ffad1f'], moods: ['vivid', 'warm', 'soft', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#eef0f4' },
      density: { type: 'float', label: 'Colour depth', group: 'color', hint: 'How quickly the colour deepens inside the jelly.', default: 1, min: 0.3, max: 2.5, rand: [0.7, 1.6] },
      ior: { type: 'float', label: 'Refraction', group: 'texture', default: 1.38, min: 1.05, max: 1.7, rand: [1.25, 1.5] },
      glow: { type: 'float', label: 'Glow through', group: 'light', hint: 'Light shining through the jelly from behind.', default: 0.8, min: 0, max: 1.5, rand: [0.5, 1.1] },
      wobble: { type: 'float', label: 'Wobble', group: 'motion', default: 1, min: 0, max: 2, rand: [0.6, 1.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
const vec3 KEY = vec3(0.55, 0.75, -0.45);

vec4 jellies(vec3 p) {
  float a = loopAngle(0.15 * u_speed);
  float w = u_wobble;
  // a jelly cube that squashes and sways
  vec3 q = p - vec3(-1.25, 0.0, -0.1);
  float sq = 1.0 + 0.07 * w * sin(a);
  q.y /= sq; q.xz *= sqrt(sq);
  q.x -= 0.1 * w * sin(a + 0.8) * q.y;
  float cube = sdRoundBox(q - vec3(0.0, 0.58, 0.0), vec3(0.52), 0.2) * 0.85;
  // a dome of two blobs
  vec3 b = p - vec3(0.45, 0.0, -0.75);
  b.x -= 0.08 * w * sin(a + 2.0) * b.y;
  float sq2 = 1.0 + 0.06 * w * sin(a + 2.5);
  b.y /= sq2;
  float blob = opSmoothUnion(sdEllipsoid(b - vec3(0.0, 0.5, 0.0), vec3(0.72, 0.55, 0.72)), length(b - vec3(0.0, 1.08, 0.0)) - 0.3, 0.25) * 0.85;
  // a little pudding
  vec3 c = p - vec3(0.55, 0.0, 0.95);
  float sq3 = 1.0 + 0.08 * w * sin(a + 4.2);
  c.y /= sq3; c.xz *= sqrt(sq3);
  c.z -= 0.06 * w * sin(a + 5.0) * c.y;
  float r = 0.5 - 0.12 * clamp(c.y / 0.6, 0.0, 1.0);
  float pud = (sdCylinder(c - vec3(0.0, 0.3, 0.0), 0.2, r - 0.1) - 0.1) * 0.85;
  return vec4(cube, blob, pud, 0.0);
}
float jellyD(vec3 p) { vec4 j = jellies(p); return min(j.x, min(j.y, j.z)); }
float map(vec3 p) { return min(jellyD(p), p.y); }
${RAYMARCH}
${MARCH_LITE}

int jellyId(vec3 p) {
  vec4 j = jellies(p);
  return j.x < j.y && j.x < j.z ? 0 : j.y < j.z ? 1 : 2;
}
vec3 sigmaFor(int id) {
  vec3 c = colLin(id);
  if (luma(c) < 0.1) c = glowCol(c) * 0.6;
  return (1.0 - clamp(c, 0.0, 1.0)) * 2.2 * u_density + 0.02;
}

// Distance travelled inside the jelly from p along d (p just inside).
float insideRun(vec3 p, vec3 d) {
  float t = 0.0;
  for (int i = 0; i < 40; i++) {
    float h = -jellyD(p + d * t);
    if (h < 0.001) break;
    t += max(h, 0.01);
    if (t > 4.0) break;
  }
  return t;
}

vec3 sky(vec3 d) {
  vec3 bg = toLinear(u_background);
  return mix(bg * 0.9, bg * 1.15, smoothstep(-0.2, 0.8, d.y)) + vec3(1.5) * smoothstep(0.96, 0.995, dot(d, normalize(KEY)));
}

vec3 floorCol(vec3 p) {
  vec3 bg = toLinear(u_background);
  vec3 L = normalize(KEY);
  vec3 light = vec3(1.0);
  float sh = shadowLite(p + vec3(0.0, 0.01, 0.0), L, 0.02, 5.0, 7.0, 32);
  if (sh < 0.999) {
    // coloured shadow: light that went through a jelly keeps its colour
    float te = marchLite(p + vec3(0.0, 0.01, 0.0), L, 0.02, 5.0, 64);
    vec3 tint = vec3(0.5);
    if (te > 0.0) {
      vec3 pe = p + L * te;
      int id = jellyId(pe);
      float run = insideRun(pe + L * 0.01, L);
      tint = exp(-sigmaFor(id) * run) * 0.9;
      tint += colLin(id) * 0.25 * exp(-run * 0.6);          // a soft caustic in the middle of the shadow
    }
    light = mix(tint, vec3(1.0), sh);
  }
  float dif = 0.25 + 0.75 * max(L.y, 0.0);
  float ao = calcAO(p, vec3(0.0, 1.0, 0.0));
  return bg * (0.4 * ao + 0.75 * dif * light);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(1.3, 2.9, 5.6);
  vec3 rd = cameraRay(uv, ro, vec3(-0.15, 0.5, 0.0), 1.8);
  vec3 col = sky(rd);
  float t = march(ro, rd, 30.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    if (p.y < jellyD(p)) {
      col = floorCol(p);
      col = mix(col, sky(rd) * 0.95, smoothstep(9.0, 20.0, t));
    } else {
      int id = jellyId(p);
      vec3 n = calcNormal(p);
      vec3 sig = sigmaFor(id);
      float F = fresnel(n, rd, 0.03);
      // in, through, out
      vec3 rin = refract(rd, n, 1.0 / u_ior);
      vec3 pin = p - n * 0.01;
      float run = insideRun(pin, rin);
      vec3 pout = pin + rin * run;
      vec3 nout = calcNormal(pout);
      vec3 rout = refract(rin, -nout, u_ior);
      if (dot(rout, rout) == 0.0) rout = reflect(rin, -nout);
      vec3 behind;
      float tb = marchLite(pout + rout * 0.02, rout, 0.0, 10.0, 48);
      if (tb > 0.0) {
        vec3 pb = pout + rout * (0.02 + tb);
        behind = pb.y < jellyD(pb) ? floorCol(pb) : colLin(jellyId(pb)) * 0.5;
      } else behind = sky(rout);
      vec3 trans = behind * exp(-sig * run);
      // light from the key glowing through
      vec3 L = normalize(KEY);
      float back = insideRun(pin, L);
      vec3 glow = exp(-sig * back * 1.2) * pow(clamp(dot(rd, L) * 0.5 + 0.6, 0.0, 1.0), 2.0) * u_glow;
      vec3 c = colLin(id);
      if (luma(c) < 0.1) c = glowCol(c) * 0.6;
      vec3 body = trans + c * glow * 0.7 + c * 0.06;
      vec3 r = reflect(rd, n);
      vec3 spec = sky(r) * F + vec3(1.0) * pow(max(dot(r, L), 0.0), 120.0) * 1.5;
      spec += vec3(0.8) * pow(max(dot(r, normalize(vec3(-0.7, 0.6, 0.5))), 0.0), 40.0) * 0.5;
      col = body * (1.0 - F) + spec;
    }
  }
  return finish(col, fragCoord);
}
`,
  }),
];
