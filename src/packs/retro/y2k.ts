import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Y2K: inflated chrome stickers (a four-point sparkle, a heart, a ring and little stars) and a
 * glossy aqua jelly button, floating over an icy pastel gradient. Each shape's outline is puffed
 * into a rounded surface whose normal reflects a bright chrome sky with a hard horizon.
 */
export const generators = [
  defineShader({
    id: 'retro.y2k',
    name: 'Y2K chrome stickers',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#2a3f9e', '#7fb2ff', '#c9b8ff', '#ffc4e8', '#eef4ff'], moods: ['soft', 'cool', 'vivid'] },
    params: {
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.6, max: 1.4, rand: [0.85, 1.15] },
      puff: { type: 'float', label: 'Puffiness', group: 'shape', hint: 'How rounded and inflated the chrome looks.', default: 0.6, min: 0.2, max: 1, rand: [0.45, 0.8] },
      button: { type: 'bool', label: 'Jelly button', group: 'shape', default: true, rand: 0.75 },
      tint: { type: 'float', label: 'Iridescence', group: 'color', hint: 'How much the chrome picks up the palette colours.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.55] },
      sparkle: { type: 'float', label: 'Sparkles', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.4, 1] },
      float: { type: 'float', label: 'Floating', group: 'motion', hint: 'How far the shapes bob up and down.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      background: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off to keep only the shapes, on a transparent ground.', default: true },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float px, ar;

float sdStar(vec2 p, float r, float m) {
  float an = PI / 4.0, en = PI / m;
  vec2 acs = vec2(cos(an), sin(an)), ecs = vec2(cos(en), sin(en));
  float bn = mod(atan(p.x, p.y), 2.0 * an) - an;
  p = length(p) * vec2(cos(bn), abs(sin(bn)));
  p -= r * acs;
  p += ecs * clamp(-dot(p, ecs), 0.0, r * acs.y / ecs.y);
  return length(p) * sign(p.x);
}
float dot2(vec2 v) { return dot(v, v); }
float sdHeart(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}

// Shape k at screen point p (centred, y down). Returns signed distance and the bevel width.
vec4 shapes[6];   // xy centre, z size, w kind
float shapeSD(int k, vec2 p) {
  vec4 s = shapes[k];
  vec2 q = p - s.xy;
  float spin = TAU * cyc(0.05 * u_speed) * u_phase * (mod(float(k), 2.0) < 0.5 ? 1.0 : -1.0);
  if (s.w < 0.5) {
    q = rot(0.15 * sin(spin) + 0.1 * float(k)) * q;
    return sdStar(q, s.z, 3.0);
  }
  if (s.w < 1.5) {
    q = rot(0.2 * sin(spin + 1.0)) * q;
    vec2 h = vec2(q.x, -q.y) / s.z + vec2(0.0, 0.52);
    return sdHeart(h * 1.05) * s.z;
  }
  return abs(length(q) - s.z * 0.72) - s.z * 0.26;
}

// The chrome's world: a pale sky, a white glare at the horizon, a dark band and a tinted ground.
vec3 chromeEnv(vec3 r, float glint, float ly) {
  float t = r.y * 0.9 - ly * 0.7 + 0.12 * sin(glint);
  vec3 col;
  if (t > 0.0) {
    col = mix(vec3(1.0), pal(0.55), smoothstep(0.0, 0.55, t));
    col = mix(col, pal(0.3), smoothstep(0.55, 1.0, t));
  } else {
    col = mix(pal(0.05) * 0.5, pal(0.7), smoothstep(0.02, 0.6, -t));
    col *= 0.35 + 0.65 * smoothstep(0.0, 0.08, -t);
  }
  return col;
}

vec3 shadeChrome(vec3 n, float ly, float glint) {
  vec3 r = vec3(2.0 * n.z * n.x, -2.0 * n.z * n.y, 2.0 * n.z * n.z - 1.0);   // y up
  vec3 col = chromeEnv(normalize(r + vec3(0.0, 0.0, 0.0001)), glint, ly);
  // Iridescent tint that follows the surface's slope.
  vec3 film = pal(0.5 + 0.5 * sin(PI * (1.2 * n.x - 0.8 * n.y) + 0.6 * sin(glint)));
  col = mix(col, col * film * 1.6, u_tint * (1.0 - n.z * 0.5));
  vec3 L = normalize(vec3(-0.5, 0.7, 0.6));
  col += vec3(1.0) * pow(max(dot(normalize(r), L), 0.0), 40.0) * 0.9;
  return col;
}

float sparkleAt(vec2 p, vec2 c, float r) {
  vec2 q = abs(p - c) / r;
  float star = max(0.0, 1.0 - (pow(q.x, 0.5) + pow(q.y, 0.5)));
  return star * star * 1.4 + 0.25 * exp(-length(p - c) / (r * 0.25));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  sortPalette();
  ar = u_resolution.x / u_resolution.y;
  px = 1.0 / u_resolution.y;
  vec2 p = (uv - 0.5) * vec2(ar, 1.0);
  float sz = u_size * min(1.0, ar / 1.25);
  float bobT = TAU * cyc(0.1 * u_speed) * u_phase;
  float glint = TAU * cyc(0.1 * u_speed) * u_phase;

  // Layout: a big sparkle, a heart, a ring and three small sparkles, nudged by the seed.
  float wx = min(ar * 0.5, 0.85);
  shapes[0] = vec4(-0.42 * wx + 0.05 * (rnd(1.0) - 0.5), -0.06, 0.28 * sz, 0.0);
  shapes[1] = vec4(0.36 * wx + 0.05 * (rnd(2.0) - 0.5), 0.02, 0.2 * sz, 1.0);
  shapes[2] = vec4(0.02 * wx + 0.06 * (rnd(3.0) - 0.5), -0.22, 0.085 * sz, 2.0);
  shapes[3] = vec4(0.78 * wx, -0.3 + 0.05 * rnd(4.0), 0.07 * sz, 0.0);
  shapes[4] = vec4(-0.8 * wx, 0.3 - 0.05 * rnd(5.0), 0.06 * sz, 0.0);
  shapes[5] = vec4(-0.05 * wx, 0.17, 0.05 * sz, 0.0);
  for (int k = 0; k < 6; k++) shapes[k].y += 0.025 * u_float * sin(bobT + float(k) * 1.9);

  vec4 acc = vec4(0.0);
  if (u_background) {
    float t = uv.y * 0.7 + uv.x * 0.3 + 0.12 * loopNoise(uv * 1.6 + seedShift(1.0), 0.6 * u_speed);
    vec3 bg = mix(pal(0.92), pal(0.62), smoothstep(0.0, 1.0, t));
    // Soft see-through bubbles.
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      vec2 c = vec2((rnd(10.0 + fi) - 0.5) * ar, rnd(20.0 + fi) - 0.5 + 0.03 * sin(bobT + fi));
      float r = 0.06 + 0.12 * rnd(30.0 + fi);
      float d = length(p - c) - r;
      bg = mix(bg, mix(bg, pal(0.98), 0.35), fillAA(d, px) * 0.6);
      bg += vec3(1.0) * 0.35 * exp(-abs(d) / (0.004)) * fillAA(d, 0.02);
    }
    acc = vec4(bg, 1.0);
  }

  // Soft shadows under the shapes.
  float shadow = 0.0;
  for (int k = 0; k < 6; k++) {
    float d = shapeSD(k, p - vec2(0.018, 0.03));
    shadow = max(shadow, exp(-max(d, 0.0) / 0.022) * (1.0 - smoothstep(-0.01, 0.03, d - 0.03)));
  }
  if (u_button) {
    vec2 bc = vec2(0.0, 0.33 + 0.012 * u_float * sin(bobT + 0.7));
    vec2 bh = vec2(0.2 * sz, 0.045 * sz);
    float d = sdRoundRect(p - bc - vec2(0.012, 0.025), bh, bh.y);
    shadow = max(shadow, exp(-max(d, 0.0) / 0.02));
  }
  acc.rgb *= 1.0 - 0.28 * shadow;
  acc.a = max(acc.a, 0.28 * shadow);

  // Chrome shapes, back to front.
  for (int k = 0; k < 6; k++) {
    float d = shapeSD(k, p);
    if (d > 2.0 * px) continue;
    float e = 0.0015;
    vec2 g = vec2(shapeSD(k, p + vec2(e, 0.0)) - shapeSD(k, p - vec2(e, 0.0)), shapeSD(k, p + vec2(0.0, e)) - shapeSD(k, p - vec2(0.0, e)));
    g = g / max(length(g), 1e-5);
    float b = shapes[k].z * (shapes[k].w > 1.5 ? 0.26 : 0.5) * u_puff;
    float x = clamp(-d / b, 0.0, 1.0);
    float slope = min((1.0 - x) / sqrt(max(1.0 - (1.0 - x) * (1.0 - x), 1e-4)), 7.0);
    vec3 n = normalize(vec3(g * slope, 1.0));
    vec3 col = shadeChrome(n, (p.y - shapes[k].y) / shapes[k].z, glint + float(k));
    // A thin dark keyline holds the edge.
    col *= 0.55 + 0.45 * smoothstep(0.0, 2.5 * px, -d);
    acc = mix(acc, vec4(col, 1.0), fillAA(d, px));
  }

  // The aqua jelly button: tinted, lit from inside, with a glossy highlight on top.
  if (u_button) {
    vec2 bc = vec2(0.0, 0.33 + 0.012 * u_float * sin(bobT + 0.7));
    vec2 bh = vec2(0.2 * sz, 0.045 * sz);
    vec2 q = p - bc;
    float d = sdRoundRect(q, bh, bh.y);
    float v = clamp((q.y + bh.y) / (2.0 * bh.y), 0.0, 1.0);
    vec3 jelly = mix(pal(0.12), pal(0.5), smoothstep(0.1, 1.0, v));
    jelly += pal(0.75) * 0.45 * exp(-pow((v - 0.95) * 4.0, 2.0));
    float hl = fillAA(sdRoundRect(q - vec2(0.0, -bh.y * 0.48), vec2(bh.x - bh.y * 0.45, bh.y * 0.38), bh.y * 0.38), px);
    jelly = mix(jelly, vec3(1.0), hl * mix(0.85, 0.15, clamp((q.y + bh.y * 0.86) / (bh.y * 0.76), 0.0, 1.0)));
    jelly *= 0.7 + 0.3 * smoothstep(0.0, 3.0 * px, -d);
    // Three little dots, like a busy indicator, pulsing in turn.
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float pulse = 0.5 + 0.5 * sin(TAU * cyc(0.3 * u_speed) * u_phase - fi * 1.3);
      float dd = length(q - vec2((fi - 1.0) * bh.y * 1.1, bh.y * 0.15)) - bh.y * (0.18 + 0.06 * pulse);
      jelly = mix(jelly, vec3(1.0), fillAA(dd, px) * (0.55 + 0.45 * pulse));
    }
    acc = mix(acc, vec4(jelly, 1.0), fillAA(d, px));
  }

  // Twinkling sparkles.
  float spark = 0.0;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    vec2 c = vec2((rnd(40.0 + fi) - 0.5) * ar * 0.95, rnd(50.0 + fi) * 0.9 - 0.45);
    float tw = pow(0.5 + 0.5 * sin(TAU * fract(u_phase * cyc((0.2 + 0.2 * rnd(60.0 + fi)) * step(0.0001, u_speed))) + fi * 2.1), 3.0);
    spark += sparkleAt(p, c, (0.02 + 0.03 * rnd(70.0 + fi)) * (0.3 + 0.7 * tw)) * tw;
  }
  spark *= u_sparkle;
  acc.rgb += vec3(1.0) * spark;
  acc.a = clamp(acc.a + spark * (1.0 - acc.a), 0.0, 1.0);
  vec3 col = rolloff(acc.rgb / max(acc.a, 1e-4));
  return vec4(clamp(col, 0.0, 1.0), clamp(acc.a, 0.0, 1.0));
}
`,
  }),
];
