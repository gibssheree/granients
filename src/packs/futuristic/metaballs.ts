import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * Glossy metaballs in 3D: balls on looping orbits that swell into one another whenever they get
 * close. The field is an exponential smooth union, and the same weights blend each ball's colour,
 * so the colours mix like paint where the balls merge. Lit like candy: clear-coat reflections,
 * a soft wrap of light and a rim of colour.
 */
export const generators = [
  defineShader({
    id: 'futuristic.metaballs-3d',
    name: '3D metaballs',
    palette: { mode: 'discrete', min: 2, max: 7, default: ['#ff4d8d', '#ffb347', '#4dd4ff', '#7c5cff', '#3ee6a0'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#120c24' },
      count: { type: 'int', label: 'Balls', group: 'shape', default: 7, min: 2, max: 9, rand: [5, 9] },
      merge: { type: 'float', label: 'Merge', group: 'shape', hint: 'How far apart balls start to flow together.', default: 0.32, min: 0.08, max: 0.6, rand: [0.22, 0.45] },
      size: { type: 'float', label: 'Ball size', group: 'shape', default: 1, min: 0.6, max: 1.4, rand: [0.85, 1.15] },
      spread: { type: 'float', label: 'Spread', group: 'shape', default: 1, min: 0.5, max: 1.5, rand: [0.8, 1.2] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.8, min: 0, max: 1, rand: [0.55, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
vec4 gBall[9];

void setupBalls() {
  float sd = floor(u_seed);
  for (int i = 0; i < 9; i++) {
    if (i >= u_count) break;
    float f = float(i);
    vec3 fr = vec3(1.0 + floor(hash11(sd + f * 3.0 + 1.0) * 2.0), 1.0 + floor(hash11(sd + f * 5.0 + 2.0) * 2.0), 1.0);
    vec3 ph = vec3(hash11(sd + f * 7.0 + 3.0), hash11(sd + f * 11.0 + 4.0), hash11(sd + f * 13.0 + 5.0)) * TAU;
    float a = loopAngle(0.05 * u_speed);
    vec3 c = vec3(sin(a * fr.x + ph.x) * 1.5, sin(a * fr.y + ph.y) * 0.85, cos(a * fr.z + ph.z) * 0.8) * u_spread;
    float r = mix(0.38, 0.62, hash11(sd + f * 17.0 + 6.0)) * u_size;
    gBall[i] = vec4(c, r);
  }
}

float map(vec3 p) {
  float k = u_merge * 0.5;
  float s = 0.0;
  for (int i = 0; i < 9; i++) {
    if (i >= u_count) break;
    float d = length(p - gBall[i].xyz) - gBall[i].w;
    s += exp(-d / k);
  }
  return -k * log(max(s, 1e-12));
}
${RAYMARCH}
${MARCH_LITE}

vec3 blendCol(vec3 p) {
  float k = u_merge * 0.5;
  vec3 c = vec3(0.0);
  float s = 0.0;
  for (int i = 0; i < 9; i++) {
    if (i >= u_count) break;
    float d = length(p - gBall[i].xyz) - gBall[i].w;
    float w = exp(-d / (k * 0.8));
    vec3 ci = colLin(i);
    if (luma(ci) < 0.12) ci = glowCol(ci) * 0.5;
    c += ci * w;
    s += w;
  }
  return c / max(s, 1e-6);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  setupBalls();
  vec3 ro = vec3(0.0, 0.4, 6.4);
  vec3 rd = cameraRay(uv, ro, vec3(0.0), 1.75);
  vec3 bg = toLinear(u_background);
  vec2 cc = (uv - vec2(0.5, 0.42)) * aspect();
  vec3 col = bg * (1.25 - 0.5 * length(cc)) + glowCol(colLin(0)) * 0.025 * exp(-dot(cc, cc) * 4.0);
  float bound = 2.4 * u_spread + 0.8;
  vec2 bs = iSphere(ro, rd, vec3(0.0), bound);
  float t = bs.y > 0.0 ? marchLite(ro, rd, max(bs.x, 0.0), bs.y, marchSteps()) : -1.0;
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 alb = blendCol(p);
    vec3 L = normalize(vec3(-0.5, 0.8, 0.6));
    float wrap = clamp((dot(n, L) + 0.4) / 1.4, 0.0, 1.0);
    float ao = calcAO(p, n);
    vec3 lit = alb * (0.12 + 0.95 * wrap) * (0.6 + 0.4 * ao);
    lit += alb * 0.5 * pow(1.0 - max(dot(n, -rd), 0.0), 2.0);                   // coloured rim
    vec3 r = reflect(rd, n);
    float fr = fresnel(n, rd, 0.04);
    lit += studioEnv(r) * mix(0.05, 0.9, fr) * u_gloss * ao;
    lit += vec3(1.0) * pow(max(dot(r, L), 0.0), 90.0) * 1.4 * u_gloss;
    col = lit;
  }
  return finish(col, fragCoord);
}
`,
  }),
];
