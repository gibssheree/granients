import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Grunge design: a dirty, layered collage. Stained card, torn newsprint scraps and masking tape
 * under a big stamped word whose ink is eroded and printed twice off-register, with splatters,
 * a coffee ring, dust and film scratches. It flickers like a worn projection, a few frames a second.
 */
export const generators = [
  defineShader({
    id: 'retro.grunge',
    name: 'Grunge collage',
    palette: { mode: 'discrete', min: 3, max: 5, default: ['#e6dcc3', '#1c1a17', '#8f3a1f', '#5e6b4c'], moods: ['warm', 'dark', 'mono', 'cool'] },
    params: {
      text: { type: 'text', label: 'Word', group: 'shape', default: 'DIRTY', maxLength: 12, rand: ['DIRTY', 'STATIC', 'FEEDBACK', 'RUST', 'NOISE', 'FADED', 'SCRATCH', 'BLEACH'] },
      wear: { type: 'float', label: 'Wear', group: 'texture', hint: 'How eroded the ink and stained the paper are.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      tilt: { type: 'angle', label: 'Word tilt', group: 'shape', default: -4, rand: [-8, 4] },
      scraps: { type: 'int', label: 'Torn scraps', group: 'shape', default: 3, min: 0, max: 5, rand: [2, 4] },
      splatter: { type: 'float', label: 'Splatter', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.3, 0.8] },
      flicker: { type: 'float', label: 'Flicker', group: 'motion', hint: 'Film flicker, gate weave and jumping scratches.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.8] },
      fps: { type: 'float', label: 'Frame rate', group: 'motion', default: 8, min: 0, max: 24, rand: [6, 12] },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'DIRTY'), size: 0.3, weight: 900, fitWidth: 0.82, y: 0.52, letterSpacing: -0.02 }),
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float ar, px;

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  sortPalette();
  ar = u_resolution.x / u_resolution.y;
  px = 1.0 / u_resolution.y;
  vec3 paper = sp_cols[sp_n - 1];
  vec3 ink = sp_cols[0];
  // The most colourful of the middle colours is the second ink; the next one tints the scraps.
  vec3 rust = sp_cols[min(1, sp_n - 1)], olive = sp_cols[min(2, sp_n - 1)];
  float best = -1.0;
  for (int i = 1; i < 12; i++) {
    if (i >= sp_n - 1) break;
    vec3 c = sp_cols[i];
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    if (sat > best) { best = sat; olive = rust; rust = c; }
  }
  float frames = cyc(u_fps);
  float stp = frames > 0.0 ? mod(floor(u_phase * frames), frames) : 0.0;
  float fl = u_flicker;
  // Gate weave: the whole picture shifts a hair each frame.
  vec2 weave = (vec2(hash11(stp * 3.0 + 1.0), hash11(stp * 5.0 + 2.0)) - 0.5) * 0.004 * fl;
  vec2 p = uv * vec2(ar, 1.0) + weave;
  vec2 q = fragCoord / u_unit;
  vec2 so = seedShift(1.0);

  // Stained card.
  float mott = fbm(vec3(p * 3.0 + so, 1.0), 4);
  vec3 col = paper * (0.92 + 0.1 * mott);
  float stain = smoothstep(0.1, 0.55, fbm(vec3(p * 1.6 + so * 1.3, 2.0), 4));
  col = mix(col, col * mix(vec3(1.0), rust * 1.4 + 0.25, 0.6), stain * 0.35 * u_wear);
  col *= 1.0 - 0.06 * (vnoise(q / 1.4 + so) - 0.5);

  // Torn newsprint scraps with columns of tiny print.
  for (int i = 0; i < 5; i++) {
    if (i >= u_scraps) break;
    float fi = float(i);
    vec2 c = vec2(rnd(fi + 1.0) * ar, 0.15 + 0.7 * rnd(fi + 11.0));
    vec2 hs = vec2(0.14 + 0.12 * rnd(fi + 21.0), 0.1 + 0.08 * rnd(fi + 31.0));
    vec2 l = rot(rnd(fi + 41.0) * 0.9 - 0.45) * (p - c);
    float tear = 0.012 * fbm(vec3(l * 22.0, fi), 3);
    float d = sdBox(l, hs) + tear;
    float cover = fillAA(d, px);
    vec3 sc = mix(paper * 1.06, olive * 1.3 + 0.2, 0.25 * mod(fi, 2.0));
    vec2 cl = l / vec2(0.06, 0.012);
    float printLine = step(0.45, fract(cl.y)) * step(0.12, fract(cl.x)) * step(0.3, hash21(floor(cl) + fi * 17.0));
    sc = mix(sc, ink, printLine * 0.55 * step(abs(l.x), hs.x - 0.02) * step(abs(l.y), hs.y - 0.02));
    col = mix(col * (1.0 - 0.25 * fillAA(d - 0.008, 0.01)), sc, cover);
    // A strip of tape across one corner.
    vec2 tc = c + rot(rnd(fi + 41.0) * 0.9 - 0.45) * vec2(hs.x, -hs.y) * 0.9;
    vec2 tl = rot(0.7 + rnd(fi + 51.0)) * (p - tc);
    float td = sdBox(tl, vec2(0.07, 0.022)) + 0.004 * (hash11(floor(tl.x * 400.0) + fi) - 0.5) * step(0.06, abs(tl.x));
    col = mix(col, mix(col, vec3(0.93, 0.88, 0.74), 0.75), fillAA(td, px) * 0.8);
  }

  // A coffee ring.
  vec2 rc = vec2(rnd(61.0) * ar, rnd(62.0));
  float rr = length(p - rc) - 0.11;
  float ring = exp(-abs(rr) / 0.006) * (0.5 + 0.5 * vnoise(vec2(atan(p.y - rc.y, p.x - rc.x) * 4.0, 1.0)));
  col *= 1.0 - 0.3 * ring * u_wear * (rust + 0.4);

  // The stamped word, printed twice: a rust copy off-register, then black, both eroded.
  vec2 c0 = vec2(0.5 * ar, 0.52);
  vec2 lp = rot(u_tilt) * (p - weave - c0) + c0;
  vec2 tuv = lp / vec2(ar, 1.0);
  float erode = fbm(vec3(q / 22.0 + so, stp * 0.0), 3) * 0.6 + (vnoise(q / 2.2 + so) - 0.5) * 0.7;
  float t2 = textAt(u_word, tuv + vec2(0.012, -0.008));
  float ink2 = t2 * smoothstep(0.05, 0.35, erode + 0.45 - 0.5 * u_wear);
  col = mix(col, col * (rust * 0.9 + 0.1), ink2 * 0.85);
  float t1 = textAt(u_word, tuv);
  float breathe = 0.04 * (hash11(stp + 9.0) - 0.5) * fl;
  float ink1 = t1 * smoothstep(0.0, 0.3, erode + 0.6 - 0.55 * u_wear + breathe);
  col = mix(col, ink * 1.1, ink1 * 0.95);

  // Splatters with droplets.
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 c = vec2(rnd(fi + 70.0) * ar, rnd(fi + 80.0));
    float r = (0.025 + 0.05 * rnd(fi + 90.0)) * u_splatter;
    vec2 d = p - c;
    float a = atan(d.y, d.x);
    float edge = r * (1.0 + 0.55 * fbm(vec3(cos(a) * 1.6 + fi * 3.0, sin(a) * 1.6, fi), 4) + 0.35 * pow(max(fbm(vec3(cos(a) * 5.0, sin(a) * 5.0, fi + 9.0), 2), 0.0), 2.0) * 3.0);
    float blob = fillAA(length(d) - edge, px);
    for (int j = 0; j < 6; j++) {
      float fj = float(j);
      float aa = hash11(fi * 13.0 + fj + seedInt()) * TAU;
      float dist = r * (1.6 + 1.6 * hash11(fi * 7.0 + fj * 3.0 + seedInt()));
      blob = max(blob, fillAA(length(d - vec2(cos(aa), sin(aa)) * dist) - r * 0.12 * hash11(fj + fi * 5.0), px));
    }
    col = mix(col, i == 0 ? rust * 0.8 : ink, blob * 0.9 * step(0.001, u_splatter));
  }

  // Film dust and scratches that jump every frame, and a flickering exposure.
  float dust = step(0.9985 - 0.002 * fl, hash21(floor(fragCoord / max(u_unit * 2.0, 1.0)) + stp * 7.0));
  col = mix(col, ink, dust * 0.8);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float x = hash11(stp * 11.0 + fi * 3.0 + seedInt()) * ar;
    float on = step(0.45, hash11(stp * 17.0 + fi));
    float w = abs(p.x - x - 0.01 * sin(p.y * 9.0 + fi)) - 0.0012;
    col = mix(col, vec3(1.0), on * fl * 0.5 * fillAA(w, px));
  }
  col *= 1.0 - 0.08 * fl * hash11(stp * 2.0 + 77.0);
  // Burnt, darker edges.
  vec2 e = uv - 0.5;
  col *= 1.0 - 0.45 * smoothstep(0.25, 0.75, dot(e, e) * 1.6 + 0.1 * mott);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),
];
