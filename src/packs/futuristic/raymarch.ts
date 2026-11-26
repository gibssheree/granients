import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';

/** A raymarched sculpture: shapes melting into each other, lit in a studio with reflections, shadows and occlusion. */
export const generators = [
  defineShader({
    id: 'futuristic.raymarch',
    name: 'Raymarched sculpture',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#1d2b64', '#5b5bd6', '#f8cdda', '#ffe8c2'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0d0e16' },
      shapes: { type: 'int', label: 'Shapes', group: 'shape', default: 4, min: 1, max: 6, rand: [3, 5] },
      blend: { type: 'float', label: 'Melt', group: 'shape', hint: 'How smoothly the shapes flow into each other.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.7] },
      spread: { type: 'float', label: 'Spread', group: 'shape', default: 0.9, min: 0.2, max: 1.6, rand: [0.6, 1.2] },
      gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      shadows: { type: 'float', label: 'Shadows', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.45, 0.9] },
      floor: { type: 'bool', label: 'Floor', group: 'shape', default: true, rand: 0.7 },
      orbit: { type: 'float', label: 'Camera orbit', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      speed: { type: 'float', label: 'Shape motion', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
float shape(vec3 p, int i) {
  float f = float(i), s = floor(u_seed);
  vec3 c = (vec3(hash11(f * 3.0 + 1.0 + s), hash11(f * 5.0 + 2.0 + s), hash11(f * 7.0 + 3.0 + s)) - 0.5) * 2.0 * u_spread;
  c.y = c.y * 0.6 + 0.2;
  c += 0.35 * vec3(sin(TAU * cyc(0.05 * u_speed) * u_phase + f * 1.7), cos(TAU * cyc(0.04 * u_speed) * u_phase + f * 2.3), sin(TAU * cyc(0.03 * u_speed) * u_phase + f * 0.9));
  vec3 q = rotY(f * 1.3 + TAU * cyc(0.02 * u_speed) * u_phase) * rotX(f * 0.7) * (p - c);
  float k = hash11(f * 11.0 + 4.0 + s);
  if (k < 0.33) return sdSphere(q, 0.55);
  if (k < 0.66) return sdTorus(q, vec2(0.5, 0.18));
  return sdRoundBox(q, vec3(0.38), 0.12);
}
float sculpture(vec3 p) {
  float d = 1e9;
  for (int i = 0; i < 6; i++) {
    if (i >= u_shapes) break;
    d = u_blend > 0.0 ? opSmoothUnion(d, shape(p, i), u_blend * 0.6) : min(d, shape(p, i));
  }
  return d;
}
float map(vec3 p) {
  float d = sculpture(p);
  if (u_floor) d = min(d, p.y + 1.3);
  return d;
}
${RAYMARCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = TAU * cyc(0.03 * u_orbit) * u_phase + 0.6;
  vec3 ro = vec3(5.2 * sin(a), 1.4, 5.2 * cos(a));
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.0, 0.0), 1.7);
  vec3 bg = toLinear(u_background);
  vec3 col = bg * (1.0 - 0.35 * length(uv - 0.5));
  float t = march(ro, rd, 20.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    bool isFloor = u_floor && p.y < -1.29 && sculpture(p) > 0.002;
    vec3 base = isFloor ? bg * 1.6 + 0.02 : toLinear(ramp(0.5 + 0.5 * n.y * 0.8 + 0.3 * sin(p.x * 1.3 + p.z)));
    vec3 light = normalize(vec3(0.6, 0.9, 0.4));
    float sh = mix(1.0, softShadow(p + n * 0.01, light, 0.02, 8.0, 10.0), u_shadows);
    float ao = calcAO(p, n);
    float diff = max(dot(n, light), 0.0);
    col = base * (0.18 + 0.95 * diff * sh) * ao;
    if (!isFloor) {
      vec3 r = reflect(rd, n);
      float fr = fresnel(n, rd, 0.04);
      col += studioEnv(r) * mix(0.04, 0.9, fr) * u_gloss * ao;
      col += vec3(1.0) * pow(max(dot(r, light), 0.0), mix(16.0, 120.0, u_gloss)) * u_gloss * sh;
    }
    col = mix(col, bg, smoothstep(9.0, 18.0, t));
  }
  // Gentle filmic roll-off, then back to sRGB.
  col = col / (1.0 + col * 0.55);
  return vec4(toSrgb(col * 1.15), 1.0);
}
`,
  }),
];
