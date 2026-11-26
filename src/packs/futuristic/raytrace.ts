import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * A small, honest ray tracer: spheres on a checkered floor under a round area light. Every pixel
 * fires a fixed number of seeded rays (jittered inside the pixel for anti-aliasing); each ray
 * bounces off mirrors and the glossy floor, refracts through glass (with a Fresnel reflection of
 * the sky), and at matte surfaces samples a point on the light, so shadows come out soft.
 */
export const generators = [
  defineShader({
    id: 'futuristic.raytracer',
    name: 'Ray tracer',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#ff5d5d', '#ffc145', '#3ec1d3', '#6c5ce7', '#2ecc71'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      samples: { type: 'int', label: 'Rays per pixel', group: 'render', hint: 'More rays give smoother shadows and edges, but render slower.', default: 10, min: 2, max: 32, rand: [8, 12], animatable: false },
      bounces: { type: 'int', label: 'Bounces', group: 'render', hint: 'How many times a ray may bounce between mirrors and glass.', default: 5, min: 1, max: 8, rand: [4, 6], animatable: false },
      ior: { type: 'float', label: 'Glass refraction', group: 'texture', hint: 'How strongly the glass sphere bends light.', default: 1.5, min: 1.05, max: 2.2, rand: [1.3, 1.8] },
      lightSize: { type: 'float', label: 'Light size', group: 'light', hint: 'A bigger light gives softer shadows.', default: 1, min: 0.1, max: 2.5, rand: [0.6, 1.6] },
      gloss: { type: 'float', label: 'Floor shine', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      checker: { type: 'float', label: 'Checker size', group: 'texture', default: 1, min: 0.4, max: 2, rand: [0.7, 1.4] },
      sky: { type: 'color', label: 'Sky', group: 'color', default: '#8fb8e8' },
      speed: { type: 'float', label: 'Orbit', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
float map(vec3 p) { return length(p) - 1.0; }
${RAYMARCH}

// material: 0 matte, 1 mirror, 2 glass
vec4 sph(int i) {
  float a = loopAngle(0.05 * u_speed);
  if (i == 0) return vec4(0.0, 1.0, 0.0, 1.0);
  if (i == 1) return vec4(-2.15, 0.8, -0.9, 0.8);
  if (i == 2) return vec4(2.0, 0.7, -0.7, 0.7);
  float f = float(i - 3);
  float ang = a + f * TAU / 5.0 + 0.4;
  float rr = 1.85 + 0.25 * sin(f * 2.1);
  float r = 0.28 + 0.07 * mod(f * 3.0, 3.0);
  return vec4(cos(ang) * rr, r, sin(ang) * rr + 0.6, r);
}
int sphMat(int i) {
  if (i == 0) return 2;
  if (i == 1) return 1;
  if (i == 2) return 0;
  return (i == 4 || i == 6) ? 1 : 0;
}
vec3 sphCol(int i) {
  if (i == 0) return vec3(0.96, 0.98, 1.0);
  if (i == 1) return vec3(0.92);
  return colLin(i - 2);
}

// Nearest hit: x = t, y = object id (-1 floor), zw unused. t < 0 on a miss.
vec2 hitScene(vec3 ro, vec3 rd) {
  float best = 1e9;
  float id = -2.0;
  if (rd.y < 0.0) {
    float t = -ro.y / rd.y;
    if (t > 0.0 && t < 60.0) { best = t; id = -1.0; }
  }
  for (int i = 0; i < 8; i++) {
    vec4 s = sph(i);
    vec2 h = iSphere(ro, rd, s.xyz, s.w);
    float t = h.x > 1e-4 ? h.x : h.y;
    if (t > 1e-4 && t < best) { best = t; id = float(i); }
  }
  return id < -1.5 ? vec2(-1.0) : vec2(best, id);
}
// Light transmitted toward the light: glass lets some through, everything else blocks it.
float shadowRay(vec3 ro, vec3 rd, float maxT) {
  float vis = 1.0;
  for (int i = 0; i < 8; i++) {
    vec4 s = sph(i);
    vec2 h = iSphere(ro, rd, s.xyz, s.w);
    if (h.y > 1e-4 && h.x < maxT) vis *= sphMat(i) == 2 ? 0.55 : 0.0;
  }
  return vis;
}

vec3 skyCol(vec3 d) {
  vec3 sky = toLinear(u_sky);
  vec3 col = mix(vec3(0.95, 0.93, 0.9) * (0.6 + 0.4 * luma(sky) * 2.0), sky, smoothstep(0.0, 0.5, d.y));
  col = mix(col, sky * 0.45, smoothstep(0.5, 1.0, d.y));
  if (d.y < 0.0) col = vec3(0.35) * (0.6 + 0.4 * luma(sky));
  return col;
}


float gHaze;
vec3 trace(vec3 ro, vec3 rd, int sampleIndex, float rot0) {
  vec3 col = vec3(0.0);
  vec3 thr = vec3(1.0);
  vec3 lc = vec3(3.5, 6.5, 3.0);
  float lr = 0.15 + 0.85 * u_lightSize;
  vec3 lightE = vec3(1.0, 0.95, 0.88) * 1.35;
  for (int b = 0; b < 8; b++) {
    if (b >= u_bounces) break;
    vec2 h = hitScene(ro, rd);
    if (h.x < 0.0) { col += thr * skyCol(rd); break; }
    vec3 p = ro + rd * h.x;
    int id = int(h.y);
    vec3 n;
    vec3 alb;
    int mat;
    if (id < 0) {
      n = vec3(0.0, 1.0, 0.0);
      vec2 cq = floor(p.xz / u_checker);
      float ch = mod(cq.x + cq.y, 2.0);
      alb = mix(vec3(0.82), vec3(0.06), ch);
      mat = 0;
      if (b == 0) gHaze = smoothstep(10.0, 45.0, h.x);
    } else {
      vec4 s = sph(id);
      n = (p - s.xyz) / s.w;
      alb = sphCol(id);
      mat = sphMat(id);
    }
    if (mat == 1) {
      thr *= alb;
      vec3 r = reflect(rd, n);
      ro = p + n * 1e-3;
      rd = r;
      continue;
    }
    if (mat == 2) {
      // Glass: follow the refracted ray; the reflected part is taken from the sky only.
      bool inside = dot(rd, n) > 0.0;
      vec3 nn = inside ? -n : n;
      float eta = inside ? u_ior : 1.0 / u_ior;
      float cosI = clamp(dot(-rd, nn), 0.0, 1.0);
      float f0 = pow((1.0 - u_ior) / (1.0 + u_ior), 2.0);
      float F = f0 + (1.0 - f0) * pow(1.0 - cosI, 5.0);
      vec3 rr = refract(rd, nn, eta);
      if (dot(rr, rr) == 0.0) { rd = reflect(rd, nn); ro = p + nn * 1e-3; continue; }
      if (!inside) col += thr * F * skyCol(reflect(rd, nn)) * 0.9;
      thr *= alb * (inside ? 1.0 : 1.0 - F);
      rd = rr;
      ro = p - nn * 1e-3;
      continue;
    }
    // Matte (and the glossy floor): one light sample from a stratified disc on the light.
    vec3 toL = lc - p;
    float dl = length(toL);
    vec3 ld = toL / dl;
    vec3 lu = normalize(cross(ld, vec3(0.0, 1.0, 0.0)));
    vec3 lv = cross(lu, ld);
    float k = (float(sampleIndex) + 0.5) / float(u_samples);
    float ang = float(sampleIndex) * 2.39996 + rot0 + float(b) * 1.3;
    vec3 lp = lc + (cos(ang) * lu + sin(ang) * lv) * sqrt(k) * lr;
    vec3 sd = normalize(lp - p);
    float ndl = max(dot(n, sd), 0.0);
    float vis = ndl > 0.0 ? shadowRay(p + n * 1e-3, sd, length(lp - p)) : 0.0;
    vec3 direct = alb * lightE * ndl * vis;
    vec3 ambient = alb * skyCol(normalize(n + vec3(0.0, 0.6, 0.0))) * 0.28 * (0.6 + 0.4 * n.y);
    if (id < 0) {
      float cosI = max(dot(-rd, n), 0.0);
      float F = mix(0.02, 0.25, u_gloss) + (1.0 - mix(0.02, 0.25, u_gloss)) * pow(1.0 - cosI, 5.0);
      F *= u_gloss;
      col += thr * (direct + ambient) * (1.0 - F);
      thr *= F;
      rd = reflect(rd, n);
      ro = p + n * 1e-3;
      continue;
    }
    col += thr * (direct + ambient);
    // A little sheen on coloured balls.
    vec3 hv = normalize(sd - rd);
    col += thr * lightE * pow(max(dot(n, hv), 0.0), 60.0) * vis * 0.35;
    break;
  }
  return col;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = 0.5 * sin(loopAngle(0.02 * u_speed));
  vec3 ro = vec3(6.8 * sin(a), 2.4, 6.8 * cos(a));
  vec3 ta = vec3(0.0, 0.75, 0.0);
  vec3 col = vec3(0.0);
  float rot0 = hash21(fragCoord) * TAU;
  rot0 += floor(u_seed) * 0.618;
  for (int s = 0; s < 32; s++) {
    if (s >= u_samples) break;
    float k = (float(s) + 0.5) / float(u_samples);
    float ang = float(s) * 2.39996 + rot0;
    vec2 jit = vec2(cos(ang), sin(ang)) * sqrt(k) * 0.7;
    vec3 rd = cameraRay(uv + jit / u_resolution, ro, ta, 1.8);
    gHaze = 0.0;
    vec3 c = trace(ro, rd, s, rot0);
    col += mix(c, skyCol(vec3(rd.x, 0.0, rd.z)), gHaze);
  }
  col /= float(u_samples);
  return finish(col, fragCoord);
}
`,
  }),
];
