import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * Sun pouring through tall arched windows into a dusty hall. The light is computed in the air
 * itself: each view ray is stepped through the room, and at every step a ray toward the sun checks
 * whether it passes through a window and past the sphere and plinth inside, so the shafts carry
 * the shapes of the windows and the shadows of the objects. Dust drifts through the beams.
 */
export const generators = [
  defineShader({
    id: 'futuristic.volumetric',
    name: 'Volumetric hall',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#141a2b', '#4a5672', '#d9a66b', '#ffe9c4'], moods: ['warm', 'cool', 'soft', 'vivid'] },
    params: {
      density: { type: 'float', label: 'Dust in the air', group: 'texture', default: 1, min: 0.2, max: 2.5, rand: [0.7, 1.6] },
      sunHeight: { type: 'angle', label: 'Sun height', group: 'light', default: 30, rand: [24, 40] },
      sunAngle: { type: 'angle', label: 'Sun direction', group: 'light', default: 18, rand: [5, 35] },
      brightness: { type: 'float', label: 'Sun strength', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
      windows: { type: 'int', label: 'Windows', group: 'shape', default: 3, min: 1, max: 4, rand: [2, 4] },
      bars: { type: 'bool', label: 'Window bars', group: 'shape', default: true, rand: 0.7 },
      sphere: { type: 'bool', label: 'Sphere', group: 'shape', default: true, rand: 0.7 },
      speed: { type: 'float', label: 'Drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
float map(vec3 p) { return length(p) - 1.0; }
${RAYMARCH}

const vec3 ROOM_LO = vec3(-4.0, 0.0, -6.5);
const vec3 ROOM_HI = vec3(4.0, 4.6, 4.5);
const vec3 BOX_C = vec3(-0.6, 0.4, -1.6);
const vec3 BOX_H = vec3(0.42, 0.4, 0.42);

vec4 sphereObj() {
  float a = loopAngle(0.05 * u_speed);
  return vec4(-0.6, 1.45 + 0.12 * sin(a), -1.6, 0.42);
}

vec3 sunDir() {
  float az = u_sunAngle + 0.06 * sin(loopAngle(0.05 * u_speed));
  float el = u_sunHeight;
  return normalize(vec3(-cos(el) * cos(az), sin(el), cos(el) * sin(az)));
}

float sdBox2(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// Openings in the left wall, in (z, y). Negative inside an opening.
float windowSD(vec2 q) {
  float d = 1e9;
  float n = float(u_windows);
  float span = 9.0;
  for (int i = 0; i < 4; i++) {
    if (i >= u_windows) break;
    float zc = ROOM_LO.z + 1.2 + (float(i) + 0.5) * (span / n);
    vec2 r = vec2(q.x - zc, q.y);
    float w = 0.62;
    float body = sdBox2(r - vec2(0.0, 1.85), vec2(w, 1.15));
    float arch = length(r - vec2(0.0, 3.0)) - w;
    float o = min(body, arch);
    if (u_bars) {
      float bars = min(abs(r.x) - 0.035, abs(r.y - 2.15) - 0.035);
      o = max(o, -bars);
    }
    d = min(d, o);
  }
  return d;
}

// How much sun reaches p: through a window, past the sphere and the plinth.
float sunVis(vec3 p, vec3 s) {
  float t = (ROOM_LO.x - p.x) / s.x;
  vec3 w = p + s * t;
  if (w.y > ROOM_HI.y || w.z < ROOM_LO.z || w.z > ROOM_HI.z) return 0.0;
  float pen = 0.012 + 0.01 * t;
  float v = smoothstep(pen, -pen, windowSD(w.zy));
  if (v <= 0.0) return 0.0;
  if (u_sphere) {
    vec4 sp = sphereObj();
    vec3 oc = sp.xyz - p;
    float along = dot(oc, s);
    if (along > 0.0) {
      float dd = length(oc - s * along);
      float pn = 0.01 + 0.02 * along;
      v *= smoothstep(sp.w - pn, sp.w + pn, dd);
    }
  }
  vec2 hb = iBox(p, s, BOX_C, BOX_H);
  if (hb.y > 0.0 && hb.x > 0.0) v = 0.0;
  return v;
}

vec3 surfaceAt(vec3 p, vec3 n, vec3 alb, vec3 s, vec3 sunCol, vec3 fill) {
  float sun = max(dot(n, s), 0.0) * sunVis(p + n * 0.01, s);
  vec3 lo = p - ROOM_LO, hi = ROOM_HI - p;
  vec3 dd = min(lo, hi);
  vec3 an = abs(n);
  float e = 1e3;
  float m = min(an.x > 0.5 ? e : dd.x, min(an.y > 0.5 ? e : dd.y, an.z > 0.5 ? e : dd.z));
  float ao = 0.55 + 0.45 * smoothstep(0.0, 1.4, m);
  return alb * (sunCol * sun + fill * ao * (0.55 + 0.25 * n.y));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = loopAngle(0.03 * u_speed);
  vec3 ro = vec3(3.1 + 0.25 * sin(a), 1.5, 3.9);
  vec3 ta = vec3(-1.6, 1.55, -1.9);
  vec3 rd = cameraRay(uv, ro, ta, 1.25);
  vec3 s = sunDir();
  vec3 sunCol = glowCol(palLin(0.85)) * 2.6 * u_brightness;
  vec3 fill = palLin(0.3) * 0.3 + 0.01;
  vec3 wallAlb = vec3(0.78, 0.74, 0.7);
  vec3 floorAlb = vec3(0.42, 0.36, 0.32);

  // Room interior: where does the ray leave the box?
  vec2 rb = iBox(ro, rd, (ROOM_LO + ROOM_HI) * 0.5, (ROOM_HI - ROOM_LO) * 0.5);
  float t = rb.y;
  vec3 p = ro + rd * t;
  vec3 c = (ROOM_LO + ROOM_HI) * 0.5;
  vec3 h = (ROOM_HI - ROOM_LO) * 0.5;
  vec3 rel = (p - c) / h;
  vec3 ar = abs(rel);
  vec3 n = ar.x > ar.y && ar.x > ar.z ? vec3(-sign(rel.x), 0.0, 0.0) : ar.y > ar.z ? vec3(0.0, -sign(rel.y), 0.0) : vec3(0.0, 0.0, -sign(rel.z));
  vec3 alb = n.y > 0.5 ? floorAlb : wallAlb;
  int what = 0;
  if (u_sphere) {
    vec4 sp = sphereObj();
    vec2 hs = iSphere(ro, rd, sp.xyz, sp.w);
    if (hs.x > 0.0 && hs.x < t) { t = hs.x; p = ro + rd * t; n = (p - sp.xyz) / sp.w; alb = vec3(0.85, 0.83, 0.8); what = 1; }
  }
  vec2 hb = iBox(ro, rd, BOX_C, BOX_H);
  if (hb.x > 0.0 && hb.x < t) {
    t = hb.x; p = ro + rd * t;
    vec3 r2 = (p - BOX_C) / BOX_H;
    vec3 a2 = abs(r2);
    n = a2.x > a2.y && a2.x > a2.z ? vec3(sign(r2.x), 0.0, 0.0) : a2.y > a2.z ? vec3(0.0, sign(r2.y), 0.0) : vec3(0.0, 0.0, sign(r2.z));
    alb = vec3(0.7, 0.66, 0.62);
    what = 2;
  }
  vec3 col;
  if (what == 0 && n.x > 0.5 && windowSD(p.zy) < 0.0) {
    // looking out of a window: bright sky, the sun itself if it is in view
    col = mix(sunCol * 0.9, sunCol * 1.6, smoothstep(0.0, 1.0, rd.y)) + sunCol * 6.0 * smoothstep(0.995, 0.999, dot(rd, s));
  } else {
    col = surfaceAt(p, n, alb, s, sunCol, fill);
    if (what == 1) col += sunCol * 0.5 * pow(max(dot(reflect(rd, n), s), 0.0), 24.0) * sunVis(p + n * 0.01, s) + fill * 0.4 * pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    if (what == 0 && n.y > 0.5) {
      // polished floor: a soft sheen of the bright windows
      col += sunCol * 0.04 * smoothstep(-0.2, 0.2, -rd.y) * (0.5 + 0.5 * sin(p.z * 0.6));
    }
  }

  // Light scattered by the dust along the ray.
  int steps = u_quality > 1.5 ? 72 : 44;
  float tmax = min(t, 20.0);
  float dt = tmax / float(steps);
  float jitter = hash21(fragCoord);
  float trans = 1.0;
  vec3 scat = vec3(0.0);
  float mu = dot(rd, s);
  float g = 0.55;
  float hg = (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  float phase = mix(1.0 / (4.0 * PI), hg, 0.7) * 22.0;
  float travel = 1.4 * u_speed;
  for (int i = 0; i < 72; i++) {
    if (i >= steps) break;
    float tt = (float(i) + jitter) * dt;
    vec3 q = ro + rd * tt;
    float n1 = loopNoise3(q * 0.55 + vec3(0.0, 0.0, 3.0), travel);
    float dens = 0.11 * u_density * (0.5 + 0.5 * n1) * (1.0 - 0.3 * smoothstep(0.0, 4.6, q.y));
    float v = sunVis(q, s);
    scat += trans * dens * dt * (sunCol * v * phase + fill * 0.5);
    trans *= exp(-dens * dt * 0.6);
  }
  col = col * trans + scat;
  vec2 cc = (uv - 0.5) * aspect();
  col *= 1.0 - 0.25 * dot(cc, cc);
  return finish(col, fragCoord);
}
`,
  }),
];
