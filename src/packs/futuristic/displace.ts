import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * A sphere pushed in and out by 3D noise that flows through the loop. The surface is coloured by
 * how far it was displaced (palette from the deepest valleys to the highest ridges), and optional
 * contour lines trace equal heights across it like a topographic map wrapped around a planet.
 */
export const generators = [
  defineShader({
    id: 'futuristic.displace',
    name: 'Displaced sphere',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#0b1a3a', '#1f5f8b', '#4fc3c7', '#f2e8c9', '#ff7b54'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#060810' },
      amount: { type: 'float', label: 'Displacement', group: 'distort', default: 0.32, min: 0.05, max: 0.6, rand: [0.2, 0.45] },
      scale: { type: 'float', label: 'Noise scale', group: 'distort', hint: 'Small values give broad swells, large values busy detail.', default: 1.6, min: 0.6, max: 3.5, rand: [1.1, 2.4] },
      ridges: { type: 'float', label: 'Sharpness', group: 'distort', hint: 'Turns soft swells into sharp ridges.', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      contours: { type: 'float', label: 'Contour lines', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0, 0.9] },
      bands: { type: 'int', label: 'Contour count', group: 'texture', default: 14, min: 4, max: 30, rand: [8, 20], when: (p) => Number(p.contours) > 0 },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      speed: { type: 'float', label: 'Flow', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
mat3 objRot() { return rotY(loopAngle(0.03 * u_speed)) * rotX(0.3); }

// Displacement, about -1..1, for a direction on the sphere.
float disp(vec3 n) {
  float travel = 1.3 * u_speed;
  float a = loopNoise3(n * u_scale + floor(u_seed) * 0.13, travel);
  float b = gnoise(n * u_scale * 2.2 + 11.0 + floor(u_seed) * 0.07);
  float d = a * 0.8 + b * 0.3;
  float ridged = 1.0 - 2.0 * abs(d);
  return mix(d, ridged * 0.8, u_ridges);
}
float map(vec3 p) {
  vec3 q = objRot() * p;
  float r = length(q);
  vec3 n = q / max(r, 1e-4);
  return (r - 1.05 - u_amount * disp(n)) * 0.55;
}
${RAYMARCH}
${MARCH_LITE}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 0.3, 5.6);
  vec3 rd = cameraRay(uv, ro, vec3(0.0), 1.75);
  vec3 bg = toLinear(u_background);
  vec2 cc = (uv - 0.5) * aspect();
  vec3 col = bg * (1.2 - 0.6 * length(cc)) + glowCol(palLin(0.6)) * 0.04 * exp(-dot(cc, cc) * 2.5);
  vec2 bs = iSphere(ro, rd, vec3(0.0), 1.15 + u_amount);
  float t = bs.y > 0.0 ? marchLite(ro, rd, max(bs.x, 0.0), bs.y, marchSteps()) : -1.0;
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 q = objRot() * p;
    float h = disp(normalize(q));
    float ht = clamp(0.5 + 0.5 * h, 0.0, 1.0);
    vec3 alb = palLin(ht);
    if (u_contours > 0.0) {
      float k = float(u_bands);
      float w = abs(fract(ht * k + 0.5) - 0.5);
      alb = mix(alb, alb * 0.2, smoothstep(0.09, 0.04, w) * u_contours);
    }
    vec3 L = normalize(vec3(-0.6, 0.7, 0.5));
    float dif = max(dot(n, L), 0.0);
    float sh = shadowLite(p + n * 0.01, L, 0.02, 3.0, 10.0, 24);
    float ao = calcAO(p, n);
    vec3 lit = alb * (vec3(1.1, 1.05, 1.0) * dif * sh + vec3(0.12, 0.14, 0.2) * (0.5 + 0.5 * n.y) * ao);
    lit += glowCol(palLin(0.85)) * 0.35 * pow(1.0 - max(dot(n, -rd), 0.0), 3.0) * ao;
    vec3 r = reflect(rd, n);
    lit += studioEnv(r) * fresnel(n, rd, 0.04) * u_gloss * ao;
    lit += vec3(1.0) * pow(max(dot(r, L), 0.0), mix(12.0, 80.0, u_gloss)) * u_gloss * sh * 0.8;
    col = lit;
  }
  return finish(col, fragCoord);
}
`,
  }),
];
