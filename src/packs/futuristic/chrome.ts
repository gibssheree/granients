import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * A blob of liquid chrome floating above a black mirror floor. The body wobbles, and droplets
 * orbit it, stretch out on necks and fall back in. The surface is a perfect mirror: it reflects
 * a studio of strip lights (tinted by the palette), the floor and, with one extra bounce, itself.
 */
export const generators = [
  defineShader({
    id: 'futuristic.liquid-chrome',
    name: 'Liquid chrome object',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#0b1020', '#3d5afe', '#ff4fa3', '#ffd2a6'], moods: ['vivid', 'cool', 'warm', 'mono'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#040509' },
      morph: { type: 'float', label: 'Wobble', group: 'shape', hint: 'How far the blob is pulled out of round.', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      drops: { type: 'int', label: 'Droplets', group: 'shape', default: 3, min: 0, max: 4, rand: [2, 4] },
      reach: { type: 'float', label: 'Droplet reach', group: 'shape', hint: 'How far the droplets swing away before they merge back.', default: 1, min: 0.6, max: 1.4, rand: [0.85, 1.2] },
      lights: { type: 'float', label: 'Studio lights', group: 'light', hint: 'Brightness of the strip lights reflected in the chrome.', default: 1, min: 0.3, max: 1.8, rand: [0.8, 1.3] },
      tint: { type: 'float', label: 'Colour in reflections', group: 'color', default: 0.7, min: 0, max: 1, rand: [0.4, 1] },
      floor: { type: 'bool', label: 'Mirror floor', group: 'shape', default: true, rand: 0.75 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      orbit: { type: 'float', label: 'Camera orbit', group: 'motion', default: 0.5, min: 0, max: 2, rand: [0, 1] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
const float FLOOR_Y = -1.75;

float blob(vec3 p) {
  float a1 = loopAngle(0.05 * u_speed);
  float a2 = loopAngle(0.1 * u_speed);
  float sd = seedHash(1.0) * TAU;
  vec3 q = rotY(a1 + sd) * p;
  float m = u_morph;
  float d = length(q) - 1.0;
  d += m * 0.17 * sin(2.1 * q.x + a1 + sd) * sin(1.9 * q.y - a2 + sd * 1.3) * sin(2.3 * q.z + a1 * 2.0);
  d += m * 0.06 * sin(3.7 * q.y + 2.6 * q.x - a2 * 2.0 + sd);
  for (int i = 0; i < 4; i++) {
    if (i >= u_drops) break;
    float f = float(i);
    float dir = mod(f, 2.0) < 0.5 ? 1.0 : -1.0;
    float ang = dir * a1 + f * 2.1 + sd;
    float rr = (1.15 + 0.5 * (0.5 + 0.5 * sin(a2 + f * 1.9 + sd))) * u_reach;
    vec3 c = rotX(0.45 + f * 0.8) * rotZ(f * 0.6) * vec3(cos(ang) * rr, 0.0, sin(ang) * rr);
    float r = 0.3 - 0.04 * f;
    d = opSmoothUnion(d, length(p - c) - r, 0.5);
  }
  return d * 0.8;
}
float map(vec3 p) { return blob(p); }
${RAYMARCH}
${MARCH_LITE}

// The studio the chrome reflects: a bright sky dome broken by dark flags, coloured strip lights,
// a hard horizon line and a grey floor. That light/dark contrast is what reads as chrome. Linear.
vec3 chromeEnv(vec3 d) {
  float y = d.y;
  float az = atan(d.x, d.z);
  vec3 cA = mix(vec3(1.0), glowCol(palLin(0.45)), u_tint);
  vec3 cB = mix(vec3(1.0), glowCol(palLin(0.75)), u_tint);
  vec3 cC = mix(vec3(1.0), glowCol(palLin(1.0)), u_tint);
  vec3 skyTint = mix(vec3(1.0), glowCol(palLin(0.3 + 0.5 * (0.5 + 0.5 * sin(az + 0.6)))), 0.45 * u_tint);
  vec3 sky = mix(vec3(0.16), vec3(1.0), smoothstep(0.0, 0.85, y)) * skyTint * u_lights;
  // dark flags standing around the set
  float flags = smoothstep(0.2, 0.14, abs(sin(az * 1.5 + 0.4))) * smoothstep(0.92, 0.6, y);
  sky *= 1.0 - 0.93 * flags;
  vec3 ground = mix(vec3(0.13), vec3(0.035), smoothstep(-0.02, -0.45, y));
  ground += vec3(0.08) * smoothstep(-0.55, -0.85, y);
  vec3 col = mix(ground, sky, smoothstep(-0.01, 0.01, y));
  col += vec3(2.0) * exp(-abs(y - 0.02) * 70.0) * u_lights;                          // horizon line
  float band = smoothstep(0.02, 0.1, y) * smoothstep(0.8, 0.55, y);
  col += cB * 2.6 * smoothstep(0.1, 0.05, abs(az - 1.75)) * band * u_lights;           // strip right
  col += cC * 2.2 * smoothstep(0.13, 0.07, abs(az + 2.0)) * band * u_lights;          // strip left
  col += cA * 1.6 * smoothstep(0.16, 0.08, abs(az + 0.7)) * smoothstep(0.15, 0.25, y) * smoothstep(0.55, 0.45, y) * u_lights;
  return col;
}

vec3 floorCol(vec3 p, float pool) {
  vec3 bg = toLinear(u_background);
  float r = length(p.xz);
  vec3 c = bg * 1.5 + vec3(pool) * exp(-r * r * 0.06) * u_lights + glowCol(palLin(0.45)) * 0.03 * exp(-r * 0.3) * u_tint;
  c *= 0.45 + 0.55 * smoothstep(0.0, 1.4, blob(p));    // contact shadow
  return c;
}

// Mirror shading for a point on the chrome, with one extra bounce off the chrome itself.
vec3 chromeAt(vec3 p, vec3 rd, bool bounce) {
  vec3 n = calcNormal(p);
  vec3 r = reflect(rd, n);
  vec3 refl;
  float t2 = bounce ? marchLite(p + n * 0.02, r, 0.0, 6.0, 40) : -1.0;
  if (t2 > 0.0) {
    vec3 p2 = p + n * 0.02 + r * t2;
    vec3 n2 = calcNormal(p2);
    refl = chromeEnv(reflect(r, n2)) * 0.8;
  } else if (u_floor && r.y < 0.0) {
    float tf = (FLOOR_Y - p.y) / r.y;
    // the floor is glossy too: it carries a dim copy of the studio
    refl = floorCol(p + r * tf, 0.12) + chromeEnv(vec3(r.x, -r.y, r.z)) * 0.18;
  } else {
    refl = chromeEnv(r);
  }
  float c = clamp(1.0 + dot(n, rd), 0.0, 1.0);
  vec3 f0 = vec3(0.93, 0.92, 0.9);
  vec3 fr = f0 + (1.0 - f0) * pow(c, 5.0);
  float ao = calcAO(p, n);
  return refl * fr * mix(1.0, ao, 0.7);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float ca = loopAngle(0.02 * u_orbit) + 0.4;
  vec3 ro = vec3(6.6 * sin(ca), 0.4, 6.6 * cos(ca));
  vec3 ta = vec3(0.0, -0.1, 0.0);
  vec3 rd = cameraRay(uv, ro, ta, 1.75);
  vec3 bg = toLinear(u_background);
  vec2 cuv = (uv - 0.5) * aspect();
  vec3 col = bg + glowCol(palLin(0.45)) * 0.035 * u_tint * exp(-dot(cuv - vec2(0.0, 0.08), cuv - vec2(0.0, 0.08)) * 3.0);

  vec2 bs = iSphere(ro, rd, vec3(0.0), 2.5);
  float t = -1.0;
  if (bs.y > 0.0) {
    float t0 = max(bs.x, 0.0);
    t = marchLite(ro, rd, t0, bs.y + 0.1, marchSteps());
  }
  if (t > 0.0) {
    col = chromeAt(ro + rd * t, rd, true);
  } else if (u_floor && rd.y < 0.0) {
    float tf = (FLOOR_Y - ro.y) / rd.y;
    vec3 pf = ro + rd * tf;
    vec3 fc = floorCol(pf, 0.06);
    // The floor is a dark mirror: it reflects the chrome, fading with distance.
    vec3 rr = vec3(rd.x, -rd.y, rd.z);
    vec2 bs2 = iSphere(pf, rr, vec3(0.0), 2.5);
    vec3 refl = vec3(0.0);
    if (bs2.y > 0.0) {
      float tr = marchLite(pf, rr, max(bs2.x, 0.0), bs2.y + 0.1, 64);
      if (tr > 0.0) refl = chromeAt(pf + rr * tr, rr, false);
    }
    float fres = 0.45 + 0.5 * pow(1.0 - abs(rd.y), 4.0);
    fc += refl * fres * 0.7;
    col = mix(fc, col, smoothstep(9.0, 16.0, tf));
  }
  return finish(col, fragCoord);
}
`,
  }),
];
