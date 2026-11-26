import { defineShader } from '@/engine/shader';
import { OPTICS } from './common';

/**
 * A beam of white light through a glass prism, traced ray by ray. Each colour bends by Snell's law
 * with its own refractive index (violet most, red least), so the beam leaves as a fan of spectral
 * colour. Rays that meet a face too steeply are reflected back inside, as in real glass.
 */
const prism = defineShader({
  id: 'optical.prism',
  name: 'Prism',
  params: {
    ground: { type: 'color', label: 'Background', group: 'color', default: '#05060b' },
    glass: { type: 'color', label: 'Glass tint', group: 'color', default: '#b9d8ee' },
    size: { type: 'float', label: 'Prism size', group: 'shape', default: 0.27, min: 0.12, max: 0.4, rand: [0.22, 0.31] },
    tilt: { type: 'angle', label: 'Prism tilt', group: 'shape', default: 0, rand: [-8, 8] },
    beam: { type: 'angle', label: 'Beam angle', group: 'shape', hint: 'How steeply the beam climbs toward the prism.', default: 14, rand: [9, 20] },
    entry: { type: 'float', label: 'Entry point', group: 'shape', hint: 'Where along the face the beam goes in.', default: 0.55, min: 0.25, max: 0.8, rand: [0.45, 0.65] },
    bend: { type: 'float', label: 'Glass strength', group: 'distort', hint: 'How strongly the glass bends light.', default: 1.5, min: 1.3, max: 1.75, rand: [1.46, 1.56] },
    spread: { type: 'float', label: 'Colour spread', group: 'distort', hint: 'How differently the glass bends each colour. Real glass is near the low end.', default: 0.6, min: 0.05, max: 1, rand: [0.45, 0.8] },
    width: { type: 'float', label: 'Beam width', group: 'light', default: 5, min: 1.5, max: 16, rand: [4, 7.5] },
    glow: { type: 'float', label: 'Brightness', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.85, 1.25] },
    speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'The prism rocks gently, so the fan swings and stretches.', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

struct PrismRay {
  vec2 d1; vec2 x1; float t1;     // inside the glass: direction, where it meets a face, how far that is
  vec2 d2; bool leaves;           // refracted out of that face (unless it is reflected back in)
  vec2 dr; vec2 x2; float tr;     // the part reflected back inside
  vec2 d3; bool leaves2;          // and refracted out of the next face
};

// How far a ray inside the prism travels before it meets a face. 'c' is the centre and 'inr' the
// distance from it to each face; n0..n2 are the outward face directions.
float prismExit(vec2 o, vec2 d, vec2 c, float inr, vec2 n0, vec2 n1, vec2 n2, out vec2 nrm) {
  float best = 1e9;
  nrm = n0;
  float dn = dot(d, n0);
  if (dn > 1e-4) { float t = (inr - dot(o - c, n0)) / dn; if (t < best) { best = t; nrm = n0; } }
  dn = dot(d, n1);
  if (dn > 1e-4) { float t = (inr - dot(o - c, n1)) / dn; if (t < best) { best = t; nrm = n1; } }
  dn = dot(d, n2);
  if (dn > 1e-4) { float t = (inr - dot(o - c, n2)) / dn; if (t < best) { best = t; nrm = n2; } }
  return best;
}

PrismRay tracePrism(vec2 entry, vec2 d0, float ior, vec2 c, float inr, vec2 n0, vec2 n1, vec2 n2) {
  PrismRay r;
  vec2 na, nb;
  r.d1 = refract(d0, n2, 1.0 / ior);
  r.t1 = prismExit(entry, r.d1, c, inr, n0, n1, n2, na);
  r.x1 = entry + r.d1 * r.t1;
  r.d2 = refract(r.d1, -na, ior);
  r.leaves = dot(r.d2, r.d2) > 0.5;
  r.dr = reflect(r.d1, na);
  r.tr = prismExit(r.x1, r.dr, c, inr, n0, n1, n2, nb);
  r.x2 = r.x1 + r.dr * r.tr;
  r.d3 = refract(r.dr, -nb, ior);
  r.leaves2 = dot(r.d3, r.d3) > 0.5;
  return r;
}

// Light at p from one coloured ray of the bundle, running from 'a' along 'd' for 'len'.
// 'gap0' is how far the next colour's ray is at the start and 'spacing' how fast they part, so
// neighbouring rays are drawn just wide enough to blend into one smooth fan.
float fanGlow(vec2 p, vec2 a, vec2 d, float len, float w0, float gap0, float spacing, float count) {
  float s = clamp(dot(p - a, d), 0.0, len);
  vec2 off = p - a - d * s;
  float gap = gap0 + s * spacing;
  float w2 = w0 * w0 + 1.4 * gap * gap;
  float overlap = inversesqrt(1.0 / (count * count) + gap * gap / (PI * w2));
  float fade = pow(w0 / (w0 + gap * count), 0.35);
  return exp(-dot(off, off) / w2) * fade * count / overlap;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  float px = 1.0 / u_resolution.y;
  float tau = TAU * cyc(0.05 * u_speed) * u_phase;
  float turn = u_tilt + radians(8.0) * sin(tau);

  // An equilateral prism, point up.
  vec2 c = vec2(-0.02 * asp.x, 0.04);
  float S = u_size * min(1.0, asp.x);
  float inr = 0.5 * S;
  vec2 n0 = vec2(cos(turn - 0.5235988), sin(turn - 0.5235988));   // right face
  vec2 n1 = vec2(cos(turn + 1.5707963), sin(turn + 1.5707963));   // base
  vec2 n2 = vec2(cos(turn + 3.6651914), sin(turn + 3.6651914));   // left face
  vec2 apex = c + S * vec2(cos(turn - 1.5707963), sin(turn - 1.5707963));
  vec2 left = c + S * vec2(cos(turn + 2.6179939), sin(turn + 2.6179939));
  vec2 entry = mix(left, apex, u_entry);
  vec2 d0 = vec2(cos(u_beam), -sin(u_beam));
  float w0 = max(u_width * u_unit / u_resolution.y, 0.6 * px);

  // How wide the fan opens, from the two ends of the spectrum.
  float dn = 0.15 * u_spread;
  PrismRay violet = tracePrism(entry, d0, u_bend + dn, c, inr, n0, n1, n2);
  PrismRay red = tracePrism(entry, d0, u_bend - dn, c, inr, n0, n1, n2);
  const int K = 36;
  float count = float(K);
  float spreadIn = acos(clamp(dot(violet.d1, red.d1), -1.0, 1.0)) / (count - 1.0);
  float spreadOut = max(acos(clamp(dot(violet.d2, red.d2), -1.0, 1.0)), 0.02) / (count - 1.0);
  float spreadOut2 = max(acos(clamp(dot(violet.d3, red.d3), -1.0, 1.0)), 0.02) / (count - 1.0);

  vec3 light = vec3(0.0), norm = vec3(0.0);
  for (int i = 0; i < K; i++) {
    float t = (float(i) + 0.5) / count;
    PrismRay r = tracePrism(entry, d0, u_bend + dn * (1.0 - 2.0 * t), c, inr, n0, n1, n2);
    float g = fanGlow(p, entry, r.d1, r.t1, w0, 0.0, spreadIn, count);
    float gapAtFace = r.t1 * spreadIn;
    // Most light leaves through the far face; a little is always reflected back inside. Past the
    // critical angle all of it is.
    float kept = r.leaves ? 0.07 : 1.0;
    if (r.leaves) g += fanGlow(p, r.x1, r.d2, 9.0, w0, gapAtFace, spreadOut, count);
    g += kept * fanGlow(p, r.x1, r.dr, r.tr, w0, gapAtFace, spreadIn, count);
    if (r.leaves2) g += kept * fanGlow(p, r.x2, r.d3, 9.0, w0, gapAtFace + r.tr * spreadIn, spreadOut2, count);
    vec3 w = spectrum(t);
    light += w * g;
    norm += w;
  }
  light /= norm;

  // The white beam coming in, and its faint reflection off the first face.
  float sIn = min(dot(p - entry, d0), 0.0);
  vec2 offIn = p - entry - d0 * sIn;
  float dIn = dot(offIn, offIn);
  light += vec3(1.0) * (exp(-dIn / (w0 * w0)) + 0.05 * exp(-dIn / (40.0 * w0 * w0)));
  vec2 dRef = reflect(d0, n2);
  float sRef = max(dot(p - entry, dRef), 0.0);
  vec2 offRef = p - entry - dRef * sRef;
  light += vec3(0.06) * exp(-dot(offRef, offRef) / (w0 * w0));

  // The glass itself: a faint body, brighter edges.
  vec2 q = p - c;
  float sd = max(dot(q, n0), max(dot(q, n1), dot(q, n2))) - inr;
  float inside = edgeAA(sd, px);
  vec3 tint = toLinear(u_glass);
  float lineW = 1.4 * u_unit / u_resolution.y;
  vec3 col = toLinear(u_ground) * (1.0 - 0.5 * dot(p, p));
  col += tint * inside * (0.035 + 0.06 * smoothstep(-S, S, q.x - q.y));
  col += tint * 0.5 * edgeAA(abs(sd) - 0.5 * lineW, px);
  col += tint * 0.12 * inside * edgeAA(abs(sd + 0.045 * S) - 0.3 * lineW, px);

  col += softLight(light * u_glow * 1.15, 1.2);
  // A grain of noise smaller than one colour step hides banding in the dark gradients.
  return vec4(toSrgb(col) + (hash21(fragCoord) - 0.5) / 255.0, 1.0);
}
`,
});

/**
 * A glass ball or rod lying over a printed pattern. Every view ray is refracted on the way into the
 * glass and again on the way out (Snell's law on a sphere or cylinder), so the pattern behind is
 * turned over, squeezed toward the rim and fringed with colour. The shadow and the bright patch of
 * gathered light beside the glass are drawn by hand.
 */
const glass = defineShader({
  id: 'optical.glass',
  name: 'Refracting glass',
  palette: { mode: 'discrete', min: 2, max: 5, default: ['#f6efe0', '#1d3557', '#e76f51', '#2a9d8f', '#e9c46a'] },
  params: {
    shape: {
      type: 'select',
      label: 'Glass form',
      group: 'shape',
      default: 'ball',
      animatable: false,
      options: [
        { value: 'ball', label: 'Glass ball' },
        { value: 'rod', label: 'Glass rod' },
      ],
      rand: ['ball', 'ball', 'rod'],
    },
    count: { type: 'int', label: 'How many', group: 'shape', default: 1, min: 1, max: 3, rand: [1, 3], animatable: false },
    size: { type: 'float', label: 'Size', group: 'shape', default: 0.3, min: 0.1, max: 0.45, rand: [0.22, 0.34] },
    bend: { type: 'float', label: 'Bending', group: 'distort', hint: 'How strongly the glass bends light. Water is about 1.33, glass 1.5, diamond 2.4.', default: 1.5, min: 1.1, max: 2.4, rand: [1.35, 1.75] },
    lift: { type: 'float', label: 'Height above the pattern', group: 'distort', hint: 'Close to the surface the glass magnifies; lifted up, it turns the picture over.', default: 2.8, min: 1, max: 5, rand: [2.4, 3.6] },
    fringe: { type: 'float', label: 'Colour fringing', group: 'distort', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    pattern: {
      type: 'select',
      label: 'Pattern behind',
      group: 'texture',
      default: 'stripes',
      animatable: false,
      options: [
        { value: 'stripes', label: 'Stripes' },
        { value: 'checks', label: 'Checks' },
        { value: 'dots', label: 'Dots' },
        { value: 'grid', label: 'Grid' },
      ],
      rand: ['stripes', 'checks', 'dots', 'grid'],
    },
    scale: { type: 'float', label: 'Pattern size', group: 'texture', default: 46, min: 16, max: 140, rand: [36, 62] },
    angle: { type: 'angle', label: 'Pattern angle', group: 'texture', default: 35, rand: [0, 180] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

// The printed pattern, in linear light. q is in artwork units and w is the size of a pixel there.
vec3 glassPattern(vec2 q, float w) {
  q = rot(-u_angle) * q / u_scale;
  w /= u_scale;
  vec3 a = palLin(0.0), b = palLin(1.0);
  if (u_pattern == 0) return bandsAA(q.x, w);
  if (u_pattern == 1) {
    float cx = 2.0 * stripeAA(q.x * 0.5 + 0.25, 0.5, w * 0.5) - 1.0;
    float cy = 2.0 * stripeAA(q.y * 0.5 + 0.25, 0.5, w * 0.5) - 1.0;
    return mix(a, b, 0.5 + 0.5 * cx * cy);
  }
  if (u_pattern == 2) {
    float row = floor(q.y + 0.5);
    vec2 g = vec2(q.x + 0.5 * mod(row, 2.0), q.y);
    vec2 f = fract(g + 0.5) - 0.5;
    vec3 ink = palLin(1.0 + mod(row + floor(g.x + 0.5), float(max(u_colorCount - 1, 1))));
    float cov = mix(edgeAA(length(f) - 0.3, w), 0.283, smoothstep(0.3, 1.0, w));
    return mix(a, ink, cov);
  }
  return mix(a, b, max(stripeAA(q.x, 0.14, w), stripeAA(q.y, 0.14, w)));
}

// Where a view ray that enters a glass ball at q (-1..1 across it) lands on the surface behind,
// 'depth' ball-radii below the ball's centre. A rod is the same with q measured across it only.
vec2 throughGlass(vec2 q, float ior, float depth) {
  float z = sqrt(max(1.0 - dot(q, q), 0.0));
  vec3 n = vec3(q, z);
  vec3 t1 = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / ior);
  vec3 back = n + t1 * (-2.0 * dot(n, t1));
  vec3 t2 = refract(t1, -back, ior);
  return back.xy + t2.xy * ((back.z + depth) / max(-t2.z, 0.02));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  float px = 1.0 / u_resolution.y;
  float toUnits = u_resolution.y / u_unit;
  float tau = TAU * cyc(0.05 * u_speed) * u_phase;
  float seed = floor(u_seed);
  float n = float(u_count);
  vec2 away = normalize(vec2(0.62, 0.78));        // the light comes from the upper left
  float fit = min(1.0, asp.x);

  float cover = 0.0, shadow = 0.0, caustic = 0.0, R = 1.0;
  vec2 q = vec2(0.0);
  for (int i = 0; i < 3; i++) {
    if (i >= u_count) break;
    float f = float(i);
    float h = hash11(seed * 5.0 + f * 19.0 + 2.0);
    float r = u_size * fit * (1.0 - 0.2 * f);
    if (u_shape == 0) {
      float a0 = TAU * (f / n + hash11(seed + 9.0));
      vec2 c = (n > 1.5 ? 0.27 : 0.0) * vec2(cos(a0) * mix(1.0, asp.x, 0.7), sin(a0)) * fit
             + vec2(0.17 * asp.x * sin(tau + TAU * h), 0.1 * sin(2.0 * tau + 4.0 * h + 1.0)) / n;
      vec2 d = (p - c) / r;
      float len = length(d);
      float inside = edgeAA(len - 1.0, px / r);
      float ds = length(d - away * 0.7);
      shadow = max(shadow * (1.0 - inside), (1.0 - inside) * (1.0 - smoothstep(0.55, 1.2, ds)));
      vec2 dc = d - away * 0.8;
      float arc = gauss((length(dc) - 0.52) / 0.07) * smoothstep(0.25, 0.95, dot(normalize(dc + 1e-5), away));
      caustic = caustic * (1.0 - inside) + (1.0 - inside) * (arc + 0.8 * gauss(length(d - away * 1.22) / 0.16));
      if (inside > 0.0) { cover = inside; q = d; R = r; }
    } else {
      float lean = radians(14.0 + 50.0 * (hash11(seed + 4.0) - 0.5));
      vec2 across = vec2(cos(lean), sin(lean));
      float side = dot(across, away) < 0.0 ? -1.0 : 1.0;
      float x0 = (f - 0.5 * (n - 1.0)) * 0.62 * asp.x / n * 1.6 + 0.12 * asp.x * sin(tau + TAU * h) / n;
      r *= 0.6;
      float x = (dot(p, across) - x0) / r;
      float inside = edgeAA(abs(x) - 1.0, px / r);
      float xs = x * side;
      shadow = max(shadow * (1.0 - inside), (1.0 - inside) * (1.0 - smoothstep(0.4, 1.0, abs(xs - 0.75))));
      caustic = caustic * (1.0 - inside) + (1.0 - inside) * gauss((xs - 1.32) / 0.09);
      if (inside > 0.0) { cover = inside; q = across * x; R = r; }
    }
  }

  // The surface: pattern, shadow, and the bright patch of light the glass gathers.
  vec2 P = p * toUnits;
  vec3 ground = glassPattern(P, toUnits * px);
  ground *= 1.0 - 0.42 * shadow;
  ground = ground * (1.0 + 1.4 * caustic) + vec3(0.22) * caustic;
  ground *= 1.0 - 0.18 * dot(p, p);
  vec3 col = ground;

  // Red, green and blue bend by slightly different amounts. (Worked out for every pixel, so the
  // pixel footprint behind the glass can be measured.)
  float df = 0.05 * u_fringe;
  vec2 hr = (p + R * (throughGlass(q, u_bend - df, u_lift) - q)) * toUnits;
  vec2 hg = (p + R * (throughGlass(q, u_bend, u_lift) - q)) * toUnits;
  vec2 hb = (p + R * (throughGlass(q, u_bend + df, u_lift) - q)) * toUnits;
  float w = clamp(max(fwidth(hg.x), fwidth(hg.y)), toUnits * px, 4.0 * u_scale);
  if (cover > 0.0) {
    vec3 seen = vec3(glassPattern(hr, w).r, glassPattern(hg, w).g, glassPattern(hb, w).b);

    float z = sqrt(max(1.0 - dot(q, q), 0.0));
    float rim = 1.0 - z;
    vec3 nrm = vec3(q, z);
    seen *= 0.94 - 0.5 * rim * rim;
    // Sky reflected in the rim, light gathered on the far side, and the lamp itself.
    seen += vec3(0.5) * pow(rim, 4.0);
    seen += vec3(0.22) * smoothstep(0.2, 1.0, dot(q, away)) * rim;
    vec3 hv = normalize(vec3(-away * 0.72, 1.0));
    float gl = max(dot(nrm, hv), 0.0);
    seen += vec3(1.0) * (pow(gl, 180.0) * 1.1 + pow(gl, 14.0) * 0.1);
    col = mix(col, seen, cover);
  }
  return vec4(toSrgb(col), 1.0);
}
`,
});

/**
 * Abstract light fields: broad sheets of coloured light crossing a dark room. Each beam has one
 * crisp edge and one long soft fall-off, is uneven along its length like light through haze, and
 * adds to the others where they overlap.
 */
const lightField = defineShader({
  id: 'optical.lightField',
  name: 'Light field',
  palette: { mode: 'ramp', min: 2, max: 8, default: ['#ff4d8d', '#ff9f43', '#ffe66d', '#35d0ba', '#4d7cff'], moods: ['vivid', 'soft', 'warm', 'cool'] },
  params: {
    ground: { type: 'color', label: 'Darkness', group: 'color', default: '#07060d' },
    beams: { type: 'int', label: 'Beams', group: 'shape', default: 5, min: 1, max: 8, rand: [4, 7], animatable: false },
    angle: { type: 'angle', label: 'Direction', group: 'shape', default: 62, rand: [0, 180] },
    fan: { type: 'float', label: 'Fan', group: 'shape', hint: 'How far the beams splay away from one direction, so that they cross.', default: 0.5, min: 0, max: 1.2, rand: [0.3, 0.7] },
    width: { type: 'float', label: 'Width', group: 'shape', default: 0.17, min: 0.04, max: 0.6, rand: [0.12, 0.24] },
    softness: { type: 'float', label: 'Softness', group: 'light', hint: 'Low values give each beam a crisp edge; high values dissolve it into a veil.', default: 0.32, min: 0, max: 1, rand: [0.15, 0.55] },
    haze: { type: 'float', label: 'Haze', group: 'texture', hint: 'Unevenness along the beams, like light through mist.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
    intensity: { type: 'float', label: 'Intensity', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.85, 1.25] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  float seed = floor(u_seed);
  float travel = 0.035 * u_speed * u_duration;
  float n = float(u_beams);
  float span = 0.5 * length(asp);
  vec3 light = vec3(0.0);

  for (int i = 0; i < 8; i++) {
    if (i >= u_beams) break;
    float f = float(i);
    float h1 = hash11(seed * 3.0 + f * 17.0 + 1.0);
    float h2 = hash11(seed * 5.0 + f * 29.0 + 2.0);
    float h3 = hash11(seed * 7.0 + f * 41.0 + 3.0);
    float sway = sin(TAU * cyc(0.05 * u_speed) * u_phase + TAU * h2);
    // Beams lean alternately one way and the other, so they cross.
    float lean = (mod(f, 2.0) < 0.5 ? 1.0 : -1.0) * (0.3 + 0.7 * h1);
    float ang = u_angle + lean * u_fan + 0.08 * sway;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 across = vec2(-dir.y, dir.x);
    // Beams are spread evenly across the picture, then nudged, so they never bunch up.
    float off = ((f + 0.5 + 0.7 * (h2 - 0.5)) / n - 0.5) * 1.7 * span
              + 0.07 * sin(TAU * cyc(0.05 * u_speed) * u_phase * (mod(f, 2.0) < 0.5 ? 1.0 : -1.0) + TAU * h3);
    float d = (dot(p, across) - off) * (h1 < 0.5 ? 1.0 : -1.0);
    float along = dot(p, dir) * (h3 < 0.5 ? 1.0 : -1.0);
    // Some are narrow, hard-edged beams and some broad soft veils.
    float w = u_width * (0.45 + 1.5 * h3 * h3);
    float crisp = w * mix(0.025, 0.7, clamp(u_softness + 0.5 * (h2 - 0.5), 0.0, 1.0));
    // One crisp edge, one long fall-off.
    float sheet = d > 0.0 ? exp(-d / w) : exp(-d * d / (crisp * crisp));
    float core = 0.7 * exp(-d * d / (0.35 * crisp * crisp + 0.00003)) * (1.0 - u_softness);
    float veil = 1.0 - u_haze * (0.5 - 0.62 * loopNoise(vec2(along * 1.6 + 9.0 * h2, d * 2.2 + 5.0 * f) + u_seed * 0.13, travel));
    float reach = mix(1.0, smoothstep(-1.1 * span, 0.7 * span, along), 0.75);
    vec3 tone = toLinear(ramp(fract((f + 0.5) / n + 0.2 * (h2 - 0.5))));
    tone = max(vibrance(tone, 1.25), 0.0);
    light += tone * (sheet + core) * max(veil, 0.0) * reach;
  }
  light *= u_intensity * 2.3 / sqrt(n);

  vec3 col = toLinear(u_ground) * (1.0 - 0.4 * dot(p, p)) + softLight(light, 1.1);
  // A grain of noise smaller than one colour step hides banding in the soft gradients.
  return vec4(toSrgb(col) + (hash21(fragCoord) - 0.5) / 255.0, 1.0);
}
`,
});

export const generators = [prism, glass, lightField];
