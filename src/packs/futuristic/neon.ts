import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * Neon tubes bent into a ring, a triangle, a zigzag and a cross, hanging in a dark concrete room
 * over a wet floor. The tubes are raymarched; their glow is measured from how close each view ray
 * passes to each tube, they light the wall and floor around them, and the puddles mirror them.
 */
export const generators = [
  defineShader({
    id: 'futuristic.neon',
    name: 'Neon tubes',
    palette: { mode: 'discrete', min: 2, max: 4, default: ['#ff2e88', '#22e1ff', '#ffd23f', '#9d4dff'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.7, 1.4] },
      wet: { type: 'float', label: 'Wet floor', group: 'texture', hint: 'How much of the floor is covered in mirror-like puddles.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.85] },
      haze: { type: 'float', label: 'Haze', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      flicker: { type: 'float', label: 'Flicker', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0, 0.7] },
      thickness: { type: 'float', label: 'Tube thickness', group: 'shape', default: 1, min: 0.6, max: 1.8, rand: [0.8, 1.3] },
      wall: { type: 'color', label: 'Wall', group: 'color', default: '#2a2a35' },
      speed: { type: 'float', label: 'Sway', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
const float FLOOR_Y = -1.25;
const float WALL_Z = -1.75;

vec4 tubeD(vec3 p) {
  float a = loopAngle(0.05 * u_speed);
  float r = 0.04 * u_thickness;
  // ring, turning slowly
  vec3 q = p - vec3(-1.5, 0.3, -0.7);
  q = rotY(0.75 * sin(a) + 0.5) * q;
  float ring = sdTorus(rotX(PI * 0.5) * q, vec2(0.72, r));
  // triangle
  vec3 t = p - vec3(1.45, 0.25 + 0.06 * sin(a + 1.0), -0.2);
  t = rotZ(0.12 * sin(a)) * rotY(-0.6 + 0.6 * cos(a)) * t;
  vec3 v0 = vec3(0.0, 0.72, 0.0), v1 = vec3(-0.62, -0.36, 0.0), v2 = vec3(0.62, -0.36, 0.0);
  float tri = min(sdCapsule(t, v0, v1, r), min(sdCapsule(t, v1, v2, r), sdCapsule(t, v2, v0, r)));
  // zigzag along the bottom
  vec3 z = rotY(0.35) * (p - vec3(-0.1, -0.85, 0.6));
  float zig = 1e9;
  for (int i = 0; i < 5; i++) {
    float x0 = -1.0 + 0.4 * float(i);
    float y0 = mod(float(i), 2.0) < 0.5 ? -0.14 : 0.14;
    float y1 = -y0;
    zig = min(zig, sdCapsule(z, vec3(x0, y0, 0.0), vec3(x0 + 0.4, y1, 0.0), r));
  }
  // small cross, high on the wall
  vec3 c = p - vec3(0.05, 0.95, -1.45);
  c = rotZ(PI * 0.25) * c;
  float crs = min(sdCapsule(c, vec3(-0.22, 0.0, 0.0), vec3(0.22, 0.0, 0.0), r), sdCapsule(c, vec3(0.0, -0.22, 0.0), vec3(0.0, 0.22, 0.0), r));
  return vec4(ring, tri, zig, crs);
}
float roomD(vec3 p) { return min(p.y - FLOOR_Y, p.z - WALL_Z); }
float map(vec3 p) {
  vec4 d = tubeD(p);
  return min(min(min(d.x, d.y), min(d.z, d.w)), roomD(p));
}
${RAYMARCH}

vec3 tubeCol(int i) {
  float on = 1.0;
  if (u_flicker > 0.0) {
    float k = floor(fract(u_phase) * 48.0);
    float h = hash11(k * 7.0 + float(i) * 131.0 + floor(u_seed));
    on = 1.0 - u_flicker * 0.85 * step(0.92, h);
  }
  return glowCol(colLin(i)) * on;
}

// March with a running record of how close the ray came to each tube.
float marchGlow(vec3 ro, vec3 rd, float far, int maxSteps, out vec4 closest) {
  float t = 0.0;
  closest = vec4(1e3);
  for (int i = 0; i < 160; i++) {
    if (i >= maxSteps) break;
    vec3 p = ro + rd * t;
    vec4 td = tubeD(p);
    closest = min(closest, td);
    float d = min(min(min(td.x, td.y), min(td.z, td.w)), roomD(p));
    if (d < 0.0008 * (1.0 + t)) return t;
    t += d * 0.85;
    if (t > far) break;
  }
  return -1.0;
}

vec3 glowFrom(vec4 closest) {
  vec3 g = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float d = closest[i];
    float halo = 0.0025 / (d * d + 0.0025) * 0.55 + exp(-d * 4.0) * 0.12;
    g += tubeCol(i) * halo;
  }
  return g * u_glow;
}

// Light from the tubes falling on a surface point.
vec3 neonLight(vec3 p, vec3 n) {
  vec4 d = tubeD(p);
  vec3 l = vec3(0.0);
  for (int i = 0; i < 4; i++) l += tubeCol(i) * 0.22 / (1.0 + 5.0 * d[i] * d[i]);
  return l * u_glow;
}

vec3 shadeHit(vec3 p, vec3 rd, out bool isTube) {
  vec4 td = tubeD(p);
  float tm = min(min(td.x, td.y), min(td.z, td.w));
  isTube = tm < roomD(p) + 0.001;
  if (isTube) {
    int id = td.x == tm ? 0 : td.y == tm ? 1 : td.z == tm ? 2 : 3;
    vec3 n = calcNormal(p);
    float facing = max(dot(n, -rd), 0.0);
    return mix(tubeCol(id) * 2.2, vec3(2.8), pow(facing, 3.0) * 0.6);
  }
  vec3 n = p.y - FLOOR_Y < p.z - WALL_Z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 alb = toLinear(u_wall);
  if (n.y > 0.5) alb = alb * 0.7 + 0.015;
  float grain = 0.85 + 0.15 * vnoise(p.xy * 9.0 + p.z * 5.0);
  return alb * grain * (neonLight(p, n) * 3.0 + 0.015);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = loopAngle(0.03 * u_speed);
  vec3 ro = vec3(0.6 * sin(a) + 0.3, 0.15, 6.2);
  vec3 rd = cameraRay(uv, ro, vec3(0.0, -0.75, -0.5), 1.3);
  vec4 cl;
  float t = marchGlow(ro, rd, 30.0, marchSteps(), cl);
  vec3 col = vec3(0.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    bool tube;
    col = shadeHit(p, rd, tube);
    if (!tube && p.y - FLOOR_Y < 0.02) {
      // wet floor: mirror in the puddles, a dull sheen elsewhere
      float puddle = smoothstep(0.55 - u_wet * 0.5, 0.75 - u_wet * 0.5, vnoise(p.xz * 1.3 + 7.0) * 0.6 + vnoise(p.xz * 3.1) * 0.4);
      vec3 rr = reflect(rd, vec3(0.0, 1.0, 0.0));
      vec4 cr;
      float t2 = marchGlow(p + vec3(0.0, 0.002, 0.0), rr, 20.0, 64, cr);
      vec3 refl = glowFrom(cr);
      if (t2 > 0.0) {
        bool tube2;
        refl += shadeHit(p + rr * t2, rr, tube2);
      }
      float fres = 0.08 + 0.92 * pow(1.0 - max(rr.y, 0.0), 5.0);
      col += refl * mix(0.12, 0.85, puddle) * mix(0.5, 1.0, fres);
    }
    float fog = 1.0 - exp(-t * 0.08 * u_haze);
    col = mix(col, neonLight(ro + rd * min(t, 3.0) * 0.5, vec3(0.0)) * 0.6, fog * 0.6);
  }
  col += glowFrom(cl);
  return finish(col, fragCoord);
}
`,
  }),
];
