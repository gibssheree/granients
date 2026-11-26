import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * Soap bubbles floating in a dim studio. Each bubble is traced exactly (front and back of the
 * film), and its colour is real thin-film interference: the film is thicker at the bottom where
 * the soap drains, swirls as it turns, and thins to a black film at the very top.
 */
export const generators = [
  defineShader({
    id: 'futuristic.bubbles',
    name: 'Soap bubbles',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#070a16', '#1b3566', '#6b46c9', '#f08bb8'], moods: ['cool', 'vivid', 'warm', 'dark'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#05060c' },
      count: { type: 'int', label: 'Bubbles', group: 'shape', default: 6, min: 1, max: 9, rand: [4, 8] },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.5, rand: [0.8, 1.2] },
      thickness: { type: 'float', label: 'Film thickness', group: 'texture', hint: 'Thicker soap shows pinks and greens, thinner shows golds and blues.', default: 430, min: 220, max: 800, unit: 'nm', rand: [330, 600] },
      swirl: { type: 'float', label: 'Swirl', group: 'texture', hint: 'How much the colours swirl over each bubble.', default: 0.65, min: 0, max: 1, rand: [0.4, 0.9] },
      window: { type: 'float', label: 'Window light', group: 'light', hint: 'Brightness of the window reflected in the bubbles.', default: 1, min: 0.3, max: 2, rand: [0.7, 1.4] },
      speed: { type: 'float', label: 'Drift', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
float map(vec3 p) { return length(p) - 1.0; }
${RAYMARCH}

vec3 backdropCol(vec3 rd) {
  vec3 bg = toLinear(u_background);
  vec3 col = bg;
  col += palLin(0.4) * 0.16 * exp(-dot(rd.xy - vec2(-0.28, 0.12), rd.xy - vec2(-0.28, 0.12)) * 9.0);
  col += palLin(0.85) * 0.12 * exp(-dot(rd.xy - vec2(0.32, -0.16), rd.xy - vec2(0.32, -0.16)) * 7.0);
  col *= 1.0 - 0.25 * smoothstep(0.1, 0.6, length(rd.xy));
  return col;
}

// What the bubbles reflect: a softly lit room, brightest around the camera, a window with a cross
// frame and a small lamp. Linear colour.
vec3 bubbleEnv(vec3 d) {
  float front = smoothstep(-0.4, 1.0, d.z);
  vec3 col = mix(palLin(0.3) * 0.3 + 0.03, vec3(0.85, 0.88, 0.95), front * 0.85);
  col *= 0.55 + 0.45 * smoothstep(-0.9, 0.7, d.y);
  col += glowCol(palLin(0.7)) * 0.35 * smoothstep(0.2, 1.0, d.x);
  col += glowCol(palLin(0.95)) * 0.3 * smoothstep(0.2, 1.0, -d.x);
  vec3 wn = normalize(vec3(-0.45, 0.45, 0.77));
  float facing = dot(d, wn);
  if (facing > 0.0) {
    vec3 wu = normalize(cross(wn, vec3(0.0, 1.0, 0.0)));
    vec3 wv = cross(wu, wn);
    vec2 q = vec2(dot(d, wu), dot(d, wv)) / facing;
    vec2 a = abs(q);
    float pane = smoothstep(0.2, 0.18, a.x) * smoothstep(0.26, 0.24, a.y);
    float frame = smoothstep(0.008, 0.016, a.x) * smoothstep(0.008, 0.016, a.y);
    col += vec3(1.0, 0.97, 0.92) * 6.0 * pane * frame * u_window;
  }
  col += mix(vec3(1.0), glowCol(palLin(0.9)), 0.5) * 4.0 * smoothstep(0.99, 0.996, dot(d, normalize(vec3(0.7, 0.15, 0.7)))) * u_window;
  return col;
}

// Reflectance of a soap film: interference (with the half-wave shift, so a very thin film goes black)
// times the Fresnel reflectance of its two faces.
vec3 filmReflect(float nm, float cosT) {
  vec3 i = 1.0 - 0.5 * (thinFilm(nm * 0.97, cosT) + thinFilm(nm * 1.03, cosT));
  float f = 0.05 + 0.95 * pow(1.0 - cosT, 5.0);
  return i * mix(2.2 * f, f, f);
}

vec4 bubbleInfo(int i) {
  float f = float(i);
  float sd = floor(u_seed);
  vec3 c = vec3(hash11(sd * 11.0 + f * 3.0 + 1.0), hash11(sd * 11.0 + f * 5.0 + 2.0), hash11(sd * 11.0 + f * 7.0 + 3.0)) * 2.0 - 1.0;
  float asp = u_resolution.x / u_resolution.y;
  // Spread across the width in slots, jittered, so the bubbles do not bunch up.
  float slot = (f - 0.5 + 0.7 * c.x) / max(float(u_count) - 1.0, 1.0);
  c.x = (fract(slot * 0.618 * float(u_count) + 0.31) * 2.0 - 1.0);
  c *= vec3(1.9 * asp, 1.4, 1.6);
  float r = mix(0.45, 1.0, hash11(sd * 13.0 + f * 9.0 + 4.0)) * u_size;
  if (i == 0) { c = vec3(-0.35 * asp, 0.1, 0.6); r = 1.25 * u_size; }
  float a = loopAngle(0.05 * u_speed) + f * 1.7;
  float b = loopAngle(0.1 * u_speed) + f * 2.3;
  c += vec3(0.25 * sin(a), 0.2 * sin(b), 0.15 * cos(a));
  return vec4(c, r);
}

vec3 shadeScene(vec3 ro, vec3 rd) {
  vec3 col = backdropCol(rd);
  vec3 trans = vec3(1.0);
  vec3 refl = vec3(0.0);
  for (int i = 0; i < 9; i++) {
    if (i >= u_count) break;
    vec4 b = bubbleInfo(i);
    vec2 t = iSphere(ro, rd, b.xyz, b.w);
    if (t.y < 0.0) continue;
    float spin = loopAngle(0.05 * u_speed) * (mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0) + float(i);
    for (int s = 0; s < 2; s++) {
      float ts = s == 0 ? t.x : t.y;
      if (ts < 0.0) continue;
      vec3 p = ro + rd * ts;
      vec3 n = (p - b.xyz) / b.w;
      vec3 nf = s == 0 ? n : -n;            // the face the ray sees
      float cosT = clamp(dot(nf, -rd), 0.0, 1.0);
      vec3 nl = rotY(spin) * n;
      float travel = 1.2 * u_speed;
      float swirl = loopNoise3(nl * 1.7 + float(i) * 5.3, travel) * 0.7 + gnoise(nl * 3.6 + float(i) * 3.1) * 0.3;
      float nm = u_thickness * (1.0 - 0.45 * nl.y) + 260.0 * u_swirl * swirl;
      nm *= smoothstep(0.995, 0.9, nl.y);    // drained to a black film at the very top
      vec3 r = filmReflect(max(nm, 0.0), cosT);
      vec3 e = bubbleEnv(reflect(rd, nf));
      refl += trans * r * e * (s == 0 ? 1.0 : 0.65);
      trans *= 1.0 - r * 0.9;
    }
  }
  return col * trans + refl;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 0.0, 6.5);
  vec3 ta = vec3(0.0);
  int ss = u_quality > 1.5 ? 3 : 2;
  vec3 col = vec3(0.0);
  for (int y = 0; y < 3; y++) {
    if (y >= ss) break;
    for (int x = 0; x < 3; x++) {
      if (x >= ss) break;
      vec2 o = (vec2(float(x), float(y)) + 0.5) / float(ss) - 0.5;
      vec3 rd = cameraRay(uv + o / u_resolution, ro, ta, 1.6);
      col += shadeScene(ro, rd);
    }
  }
  col /= float(ss * ss);
  return finish(col, fragCoord);
}
`,
  }),
];
