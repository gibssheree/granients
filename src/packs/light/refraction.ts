import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * Refraction: a slowly turning glass object in front of a printed pattern. Each view ray is bent by
 * Snell's law where it enters the glass, travels through it (bouncing inside past the critical
 * angle), and is bent again where it leaves, separately for red, green and blue, so edges of the
 * pattern seen through the glass split into colour. The glass also reflects a studio and casts a
 * soft shadow on the print.
 */
export const generators = [
  defineShader({
    id: 'light.refraction',
    name: 'Glass refraction',
    palette: { mode: 'discrete', min: 2, max: 6, default: ['#f4efe6', '#ff5a3c', '#1f3cff', '#ffc531', '#121212'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      shape: {
        type: 'select',
        label: 'Glass object',
        group: 'shape',
        default: 'lens',
        options: [
          { value: 'lens', label: 'Thick lens' },
          { value: 'ring', label: 'Ring' },
          { value: 'gem', label: 'Cut gem' },
          { value: 'cube', label: 'Rounded cube' },
          { value: 'blob', label: 'Blob' },
        ],
        rand: ['lens', 'ring', 'gem', 'cube', 'blob'],
      },
      pattern: {
        type: 'select',
        label: 'Pattern',
        group: 'texture',
        default: 'stripes',
        options: [
          { value: 'stripes', label: 'Stripes' },
          { value: 'checks', label: 'Checks' },
          { value: 'dots', label: 'Dots' },
          { value: 'grid', label: 'Grid lines' },
        ],
        rand: ['stripes', 'checks', 'dots', 'grid'],
      },
      scale: { type: 'float', label: 'Pattern size', group: 'texture', default: 0.4, min: 0.15, max: 1.5, rand: [0.3, 0.65] },
      ior: { type: 'float', label: 'Glass strength', group: 'distort', hint: 'How strongly the glass bends light.', default: 1.5, min: 1.1, max: 2.2, rand: [1.35, 1.75] },
      dispersion: { type: 'float', label: 'Colour split', group: 'color', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      tint: { type: 'color', label: 'Glass tint', group: 'color', default: '#e8f6ff' },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.6, max: 1.4, rand: [0.85, 1.15] },
      speed: { type: 'float', label: 'Turn', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${LIGHT}
${SDF}
mat3 turn() {
  float a = loopAngle(0.05 * u_speed);
  // The lens rocks while facing you; the other objects turn right round.
  if (u_shape == 0) return rotY(0.45 * sin(a)) * rotX(0.3 * cos(a) + 0.1);
  return rotY(a + 0.5) * rotX(0.35 + 0.25 * sin(a));
}
float glassShape(vec3 p) {
  p = turn() * p / u_size;
  float d;
  if (u_shape == 0) d = sdEllipsoid(p, vec3(1.2, 1.2, 0.36));
  else if (u_shape == 1) d = sdTorus(p.xzy, vec2(0.95, 0.38));
  else if (u_shape == 2) d = opRound(opIntersect(sdOctahedron(p, 1.45), sdBox(p, vec3(0.92))), 0.03);
  else if (u_shape == 3) d = sdRoundBox(p, vec3(0.82), 0.22);
  else {
    d = sdSphere(p - vec3(-0.45, 0.1, 0.0), 0.72);
    d = opSmoothUnion(d, sdSphere(p - vec3(0.55, -0.2, 0.2), 0.6), 0.45);
    d = opSmoothUnion(d, sdSphere(p - vec3(0.1, 0.55, -0.25), 0.48), 0.45);
  }
  return d * u_size;
}
float map(vec3 p) { return glassShape(p); }
${RAYMARCH}

const float WALL = -1.4;

// The printed pattern on the wall behind, in linear colour.
vec3 print(vec2 q) {
  q *= 1.6 / u_scale;
  int n = max(u_colorCount, 2);
  float aa = 0.02;
  vec3 col;
  if (u_pattern == 0) {
    float x = dot(q, normalize(vec2(1.0, 0.45)));
    float i = floor(x);
    float f = fract(x);
    vec3 a = toLinear(u_colors[int(mod(i, float(n)))]);
    vec3 b = toLinear(u_colors[int(mod(i + 1.0, float(n)))]);
    col = mix(a, b, smoothstep(1.0 - aa, 1.0, f));
  } else if (u_pattern == 1) {
    vec2 c = floor(q);
    vec2 f = fract(q);
    float k = mod(c.x + c.y, 2.0);
    vec3 a = toLinear(u_colors[0]), b = toLinear(u_colors[1 + int(mod(c.x * 3.0 + c.y, float(n - 1)))]);
    float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    col = k > 0.5 ? b : a;
    col = mix(col, mix(a, b, 0.5), 1.0 - smoothstep(0.0, aa, e));
  } else if (u_pattern == 2) {
    vec2 c = floor(q * 1.5);
    vec2 f = fract(q * 1.5) - 0.5;
    vec3 dot_ = toLinear(u_colors[1 + int(mod(c.x + 2.0 * c.y, float(n - 1)))]);
    col = mix(dot_, toLinear(u_colors[0]), smoothstep(0.3 - aa, 0.3 + aa, length(f)));
  } else {
    vec2 f = abs(fract(q * 1.2) - 0.5);
    float line = 1.0 - smoothstep(0.035, 0.035 + aa, 0.5 - max(f.x, f.y));
    vec3 c = toLinear(u_colors[1 + int(mod(floor(q.x * 1.2) + floor(q.y * 1.2), float(n - 1)))]);
    col = mix(toLinear(u_colors[0]), c, line);
  }
  return col;
}

// What a ray leaving the glass sees: the print on the wall, lit, with the glass's soft shadow.
vec3 scene(vec3 ro, vec3 rd, bool shadow) {
  // The room behind the camera: soft and light, brighter overhead.
  if (rd.z > -1e-3) return mix(vec3(0.16, 0.16, 0.18), vec3(0.75, 0.74, 0.72), smoothstep(-0.6, 0.8, rd.y)) + studioEnv(rd) * 0.3;
  float t = (WALL - ro.z) / rd.z;
  vec3 p = ro + rd * t;
  vec3 col = print(p.xy);
  float light = 0.95 - 0.05 * length(p.xy);
  if (shadow) light *= 0.55 + 0.45 * softShadow(p, normalize(vec3(0.35, 0.5, 1.0)), 0.05, 6.0, 5.0);
  return col * light;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 0.0, 7.6);
  vec3 rd = cameraRay(uv, ro, vec3(0.0), 1.9);
  vec3 col = scene(ro, rd, true);
  float t = march(ro, rd, 12.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    float fr = fresnel(n, rd, 0.04);
    vec3 refl = studioEnv(reflect(rd, n)) * 0.9;
    // Into the glass.
    vec3 d = refract(rd, n, 1.0 / u_ior);
    // Step well inside: the march stops up to a few thousandths short of the surface.
    vec3 q = p - n * 0.015;
    float travelled = 0.0;
    vec3 exitN = n;
    for (int bounce = 0; bounce < 3; bounce++) {
      float s = 0.0, prev = 0.0;
      bool over = false;
      for (int i = 0; i < 64; i++) {
        float h = -map(q + d * s);
        if (h < 0.0004) { over = h < 0.0; break; }
        prev = s;
        s += max(h, 0.002);
        if (s > 6.0) break;
      }
      // Stepped past the far side: home in on it.
      if (over) {
        float lo = prev, hi = s;
        for (int k = 0; k < 6; k++) {
          float mid = 0.5 * (lo + hi);
          if (-map(q + d * mid) > 0.0) lo = mid; else hi = mid;
        }
        s = 0.5 * (lo + hi);
      }
      q += d * s;
      travelled += s;
      exitN = -calcNormal(q);
      vec3 out_ = refract(d, exitN, u_ior);
      if (dot(out_, out_) > 0.5 || bounce == 2) break;
      // Past the critical angle: reflected back inside.
      d = reflect(d, exitN);
      q += d * 0.01;
    }
    q -= exitN * 0.01;
    // Out again: a slightly different bend for each colour.
    vec3 through;
    for (int ch = 0; ch < 3; ch++) {
      float ior = u_ior * (1.0 + 0.035 * u_dispersion * (float(ch) - 1.0));
      vec3 o = refract(d, exitN, ior);
      if (dot(o, o) < 0.5) o = reflect(d, exitN);
      through[ch] = scene(q, o, false)[ch];
    }
    vec3 absorb = pow(toLinear(u_tint), vec3(travelled * 0.8));
    col = mix(through * absorb, refl, fr);
    // A crisp highlight from the studio's top light.
    col += vec3(1.0) * pow(max(dot(reflect(rd, n), normalize(vec3(0.3, 0.9, 0.4))), 0.0), 80.0) * 0.6;
  }
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
