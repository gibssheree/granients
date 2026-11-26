import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Atmospheric fog: ridge after ridge of hills fading into haze. Each ridge is further away than
 * the last, and the air between it and the eye both dims its own colour and adds the glow of the
 * haze (aerial perspective), more for blue than for red. Mist pools in the valley at the foot of
 * every ridge and drifts; the haze brightens toward the sun and the ridges facing it catch a rim.
 */
const atmosphericFog = defineShader({
  id: 'light.aerial',
  name: 'Aerial perspective',
  palette: { mode: 'ramp', min: 3, max: 7, default: ['#141a33', '#33406e', '#8f7fa8', '#f0b59a', '#fff0d4'], moods: ['warm', 'cool', 'soft', 'dark', 'mono'] },
  params: {
    ridges: { type: 'int', label: 'Ridges', group: 'shape', default: 6, min: 3, max: 9, rand: [5, 8] },
    haze: { type: 'float', label: 'Haze', group: 'light', hint: 'How thick the air is: thicker air hides far ridges sooner.', default: 0.6, min: 0.1, max: 1, rand: [0.45, 0.75] },
    mist: { type: 'float', label: 'Valley mist', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
    rugged: { type: 'float', label: 'Ruggedness', group: 'shape', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
    sun: { type: 'point', label: 'Sun', group: 'light', hint: 'Drag it on the canvas.', default: [0.66, 0.34], rand: { x: [0.25, 0.75], y: [0.25, 0.42] } },
    speed: { type: 'float', label: 'Mist drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${LIGHT}
// The palette from near (dark) to far (light), whichever way round it was given.
vec3 pal(float t) {
  bool flip = luma(ramp(0.0)) > luma(ramp(1.0));
  return toLinear(ramp(flip ? 1.0 - t : t));
}

float ridgeLine(float x, float k, float s) {
  float n = 0.0, amp = 0.5, f = 1.0;
  for (int o = 0; o < 5; o++) {
    float g = gnoise(vec3(x * f + k * 13.7 + s, k * 3.1, 0.5 + float(o) * 7.0));
    // Sharper crests on the rugged octaves.
    n += amp * mix(g, 0.6 - abs(g) * 1.6, u_rugged * step(1.0, float(o)));
    f *= 2.1;
    amp *= 0.5 * (0.7 + 0.5 * u_rugged);
  }
  return n;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  float x = uv.x * asp.x;
  float s = floor(u_seed);
  float L = float(u_ridges);
  float travel = 0.9 * min(u_speed, 3.0);
  vec2 sunP = u_sun * asp;
  float sunDist = length(uv * asp - sunP);

  // Haze: brighter toward the sun, where light scatters forward to the eye.
  vec3 hazeCol = pal(0.72) * (0.85 + 1.1 * exp(-sunDist * 2.6)) + pal(0.95) * 0.35 * exp(-sunDist * 7.0);
  vec3 sky = mix(pal(0.45) * 0.8, pal(0.72), smoothstep(-0.1, 0.62, uv.y));
  sky += pal(0.95) * (0.5 * exp(-sunDist * 5.0) + 0.25 * exp(-sunDist * 1.6));
  vec3 col = sky;
  // Sun disc.
  col = mix(col, pal(1.0) * 1.6, smoothstep(0.034, 0.03, sunDist));

  // Ridges from far to near: each one drawn over the ones behind it.
  for (int i = 0; i < 9; i++) {
    if (i >= u_ridges) break;
    float k = float(i);
    float f = L > 1.0 ? k / (L - 1.0) : 1.0;            // 0 far .. 1 near
    float baseY = mix(0.43, 0.84, pow(f, 1.1));
    float amp = mix(0.08, 0.2, f);
    float freq = mix(2.4, 1.0, f);
    float y = baseY - amp * ridgeLine(x * freq, k, s);
    if (uv.y < y) continue;
    float below = uv.y - y;
    // Distance through the haze: far ridges sit behind much more air.
    float dist = mix(8.0, 0.35, f);
    vec3 ext = vec3(0.65, 0.85, 1.15) * u_haze * 0.38 * dist;
    vec3 T = exp(-ext);
    vec3 body = pal(0.05 + 0.25 * (1.0 - f)) * (0.85 + 0.3 * (1.0 - smoothstep(0.0, 0.25, below)));
    // Rim of light along crests that face the sun.
    float rim = exp(-below / 0.004) * exp(-abs(x - sunP.x) * 1.8) * 0.7;
    vec3 c = body * T + hazeCol * (1.0 - T) + pal(0.95) * rim * T.b;
    // Mist pooling in the valley below this ridge, drifting.
    float wisp = loopNoise(vec2(x * 1.8 + k * 5.3 + s, below * 9.0 + k), travel) * 0.5 + 0.5;
    wisp = smoothstep(0.2, 0.8, wisp);
    float pool = smoothstep(0.015, mix(0.08, 0.2, f), below) * u_mist * (0.35 + 0.9 * wisp);
    c = mix(c, hazeCol * 1.08, clamp(pool * (0.55 + 0.35 * (1.0 - f)), 0.0, 0.92));
    float edge = smoothstep(0.0, 1.5 / u_resolution.y, below);
    col = mix(col, c, edge);
  }
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
});

/**
 * Light scattering: the sky worked out from the physics of air. Sunlight is followed through a
 * spherical atmosphere and scattered toward the eye by air molecules (Rayleigh, strongly favouring
 * blue) and by haze droplets (Mie, a bright forward glow around the sun), dimmed along both legs of
 * its path, with ozone tinting the twilight. Low sun gives the reds and the blue overhead for free.
 * Seen from the shore, the sea mirrors it; seen from orbit, the atmosphere is a thin glowing shell.
 */
const scattering = defineShader({
  id: 'light.scattering',
  name: 'Atmospheric scattering',
  params: {
    view: {
      type: 'select',
      label: 'View',
      group: 'shape',
      default: 'shore',
      options: [
        { value: 'shore', label: 'From the shore' },
        { value: 'orbit', label: 'From orbit' },
      ],
      rand: ['shore', 'shore', 'orbit'],
    },
    sunHeight: { type: 'angle', label: 'Sun height', group: 'light', hint: 'Degrees above the horizon. Below zero is twilight.', default: 2.5, rand: [0.5, 6] },
    swing: { type: 'angle', label: 'Sun movement', group: 'motion', hint: 'How far the sun rises and sets over the loop.', default: 3, rand: [1.5, 4] },
    azimuth: { type: 'angle', label: 'Sun bearing', group: 'shape', hint: 'Left or right of where you are looking.', default: 8, rand: [-18, 18] },
    air: { type: 'float', label: 'Air density', group: 'light', hint: 'More air means deeper blues and redder sunsets.', default: 1.3, min: 0.3, max: 3, rand: [0.9, 1.8] },
    haze: { type: 'float', label: 'Haze', group: 'light', hint: 'Fine droplets that make the glow around the sun.', default: 0.45, min: 0.1, max: 5, rand: [0.3, 1.2] },
    exposure: { type: 'float', label: 'Exposure', group: 'render', default: 1, min: 0.2, max: 4, rand: [0.8, 1.4] },
    speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'How quickly the sun moves and the sea ripples.', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
  },
  frag: /* glsl */ `
${LIGHT}
const float RE = 6360e3, RA = 6420e3, HR = 8000.0, HM = 1200.0;
const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const float BM = 21e-6;
const vec3 BO = vec3(0.65e-6, 1.881e-6, 0.085e-6);

vec2 sphere(vec3 ro, vec3 rd, float r) {
  // Written to keep float precision at planet scale.
  float lr = length(ro);
  float b = dot(ro, rd), c = (lr - r) * (lr + r);
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

// Densities at height h: air molecules, haze, ozone (a layer around 25 km).
vec3 dens(float h) { return vec3(exp(-h / HR), exp(-h / HM), max(0.0, 1.0 - abs(h - 25e3) / 15e3)); }
vec3 extinction(vec3 od) { return BR * od.x * u_air + BM * 1.1 * od.y * u_haze + BO * od.z * u_air; }

// Light scattered toward the eye along a ray from ro over [t0, t1]; 'trans' is what gets through.
vec3 scatter(vec3 ro, vec3 rd, float t0, float t1, vec3 sun, out vec3 trans) {
  const int N = 16, M = 8;
  float dt = (t1 - t0) / float(N);
  vec3 od = vec3(0.0);
  vec3 sumR = vec3(0.0), sumM = vec3(0.0);
  float mu = dot(rd, sun);
  for (int i = 0; i < N; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + 0.5) * dt);
    float h = length(p) - RE;
    vec3 d = dens(h) * dt;
    od += d;
    // Is the sun hidden by the planet from here?
    vec2 g = sphere(p, sun, RE);
    if (g.x > 0.0) continue;
    float tl = sphere(p, sun, RA).y;
    float dl = tl / float(M);
    vec3 odl = vec3(0.0);
    for (int j = 0; j < M; j++) {
      vec3 q = p + sun * (float(j) + 0.5) * dl;
      odl += dens(length(q) - RE) * dl;
    }
    vec3 att = exp(-extinction(od + odl));
    sumR += att * d.x;
    sumM += att * d.y;
  }
  trans = exp(-extinction(od));
  float phR = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  float phM = phaseHG(mu, 0.76);
  return 22.0 * (sumR * BR * u_air * phR + sumM * BM * u_haze * phM);
}

vec3 sky(vec3 ro, vec3 rd, vec3 sun, out vec3 trans, out float tGround) {
  vec2 a = sphere(ro, rd, RA);
  vec2 g = sphere(ro, rd, RE);
  tGround = g.x > 0.0 ? g.x : -1.0;
  float t0 = max(a.x, 0.0);
  float t1 = tGround > 0.0 ? tGround : a.y;
  if (a.y < 0.0 || t1 <= t0) { trans = vec3(1.0); return vec3(0.0); }
  return scatter(ro, rd, t0, t1, sun, trans);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  bool orbit = u_view == 1;
  float alt = orbit ? 160e3 : 30.0;
  vec3 ro = vec3(0.0, RE + alt, 0.0);
  // In orbit, look down at the limb: it sits this far below level.
  float dip = orbit ? acos(RE / (RE + alt)) : 0.0;
  float pitch = orbit ? -dip + radians(3.0) : radians(10.0);
  float fov = orbit ? 0.42 : 1.15;
  vec2 q = (uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0);
  q.y = -q.y;
  vec3 fw = vec3(0.0, sin(pitch), -cos(pitch));
  vec3 rt = vec3(1.0, 0.0, 0.0);
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw + fov * (q.x * rt + q.y * up));

  float elev = u_sunHeight + u_swing * sin(loopAngle(0.05 * u_speed)) - dip;
  vec3 sun = normalize(vec3(sin(u_azimuth) * cos(elev), sin(elev), -cos(u_azimuth) * cos(elev)));

  vec3 trans;
  float tG;
  vec3 col = sky(ro, rd, sun, trans, tG);
  float sunDisc = smoothstep(0.99996, 0.99999, dot(rd, sun));
  if (tG < 0.0) {
    col += vec3(18.0) * sunDisc * trans;
    if (orbit) {
      // Stars where the sky is black.
      vec2 sg = fragCoord / (u_unit * 6.0);
      float st = step(0.985, hash21(floor(sg))) * smoothstep(0.25, 0.0, length(fract(sg) - 0.5));
      col += vec3(st) * 0.5 * exp(-luma(col) * 40.0);
    }
  } else {
    vec3 p = ro + rd * tG;
    vec3 n = normalize(p);
    if (orbit) {
      // The planet below: lit land and sea where the sun reaches, dark beyond the terminator.
      vec2 gs = sphere(p + n * 10.0, sun, RE);
      float lit = max(dot(n, sun), 0.0) * (gs.x > 0.0 ? 0.0 : 1.0);
      vec3 ground = vec3(0.04, 0.06, 0.1) * (0.6 + 0.8 * vnoise(p.xz * 2e-5));
      col += ground * lit * 22.0 * 0.05 * exp(-extinction(dens(0.0) * 9e3 / max(dot(n, sun), 0.05))) * trans;
    } else {
      // The sea: a mirror ruffled by small waves, reflecting the sky and a glitter path under the sun.
      vec2 w = p.xz * vec2(0.035, 0.07);
      float ph = loopAngle(0.1 * u_speed);
      vec2 cph = 0.8 * vec2(cos(ph), sin(ph));
      vec2 g = vec2(gnoise(vec3(w + cph, 0.3)), gnoise(vec3(w + cph + 9.1, 1.7)))
             + 0.5 * vec2(gnoise(vec3(w * 2.7 - cph, 4.3)), gnoise(vec3(w * 2.7 - cph + 3.3, 6.1)));
      float distK = clamp(tG / 4000.0, 0.0, 1.0);
      vec3 nn = normalize(n + vec3(g.x, 0.0, g.y) * mix(0.05, 0.012, distK));
      vec3 r = reflect(rd, nn);
      r.y = abs(r.y) + 1e-3;
      r = normalize(r);
      vec3 tr2; float tg2;
      vec3 refl = sky(p + n * 2.0, r, sun, tr2, tg2);
      float fr = 0.02 + 0.98 * pow(1.0 - max(dot(-rd, nn), 0.0), 5.0);
      float glint = pow(max(dot(r, sun), 0.0), 900.0) * 60.0;
      vec3 sea = vec3(0.004, 0.012, 0.02);
      col += (refl * fr + tr2 * glint * fr * 4.0 + sea * (1.0 - fr)) * trans;
    }
  }
  col *= u_exposure * 1.1;
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
});

export const generators = [atmosphericFog, scattering];
