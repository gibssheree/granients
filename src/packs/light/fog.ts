import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Volumetric fog: a colonnade of stone pillars standing in rolling night fog, with a lantern
 * swinging gently between them. The fog is a 3D volume, thickest near the ground and torn into
 * billows; the view ray is marched through it, and at every step the lantern's light is traced
 * past the pillars, so their shadows reach through the fog as dark wedges. Cool moonlight fills the
 * rest, and everything far away sinks into the mist.
 */
export const generators = [
  defineShader({
    id: 'light.fog',
    name: 'Volumetric fog',
    params: {
      density: { type: 'float', label: 'Fog', group: 'texture', default: 0.6, min: 0.1, max: 1, rand: [0.45, 0.8] },
      height: { type: 'float', label: 'Fog height', group: 'shape', hint: 'How high the fog rises above the ground.', default: 0.5, min: 0.1, max: 1, rand: [0.35, 0.7] },
      billows: { type: 'float', label: 'Billows', group: 'texture', hint: 'How torn and lumpy the fog is.', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      lamp: { type: 'color', label: 'Lantern', group: 'color', default: '#ffae5c' },
      moon: { type: 'color', label: 'Moonlight', group: 'color', default: '#6f8fc4' },
      power: { type: 'float', label: 'Lantern brightness', group: 'light', default: 1, min: 0.2, max: 2, rand: [0.8, 1.3] },
      speed: { type: 'float', label: 'Wind', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
${SDF}
float pillars(vec3 p) {
  vec3 q = p;
  q.x = abs(q.x) - 1.5;
  float k = clamp(floor((q.z + 1.0) / 2.2 + 0.5), -9.0, 0.0);
  q.z -= k * 2.2 - 1.0;
  float d = sdCylinder(q - vec3(0.0, 1.7, 0.0), 1.7, 0.2);
  d = min(d, sdBox(q - vec3(0.0, 3.45, 0.0), vec3(0.3, 0.08, 0.3)));
  d = min(d, sdBox(q - vec3(0.0, 0.06, 0.0), vec3(0.3, 0.06, 0.3)));
  return d;
}
float map(vec3 p) { return min(pillars(p), p.y); }
${RAYMARCH}

vec3 lampPos() {
  float a = loopAngle(0.1 * u_speed);
  return vec3(0.35 * sin(a), 1.45 + 0.05 * cos(2.0 * a), -5.2);
}

// Fog density: thick near the ground, thinning upward, torn by noise that drifts on the wind.
float fogAt(vec3 p, vec3 drift) {
  float h = 0.3 + 1.5 * u_height;
  float base = exp(-max(p.y, 0.0) / h);
  float n = pnoise(p * vec3(0.45, 0.7, 0.45) + drift, ivec3(4, 64, 64)) * 0.65
          + pnoise(p * vec3(1.1, 1.5, 1.1) + drift * 2.0 + 7.0, ivec3(8, 64, 64)) * 0.35;
  float lumps = clamp(0.35 + 2.0 * n, 0.0, 2.6);
  return u_density * 0.7 * base * mix(1.0, lumps, u_billows);
}

float lampShadow(vec3 p, vec3 lp) {
  vec3 d = lp - p;
  float len = length(d);
  d /= len;
  float res = 1.0, t = 0.05;
  for (int i = 0; i < 14; i++) {
    float h = pillars(p + d * t);
    res = min(res, 10.0 * h / t);
    t += clamp(h, 0.05, 0.6);
    if (res < 0.01 || t > len) break;
  }
  return clamp(res, 0.0, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.55, 1.15, 3.4);
  vec3 ta = vec3(-0.1, 1.3, -4.0);
  vec3 rd = cameraRay(uv, ro, ta, 1.35);
  vec3 lp = lampPos();
  vec3 lampCol = toLinear(u_lamp) * 9.0 * u_power;
  vec3 moonCol = toLinear(u_moon);
  vec3 moonDir = normalize(vec3(-0.3, 0.6, -0.75));
  vec3 drift = vec3(cyc(0.05 * u_speed) * fract(u_phase) * 4.0, 0.0, 0.0);
  float far = 26.0;

  // Surfaces.
  float tHit = march(ro, rd, far);
  float tEnd = tHit > 0.0 ? tHit : far;
  vec3 col = vec3(0.0);
  vec3 skyCol = moonCol * 0.12 * (0.4 + 0.6 * smoothstep(-0.1, 0.4, rd.y));
  if (tHit > 0.0) {
    vec3 p = ro + rd * tHit;
    vec3 n = calcNormal(p);
    bool ground = p.y < 0.01 && pillars(p) > 0.01;
    vec3 alb = ground ? vec3(0.06, 0.065, 0.06) * (0.8 + 0.4 * vnoise(p.xz * 3.0)) : vec3(0.26, 0.24, 0.22) * (0.85 + 0.3 * vnoise(p.xy * 6.0 + p.z));
    vec3 toL = lp - p;
    float dl = length(toL);
    float diff = max(dot(n, toL / dl), 0.0);
    float sh = lampShadow(p + n * 0.02, lp);
    col = alb * (lampCol * diff * sh / (1.0 + dl * dl) + moonCol * 0.25 * (0.4 + 0.6 * max(dot(n, moonDir), 0.0)));
  } else {
    col = skyCol;
  }

  // March the fog, with steps closer together near the eye.
  const int STEPS = 48;
  float j = hash21(fragCoord);
  float trans = 1.0;
  vec3 scatter = vec3(0.0);
  float prevT = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float f = (float(i) + j) / float(STEPS);
    float t = tEnd * f * f;
    float dt = t - prevT;
    prevT = t;
    vec3 p = ro + rd * t;
    float dens = fogAt(p, drift);
    if (dens < 1e-4) continue;
    vec3 toL = lp - p;
    float dl2 = dot(toL, toL);
    vec3 lamp = vec3(0.0);
    float reach = 1.0 / (1.0 + dl2);
    if (reach > 0.01) lamp = lampCol * reach * phaseHG(dot(rd, toL * inversesqrt(dl2)), 0.35) * 4.0 * lampShadow(p, lp);
    vec3 amb = moonCol * (0.07 + 0.35 * phaseHG(dot(rd, moonDir), 0.4));
    scatter += trans * dens * (lamp + amb) * dt;
    trans *= exp(-dens * dt);
    if (trans < 0.01) break;
  }
  col = col * trans + scatter;

  // The lantern itself, softened by the fog in front of it.
  vec3 toLamp = lp - ro;
  float along = dot(toLamp, rd);
  float miss = length(toLamp - rd * along);
  if (along > 0.0 && along < tEnd + 0.3) {
    col += lampCol * (smoothstep(0.06, 0.04, miss) * 0.8 + 0.025 * exp(-miss / 0.08)) * mix(1.0, trans, 0.5);
  }
  col = rolloff(col * 1.1);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
