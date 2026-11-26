import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * A calm, minimal still life in one colour family: a large sphere, a rounded pillar, a ring on its
 * edge and a small ball on a seamless curved backdrop. One big soft light slowly drifts across, so
 * the long, blurred shadows turn like a sundial while the small ball rolls to and fro.
 */
export const generators = [
  defineShader({
    id: 'futuristic.soft',
    name: 'Soft still life',
    palette: { mode: 'ramp', min: 2, max: 5, default: ['#f3ebe2', '#dcc9b6', '#9c8270'], moods: ['soft', 'warm', 'mono', 'cool'] },
    params: {
      accent: { type: 'float', label: 'Accent sphere', group: 'color', hint: 'How much the large sphere stands out from the backdrop.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      softness: { type: 'float', label: 'Light size', group: 'light', hint: 'A larger light gives softer shadows.', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      lightAngle: { type: 'angle', label: 'Light direction', group: 'light', default: 35, rand: [15, 60] },
      sweep: { type: 'float', label: 'Light drift', group: 'motion', hint: 'How far the light swings during the loop.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      ring: { type: 'bool', label: 'Ring', group: 'shape', default: true, rand: 0.7 },
      pillar: { type: 'bool', label: 'Pillar', group: 'shape', default: true, rand: 0.7 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
float ballX() { return 1.55 + 0.45 * sin(loopAngle(0.05 * u_speed)); }

// x backdrop, y large sphere, z pillar + ring, w small ball
vec4 parts(vec3 p) {
  float cove = opSmoothUnion(p.y, p.z + 2.6, 1.6);
  float big = length(p - vec3(0.35, 0.95, -0.4)) - 0.95;
  float other = 1e9;
  if (u_pillar) other = sdRoundBox(p - vec3(-1.55, 1.05, -1.1), vec3(0.32, 1.05, 0.32), 0.3);
  if (u_ring) other = min(other, sdTorus(rotZ(PI * 0.5) * rotY(0.4) * (p - vec3(-0.75, 0.62, 0.75)), vec2(0.55, 0.07)));
  float bx = ballX();
  float small = length(p - vec3(bx, 0.32, 0.75)) - 0.32;
  return vec4(cove, big, other, small);
}
float map(vec3 p) {
  vec4 k = parts(p);
  return min(min(k.x, k.y), min(k.z, k.w));
}
${RAYMARCH}
${MARCH_LITE}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 1.55, 6.8);
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.75, 0.0), 1.85);
  float az = u_lightAngle + u_sweep * 0.6 * sin(loopAngle(0.05 * u_speed));
  vec3 L = normalize(vec3(-sin(az) * 0.8, 0.85, cos(az) * 0.55 + 0.2));
  vec3 bgLight = palLin(0.0);
  vec3 tone = palLin(1.0);
  vec3 col = bgLight;
  float t = march(ro, rd, 30.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec4 k = parts(p);
    float m = min(min(k.x, k.y), min(k.z, k.w));
    vec3 alb = palLin(0.08);
    if (k.y == m) alb = mix(palLin(0.08), palLin(0.55), u_accent);
    else if (k.w == m) alb = palLin(0.3);
    else if (k.z == m) alb = palLin(0.15);
    float sh = shadowLite(p + n * 0.01, L, 0.03, 8.0, mix(14.0, 3.0, u_softness), 48);
    float ao = calcAO(p, n);
    float dif = clamp(dot(n, L) * 0.85 + 0.15, 0.0, 1.0);
    vec3 shadowTint = mix(tone, vec3(1.0), 0.45);
    vec3 lit = alb * mix(shadowTint * 0.55, vec3(1.08, 1.04, 1.0), dif * sh);
    lit *= 0.55 + 0.45 * ao;
    // a faint broad sheen on the objects
    if (k.x != m) lit += vec3(0.05) * pow(max(dot(reflect(rd, n), L), 0.0), 6.0) * sh;
    col = lit;
    col = mix(col, bgLight * 0.95, smoothstep(12.0, 22.0, t));
  }
  return finish(col, fragCoord);
}
`,
  }),
];
