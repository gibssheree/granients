import { defineShader } from '@/engine/shader';
import { OPTICS } from './common';

/**
 * Kaleidoscope: two loose layers of coloured glass pieces (Voronoi cells, each with a bevelled rim
 * and one cut facet) seen through mirrors that fold the view into matching wedges. The pieces
 * drift past the mirrors in circles, so the pattern keeps re-forming and returns exactly to where
 * it began.
 */
const kaleidoscope = defineShader({
  id: 'optical.kaleidoscope',
  name: 'Kaleidoscope',
  palette: { mode: 'ramp', min: 2, max: 10, default: ['#3a0ca3', '#f72585', '#ff9e00', '#ffe66d', '#2ec4b6', '#4361ee'], moods: ['vivid', 'soft', 'warm', 'cool'] },
  params: {
    ground: { type: 'color', label: 'Background', group: 'color', default: '#0a0814' },
    center: { type: 'point', label: 'Centre', group: 'shape', default: [0.5, 0.5], rand: { x: [0.4, 0.6], y: [0.4, 0.6] } },
    segments: { type: 'int', label: 'Mirrors', group: 'shape', hint: 'How many times the view is repeated around the centre.', default: 8, min: 2, max: 16, rand: [5, 10], animatable: false },
    scale: { type: 'float', label: 'Piece size', group: 'shape', default: 0.12, min: 0.05, max: 0.5, rand: [0.1, 0.17] },
    fill: { type: 'float', label: 'Fullness', group: 'shape', hint: 'How much of the tube is filled with glass.', default: 0.68, min: 0.2, max: 1, rand: [0.58, 0.82] },
    gap: { type: 'float', label: 'Gaps', group: 'shape', hint: 'Space between neighbouring pieces.', default: 7, min: 0, max: 20, rand: [4, 9] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [0, 360] },
    facets: { type: 'float', label: 'Facets', group: 'texture', hint: 'How strongly each piece is cut into a light and a dark half.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
    glow: { type: 'float', label: 'Glow', group: 'light', hint: 'Light catching the rims and shining through the middles.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
    travel: { type: 'float', label: 'Travel', group: 'motion', hint: 'How far the pieces move past the mirrors in one loop.', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    turn: { type: 'float', label: 'Turning', group: 'motion', hint: 'How fast the whole view rotates.', default: 0.5, min: 0, max: 3, rand: [0, 1] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

// Voronoi cells. Returns the distance to the nearest cell edge and the vector to the cell's own point.
vec3 shards(vec2 x, float s, out vec2 id) {
  vec2 n = floor(x), f = fract(x);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + 0.12 + 0.76 * hash22(n + g + s) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 r = g + 0.12 + 0.76 * hash22(n + g + s) - f;
      vec2 dr = r - mr;
      if (dot(dr, dr) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(dr)));
    }
  }
  id = n + mg;
  return vec3(md, mr);
}

// One layer of glass pieces at x. Returns their light (linear) and how much of the pixel they cover.
// 'aa' is the size of a pixel and 'gap' the half-width of the space between pieces, in cell units.
vec4 glassPieces(vec2 x, float s, float aa, float gap) {
  vec2 id;
  vec3 v = shards(x, s, id);
  float h = hash21(id + 37.0 + s), h2 = hash21(id + 91.0 + s);
  float present = step(1.0 - u_fill, hash21(id + 11.0 + s));
  float inset = v.x - gap;
  float cover = smoothstep(-aa, aa, inset) * present;
  vec3 col = toLinear(ramp(h));
  // One straight cut across each piece, lit from one side.
  vec2 cut = vec2(cos(TAU * h2), sin(TAU * h2));
  float facet = smoothstep(-aa, aa, dot(v.yz, cut) + 0.1 * (h2 - 0.5));
  col *= mix(1.0, mix(0.5, 1.2, facet), u_facets);
  // A bright bevel just inside the rim, and light gathering toward the middle.
  col *= 1.0 + u_glow * (0.9 * exp(-max(inset, 0.0) / 0.035) + 0.5 * smoothstep(0.0, 0.3, inset) - 0.25);
  return vec4(col, cover);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - u_center) * aspect();
  float seed = floor(u_seed);
  float r = length(p);
  float wedge = PI / float(u_segments);
  // Turning by one mirrored pair of wedges brings the pattern back onto itself.
  float spin = 2.0 * wedge * cyc(0.1 * u_turn * u_speed) * u_phase;
  float a = abs(mod(atan(p.y, p.x) + u_angle + spin, 2.0 * wedge) - wedge);
  vec2 q = r * vec2(cos(a), sin(a)) / u_scale;

  float tau = TAU * cyc(0.05 * u_speed) * u_phase;
  vec2 drift = 0.45 * u_travel * vec2(cos(tau), sin(tau));
  vec2 home = vec2(3.7, 1.3) + 7.0 * hash22(vec2(seed, 5.0));
  float aa = 1.2 / (u_resolution.y * u_scale);
  float gap = 0.5 * u_gap * u_unit / (u_resolution.y * u_scale);

  // A back layer of larger, dimmer pieces and a front layer drifting the other way.
  vec4 back = glassPieces(rot(0.7) * q * 0.62 + home.yx - 1.3 * drift, seed + 50.0, aa * 0.62, gap * 0.62);
  vec4 front = glassPieces(q + home + drift, seed, aa, gap);
  vec3 col = toLinear(u_ground);
  col = mix(col, back.rgb * 0.5, back.a);
  // Where a front piece lies over a back one, some of the back's colour shows through.
  col = mix(col, front.rgb * (0.82 + 0.5 * back.rgb * back.a), front.a);
  col *= 1.0 - 0.35 * smoothstep(0.35, 1.0, r);
  return vec4(toSrgb(softLight(col, 1.7) * 1.1), 1.0);
}
`,
});

/**
 * Cylinder anamorphosis: a picture stretched into a ring on the table so that it only looks right
 * reflected in a polished cylinder standing in the middle. The ring is drawn with the true
 * angle mapping of a cylinder mirror seen from in front (a ray striking the curve at angle a is
 * turned through 2a); the cylinder shows the corrected picture rather than a ray-traced reflection.
 */
const anamorphic = defineShader({
  id: 'optical.anamorphic',
  name: 'Mirror anamorphosis',
  palette: { mode: 'discrete', min: 3, max: 5, default: ['#f3ead8', '#f4a236', '#e4572e', '#2a6f97', '#14213d'], moods: ['vivid', 'warm', 'cool', 'soft'] },
  params: {
    motif: {
      type: 'select',
      label: 'Picture',
      group: 'shape',
      default: 'scene',
      animatable: false,
      options: [
        { value: 'scene', label: 'Sun over hills' },
        { value: 'checks', label: 'Chequerboard' },
        { value: 'stripes', label: 'Diagonal stripes' },
      ],
      rand: ['scene', 'checks', 'stripes'],
    },
    view: { type: 'float', label: 'Viewing height', group: 'shape', hint: 'Low values look across the table; high values look down on it.', default: 0.5, min: 0.32, max: 0.75, rand: [0.42, 0.58] },
    size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.6, max: 1.25, rand: [0.92, 1.08] },
    detail: { type: 'float', label: 'Detail', group: 'shape', hint: 'How fine the picture is.', default: 1, min: 0.5, max: 2, rand: [0.8, 1.3] },
    shine: { type: 'float', label: 'Mirror shine', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.5, 0.85] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

// The flat picture as it should finally be seen. q.x runs -1..1 across it and q.y from 0 at the
// bottom to 1 at the top; 'halfWidth' is its half-width measured in picture heights.
vec3 anaPicture(vec2 q, float halfWidth) {
  vec2 Q = vec2(q.x * halfWidth, q.y);
  vec3 paper = palLin(0.0);
  vec3 col = paper;
  float loop1 = cyc(0.05 * u_speed) * u_phase;

  if (u_motif == 0) {
    float e = length(Q - vec2(0.3 * halfWidth * sin(TAU * loop1), 0.66)) - 0.42 * halfWidth;
    col = mix(col, palLin(1.0), edgeAA(e, fwidth(e)));
    for (int i = 0; i < 3; i++) {
      float f = float(i);
      float hill = 0.46 - 0.15 * f + (0.07 - 0.012 * f) * sin(Q.x / halfWidth * (2.2 + 1.3 * f) * u_detail + 2.1 * f + TAU * loop1 * (mod(f, 2.0) < 0.5 ? 1.0 : -1.0));
      float eh = Q.y - hill;
      col = mix(col, palLin(2.0 + f), edgeAA(eh, fwidth(eh)));
    }
  } else if (u_motif == 1) {
    vec2 g = Q * u_detail / (halfWidth * 0.5) + vec2(0.0, 2.0 * loop1);
    float cx = 2.0 * stripeAA(g.x * 0.5 + 0.25, 0.5, fwidth(g.x) * 0.5) - 1.0;
    float cy = 2.0 * stripeAA(g.y * 0.5 + 0.25, 0.5, fwidth(g.y) * 0.5) - 1.0;
    col = mix(palLin(1.0), palLin(float(u_colorCount) - 1.0), 0.5 + 0.5 * cx * cy);
  } else {
    float s = (Q.x + Q.y) * u_detail / (halfWidth * 0.42) + float(u_colorCount) * loop1;
    col = bandsAA(s, fwidth(s));
  }
  // A paper margin all round, so the stretched drawing has a clean edge.
  float em = max(abs(q.x) - 0.93, abs(q.y - 0.5) - 0.44);
  return mix(col, paper, 1.0 - edgeAA(em, fwidth(em)));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = (uv - 0.5) * asp;
  float px = 1.0 / u_resolution.y;
  float fit = min(1.0, asp.x / 1.2) * u_size;
  float squash = u_view;
  float Rc = 0.125 * fit, Hc = 0.4 * fit * (1.15 - 0.5 * squash) / 0.9;
  float Rin = Rc * 1.28, Rout = 0.56 * fit;
  vec2 base = vec2(0.0, 0.5 * (Hc + Rc * squash - Rout * squash));
  vec2 d = p - base;

  // The table, seen at a slant: circles on it appear as ellipses.
  vec2 dq = vec2(d.x, d.y / squash);
  float rho = length(dq);
  float theta = atan(dq.x, dq.y);                  // 0 is straight toward the viewer
  vec3 paper = palLin(0.0);
  vec3 ring = anaPicture(vec2(sin(0.5 * theta), (rho - Rin) / (Rout - Rin)), Rc / Hc);
  float frho = fwidth(rho);
  vec3 col = mix(paper, ring, edgeAA(max(Rin - rho, rho - Rout), frho));
  col *= 1.0 - 0.22 * dot(p, p);
  // The cylinder's shadow on the table.
  col *= 1.0 - 0.3 * gauss(length(vec2(d.x - 0.7 * Rc, (d.y + 0.2 * Rc) / squash)) / (1.5 * Rc));

  // The cylinder, standing on the middle of the ring. s runs across it, h up it.
  float s = d.x / Rc;
  float arc = sqrt(max(1.0 - s * s, 0.0));
  float h = (0.45 * Rc * squash - d.y) / Hc;
  vec3 seen = anaPicture(vec2(s, h), Rc / Hc);
  // Polished metal: a cool cast, the dim room reflected above the picture, dark flanks, bright streaks.
  seen *= mix(vec3(1.0), vec3(0.72, 0.8, 0.92), 0.35 + 0.45 * u_shine);
  seen = mix(seen, vec3(0.2, 0.22, 0.27), (0.3 + 0.5 * u_shine) * smoothstep(0.9, 1.06, h));
  seen *= mix(1.0, 0.4 + 0.6 * arc, 0.55 + 0.4 * u_shine);
  seen = mix(seen, vec3(1.0), u_shine * (0.5 * gauss((s + 0.52) / 0.08) + 0.16 * gauss((s - 0.72) / 0.05)));
  seen = mix(seen, vec3(0.03), 0.7 * smoothstep(0.72, 1.0, abs(s)));
  float body = max(edgeAA(max(abs(d.x) - Rc, max(d.y, -Hc - d.y)), px), edgeAA(rho - Rc, frho));
  col = mix(col, seen, body);

  // Its polished top.
  float rhoTop = length(vec2(d.x, (d.y + Hc) / squash));
  vec3 cap = mix(vec3(0.3), vec3(0.86), smoothstep(-1.0, 1.0, (0.7 * d.x - (d.y + Hc) / squash) / Rc));
  cap *= 1.0 - 0.45 * smoothstep(0.78, 1.0, rhoTop / Rc);
  col = mix(col, cap, edgeAA(rhoTop - Rc, fwidth(rhoTop)));
  return vec4(toSrgb(col), 1.0);
}
`,
});

export const generators = [kaleidoscope, anamorphic];
