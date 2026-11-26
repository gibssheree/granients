import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX } from './glsl';

/**
 * Frosted glass cards floating in 3D in front of glowing colour blobs and glossy orbs. Each card
 * blurs what is behind it by tracing a disc of rays through the frost (wider the farther away the
 * scene is), catches light along its rim, casts a faint shadow on the wall and carries a few
 * interface shapes printed on its surface.
 */
export const generators = [
  defineShader({
    id: 'futuristic.glass-cards',
    name: 'Frosted glass cards',
    palette: { mode: 'ramp', min: 2, max: 6, default: ['#ff5fa2', '#7b61ff', '#2ed3ff', '#ffb347'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#160f33' },
      cards: { type: 'int', label: 'Cards', group: 'shape', default: 3, min: 1, max: 3, rand: [2, 3] },
      frost: { type: 'float', label: 'Frost', group: 'texture', hint: 'How strongly the glass blurs what is behind it.', default: 0.6, min: 0.1, max: 1, rand: [0.4, 0.85] },
      tint: { type: 'float', label: 'Milkiness', group: 'color', hint: 'How much white the glass adds.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.55] },
      interface: { type: 'bool', label: 'Interface shapes', group: 'shape', default: true, rand: 0.7 },
      orbs: { type: 'bool', label: 'Glossy orbs', group: 'shape', default: true, rand: 0.75 },
      tilt: { type: 'float', label: 'Card angle', group: 'shape', default: 0.35, min: 0, max: 0.7, rand: [0.2, 0.5] },
      speed: { type: 'float', label: 'Float', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
float map(vec3 p) { return length(p) - 1.0; }
${RAYMARCH}

const float WALL_Z = -2.3;
const vec3 LIGHT = vec3(0.35, 0.55, 0.76);

float sdRoundRect(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

void cardPose(int i, out vec3 c, out mat3 m, out vec2 halfSize) {
  float a = loopAngle(0.05 * u_speed) + float(i) * 2.1;
  float tilt = u_tilt;
  if (i == 0) { c = vec3(0.45, 0.12, 0.7); halfSize = vec2(1.35, 0.86); m = rotX(-0.1) * rotY(tilt); }
  else if (i == 1) { c = vec3(-1.75, 0.95, -0.35); halfSize = vec2(0.82, 0.52); m = rotX(0.12) * rotY(tilt * 0.6 + 0.1); }
  else { c = vec3(-1.55, -0.95, 1.8); halfSize = vec2(0.72, 0.44); m = rotX(-0.15) * rotY(tilt * 1.2); }
  c.y += 0.12 * sin(a);
  c.x += 0.05 * cos(a);
  m = m * rotZ(0.03 * sin(a + 1.0));
}

// Hit a card: x = distance (or -1), yz = position on the card.
vec3 hitCard(int i, vec3 ro, vec3 rd) {
  vec3 c; mat3 m; vec2 hs;
  cardPose(i, c, m, hs);
  vec3 o = m * (ro - c);
  vec3 d = m * rd;
  if (abs(d.z) < 1e-4) return vec3(-1.0);
  float t = -o.z / d.z;
  if (t <= 0.0) return vec3(-1.0);
  vec2 q = o.xy + d.xy * t;
  return vec3(t, q);
}
float cardDist(int i, vec2 q) {
  vec3 c; mat3 m; vec2 hs;
  cardPose(i, c, m, hs);
  return sdRoundRect(q, hs, 0.16);
}
vec3 cardNormal(int i) {
  vec3 c; mat3 m; vec2 hs;
  cardPose(i, c, m, hs);
  return transpose(m) * vec3(0.0, 0.0, 1.0);
}

vec4 orb(int i) {
  float a = loopAngle(0.05 * u_speed) + float(i) * 1.9;
  if (i == 0) return vec4(1.85 + 0.1 * sin(a), 0.85 + 0.15 * cos(a), -1.0, 0.78);
  if (i == 1) return vec4(-0.6 + 0.12 * cos(a), -1.05 + 0.12 * sin(a), -0.9, 0.55);
  return vec4(-2.7, 0.1 + 0.15 * sin(a), -1.4, 0.42);
}

float cardShadow(vec3 p) {
  float s = 1.0;
  vec3 l = normalize(LIGHT);
  for (int i = 0; i < 3; i++) {
    if (i >= u_cards) break;
    vec3 h = hitCard(i, p, l);
    if (h.x < 0.0) continue;
    float pen = 0.03 + 0.09 * h.x;
    float sd = cardDist(i, h.yz);
    s *= 1.0 - 0.32 * smoothstep(pen, -pen, sd) + 0.25 * exp(-abs(sd) / pen) * smoothstep(-pen * 4.0, 0.0, sd);
  }
  return s;
}

vec3 wallCol(vec3 p) {
  vec3 col = toLinear(u_background);
  float a = loopAngle(0.05 * u_speed);
  vec2 q = p.xy;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    vec2 b = vec2(sin(f * 2.4 + 0.7) * 2.4, cos(f * 1.7 + 0.3) * 1.3) + 0.35 * vec2(sin(a + f * 1.3), cos(a + f * 2.1));
    float s = 1.2 + 0.4 * sin(f * 3.1);
    col += glowCol(palLin(f / 3.0)) * 0.55 * exp(-dot(q - b, q - b) / (s * s));
  }
  return col * cardShadow(p);
}

vec3 orbShade(int i, vec3 p, vec3 rd) {
  vec4 o = orb(i);
  vec3 n = (p - o.xyz) / o.w;
  vec3 base = glowCol(palLin(float(i) / 2.0 + 0.15)) * 0.75;
  vec3 l = normalize(LIGHT);
  float dif = 0.5 + 0.5 * dot(n, l);
  vec3 col = base * (0.18 + 0.82 * dif * dif);
  vec3 r = reflect(rd, n);
  col += vec3(1.0) * pow(max(dot(r, l), 0.0), 60.0) * 0.9;
  col += base * 0.6 * pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  return col * cardShadow(p);
}

vec3 backScene(vec3 ro, vec3 rd) {
  float tw = (WALL_Z - ro.z) / rd.z;
  float best = tw > 0.0 ? tw : 1e9;
  vec3 col = tw > 0.0 ? wallCol(ro + rd * tw) : toLinear(u_background);
  if (u_orbs) {
    for (int i = 0; i < 3; i++) {
      vec4 o = orb(i);
      vec2 h = iSphere(ro, rd, o.xyz, o.w);
      if (h.x > 0.0 && h.x < best) { best = h.x; col = orbShade(i, ro + rd * h.x, rd); }
    }
  }
  return col;
}

// Printed interface shapes: coverage 0..1 at card position q (card units), fp = pixel size.
float glyphs(int i, vec2 q, vec2 hs, float fp) {
  float a = 0.0;
  vec2 tl = vec2(-hs.x, hs.y);
  if (i == 0) {
    a = max(a, smoothstep(fp, -fp, length(q - tl - vec2(0.38, -0.36)) - 0.17));
    a = max(a, 0.8 * smoothstep(fp, -fp, sdRoundRect(q - tl - vec2(1.05, -0.28), vec2(0.42, 0.045), 0.045)));
    a = max(a, 0.5 * smoothstep(fp, -fp, sdRoundRect(q - tl - vec2(0.9, -0.44), vec2(0.27, 0.035), 0.035)));
    // a little chart line
    float x = q.x;
    float w = 0.2 * sin(x * 3.1 + 0.6 + loopAngle(0.05 * u_speed)) + 0.08 * sin(x * 7.3) - 0.3;
    float dl = abs(q.y - w) / sqrt(1.0 + pow(0.62 * cos(x * 3.1) + 0.58 * cos(x * 7.3), 2.0));
    float inside = step(abs(x), hs.x - 0.3);
    a = max(a, 0.9 * smoothstep(0.018 + fp, 0.018 - fp, dl) * inside);
    a = max(a, 0.18 * step(q.y, w) * step(-hs.y + 0.18, q.y) * inside);
  } else if (i == 1) {
    vec2 pill = q - vec2(hs.x - 0.45, 0.0);
    a = max(a, 0.6 * smoothstep(fp, -fp, sdRoundRect(pill, vec2(0.25, 0.13), 0.13)));
    a = max(a, smoothstep(fp, -fp, length(pill - vec2(0.12, 0.0)) - 0.1));
    a = max(a, 0.75 * smoothstep(fp, -fp, sdRoundRect(q - vec2(-hs.x + 0.6, 0.12), vec2(0.36, 0.05), 0.05)));
    a = max(a, 0.45 * smoothstep(fp, -fp, sdRoundRect(q - vec2(-hs.x + 0.5, -0.08), vec2(0.26, 0.04), 0.04)));
  } else {
    for (int k = 0; k < 3; k++) {
      float y = hs.y - 0.17 - float(k) * 0.24;
      a = max(a, 0.7 * smoothstep(fp, -fp, length(q - vec2(-hs.x + 0.2, y)) - 0.07));
      float len = 0.32 - 0.07 * float(k);
      a = max(a, 0.5 * smoothstep(fp, -fp, sdRoundRect(q - vec2(-hs.x + 0.42 + len, y), vec2(len, 0.035), 0.035)));
    }
  }
  return a;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float sway = 0.25 * sin(loopAngle(0.05 * u_speed));
  vec3 ro = vec3(sway, 0.15, 7.0);
  vec3 ta = vec3(-0.2, 0.0, 0.0);
  float zoom = 1.7;
  vec3 rd = cameraRay(uv, ro, ta, zoom);
  vec3 col = backScene(ro, rd);
  float pix = 1.0 / (u_resolution.y * zoom);

  // Cards from far to near.
  float th[3];
  for (int i = 0; i < 3; i++) th[i] = i < u_cards ? hitCard(i, ro, rd).x : -1.0;
  int order[3];
  order[0] = 0; order[1] = 1; order[2] = 2;
  for (int a = 0; a < 2; a++) for (int b = 0; b < 2; b++) {
    if (b >= 2 - a) break;
    if (th[order[b]] < th[order[b + 1]]) { int tmp = order[b]; order[b] = order[b + 1]; order[b + 1] = tmp; }
  }
  float behind = 0.0;
  float rot0 = hash21(fragCoord) * TAU;
  vec3 su = normalize(cross(rd, vec3(0.0, 1.0, 0.0)));
  vec3 sv = cross(su, rd);
  int samples = u_quality > 1.5 ? 20 : 12;
  for (int k = 0; k < 3; k++) {
    int i = order[k];
    if (th[i] <= 0.0) continue;
    vec3 h = hitCard(i, ro, rd);
    vec3 c; mat3 m; vec2 hs;
    cardPose(i, c, m, hs);
    float sd = sdRoundRect(h.yz, hs, 0.16);
    float fp = h.x * pix;
    float cover = smoothstep(fp, -fp, sd);
    if (cover <= 0.0) continue;
    vec3 P = ro + rd * h.x;
    vec3 N = cardNormal(i);
    if (dot(N, rd) > 0.0) N = -N;
    // Frost: average the scene behind over a disc of directions.
    vec3 blur = vec3(0.0);
    float spread = 0.09 * u_frost;
    for (int s = 0; s < 20; s++) {
      if (s >= samples) break;
      float fs = float(s);
      float r = sqrt((fs + 0.5) / float(samples)) * spread;
      float ang = fs * 2.39996 + rot0;
      vec3 d = normalize(rd + (cos(ang) * su + sin(ang) * sv) * r);
      blur += backScene(P + rd * 0.01, d);
    }
    blur /= float(samples);
    blur = mix(blur, col, behind * 0.55);     // other cards behind show through, softened
    vec2 nq = h.yz / hs.y;
    float sheen = smoothstep(-1.2, 1.4, dot(nq, normalize(vec2(-1.0, 1.0))));
    vec3 glass = blur * (1.0 - 0.25 * u_tint) + vec3(0.9, 0.92, 1.0) * (0.05 + 0.16 * u_tint) * (0.6 + 0.8 * sheen);
    glass += (hash21(fragCoord + 17.0) - 0.5) * 0.012 * u_frost;
    float fres = fresnel(N, rd, 0.04);
    glass += vec3(0.6) * fres * 0.5;
    // Rim: the bevel catches the light, more on the lit side.
    float rimW = 0.018 + fp;
    float rim = smoothstep(rimW, 0.0, abs(sd)) * (0.35 + 0.65 * sheen);
    glass += vec3(1.0) * rim * 0.65;
    if (u_interface) glass = mix(glass, vec3(1.0), glyphs(i, h.yz, hs, fp) * 0.55);
    col = mix(col, glass, cover);
    behind = max(behind, cover);
  }
  return finish(col, fragCoord);
}
`,
  }),
];
