/** Starting code for the pattern-style shader entries. Each is real, editable GLSL. */

export const GLSL = `// Hello GLSL: a retro sunset made from a few basic tricks.
// mainImage() runs once for every pixel and returns its colour. Here it works out
// whether the pixel is sky, sun or ground, and colours it from the palette.
// @a Sun size
// @b Grid density
// @c Glow

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // Centre the coordinates, keep circles round and make y point up.
  vec2 p = (uv - 0.5) * aspect();
  p.y = -p.y;
  float px = 1.0 / u_resolution.y;   // the size of one pixel, for smooth edges
  float horizon = -0.06;
  // A whole number of steps per loop, so the animation repeats seamlessly.
  float t = cyc(0.2 * u_speed) * u_phase;

  // Sky: the palette from dark at the top to bright at the horizon.
  vec3 col = ramp(0.7 * (1.0 - smoothstep(horizon, 0.55, p.y)));

  // Sun: a disc whose lower half is sliced by stripes that slide downward.
  float r = 0.14 + 0.16 * u_a;
  vec2 s = p - vec2(0.0, horizon + 0.45 * r);
  float slit = clamp(-s.y / r, 0.0, 1.0) * 0.6;   // the slits widen toward the bottom
  float stripes = smoothstep(slit, slit + 0.12, fract(s.y * 16.0 + t));
  float sun = (1.0 - smoothstep(r - px, r + px, length(s))) * (s.y > 0.0 ? 1.0 : stripes);
  col += u_c * 0.4 * ramp(0.8) * exp(-5.0 * max(length(s) - r, 0.0));
  col = mix(col, ramp(0.8 + 0.2 * clamp(s.y / r, 0.0, 1.0)), sun);

  // Ground: a grid seen in perspective. Rows near the horizon are far away.
  if (p.y < horizon) {
    float h = horizon - p.y;
    float z = 0.3 / h;                                  // distance into the scene
    float density = 1.5 + 3.0 * u_b;
    vec2 g = vec2(p.x * z, z) * density + vec2(0.0, t);   // grid coordinates, rows rolling toward us
    vec2 fp = vec2(z, z * z / 0.3) * px * density;      // how far g moves across one pixel
    vec2 d = abs(fract(g + 0.5) - 0.5);                 // distance to the nearest grid line
    vec2 lines = (1.0 - smoothstep(0.03 - fp, 0.03 + fp, d)) * min(vec2(1.0), 0.03 / fp);
    float grid = max(lines.x, lines.y) * exp(-0.1 * z);
    col = mix(ramp(0.05), ramp(0.55), 0.6 * exp(-h * 18.0));   // haze near the horizon
    col += ramp(0.6) * grid * (0.6 + 0.6 * u_c);
  }
  return vec4(col, 1.0);
}
`;

export const SDF_2D = `// Signed distance fields in 2D. A shape is a function that says how far a point
// is from its edge: negative inside, positive outside. Shapes combine with min()
// (union) and max() (intersection), or smoothly with opSmoothUnion, which melts
// them together. The colour bands are lines of equal distance from the edge.
// @a Melt
// @b Band spacing
// @c Hole size

float sdCircle(vec2 p, float r) { return length(p) - r; }

float sdRoundRect(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * 0.75;
  float px = 0.75 / u_resolution.y;
  float t = TAU * cyc(0.08 * u_speed) * u_phase;

  // A turning rounded box with two circles orbiting it.
  float box = sdRoundRect(rot(t) * p, vec2(0.17, 0.11), 0.04);
  float c1 = sdCircle(p - 0.27 * vec2(cos(t), sin(t)), 0.09);
  float c2 = sdCircle(p - 0.22 * vec2(cos(2.0 - 2.0 * t), sin(2.0 - 2.0 * t)), 0.06);

  // Melt them together, then cut a round hole through the middle.
  float k = 0.02 + 0.2 * u_a;
  float d = opSmoothUnion(opSmoothUnion(box, c1, k), c2, k);
  d = opSmoothSubtract(d, sdCircle(p, 0.02 + 0.1 * u_c), 0.03);

  // One colour outside, another inside, both darker close to the edge.
  vec3 col = d > 0.0 ? ramp(0.2) : ramp(0.75);
  col *= 1.0 - 0.9 * exp(-15.0 * abs(d));
  // Bands of equal distance, flowing outward.
  float spacing = 0.015 + 0.04 * u_b;
  col *= 0.75 + 0.25 * cos(TAU * d / spacing - t);
  // The edge itself, where the distance is zero.
  col = mix(col, ramp(0.5), 1.0 - smoothstep(0.003, 0.003 + 1.5 * px, abs(d)));
  return vec4(col, 1.0);
}
`;

export const NOISE = `// Noise is smooth randomness: nearby points get similar values. fbm() stacks
// several layers (octaves) of it, each finer and fainter. Taking 1 - |n| turns the
// places where the noise crosses zero into thin bright ridges: glowing veins.
// @a Detail
// @b Warp
// @c Glow

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * 2.5;
  // How far to travel through the noise per loop. loopFbm returns to where it started.
  float travel = 0.08 * u_speed * u_duration;
  int octaves = 2 + int(u_a * 4.0);

  // Domain warp: push each point around with one noise before reading another.
  vec2 warp = vec2(loopFbm(p + 4.2, travel, 3), loopFbm(p - 2.7, travel, 3));
  p += warp * (0.2 + 1.2 * u_b);

  // Two layers of ridges: bold veins and finer ones between them.
  float ridge = 1.0 - abs(loopFbm(p, travel, octaves));
  float fine = 1.0 - abs(loopFbm(p * 2.5 + 9.0, travel, octaves));
  float glow = mix(40.0, 8.0, u_c);

  // A dark ground tinted by the warp, then the veins glowing on top.
  vec3 col = ramp(0.08 + 0.12 * clamp(warp.x + 0.5, 0.0, 1.0));
  col = mix(col, ramp(0.55), 0.7 * pow(fine, glow * 1.5));
  col = mix(col, ramp(0.8), pow(ridge, glow));
  col = mix(col, ramp(1.0), pow(ridge, glow * 6.0));   // white-hot cores
  return vec4(col, 1.0);
}
`;

export const VORONOI = `// Voronoi cells as stained glass. One point sits in every grid square, and each
// pixel belongs to the nearest point. A second pass measures the distance to the
// border between the two nearest cells, which becomes the dark lead between panes.
// @a Pane size
// @b Lead width
// @c Backlight

// Where the point of grid square c sits: each one wanders round a small loop.
vec2 point(vec2 c, float t) {
  return 0.5 + 0.38 * sin(t + TAU * hash22(c));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float scale = 3.0 + 9.0 * (1.0 - u_a);
  vec2 p = (uv - 0.5) * aspect() * scale;
  float t = TAU * cyc(0.06 * u_speed) * u_phase;
  vec2 cell = floor(p), f = fract(p);

  // Pass 1: find the nearest point among the 3 x 3 neighbouring squares.
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float best = 8.0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + point(cell + g, t) - f;
    if (dot(r, r) < best) { best = dot(r, r); mr = r; mg = g; }
  }
  // Pass 2: distance to the nearest border, halfway between two points.
  float edge = 8.0;
  for (int j = -2; j <= 2; j++)
  for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 r = g + point(cell + g, t) - f;
    if (dot(mr - r, mr - r) > 1e-5) edge = min(edge, dot(0.5 * (mr + r), normalize(r - mr)));
  }

  // Each pane takes one palette colour, brightest in its middle and toward the top.
  vec2 id = cell + mg;
  int k = int(hash21(id + 31.0) * float(u_colorCount));
  vec3 glass = u_colors[min(k, u_colorCount - 1)];
  float light = 0.45 + u_c * (0.5 * exp(-2.5 * length(uv - vec2(0.5, 0.15))) + 0.4 * exp(-3.0 * best));
  glass *= light * (0.85 + 0.15 * vnoise(p * 7.0));

  // Lead: dark lines along the borders, with smooth edges one pixel wide.
  float aa = scale / u_resolution.y;
  float w = 0.03 + 0.1 * u_b;
  vec3 col = mix(vec3(0.03), glass, smoothstep(w, w + 1.5 * aa, edge));
  return vec4(col, 1.0);
}
`;

export const FRACTAL = `// An Apollonian gasket: circles packed inside circles, forever.
// Start with three circles touching inside a big one. Four mirror circles pass
// through the points where they touch. Reflecting a point in a mirror circle
// (inversion) maps each gap onto a smaller copy of the whole picture, so we keep
// reflecting until the point lands in one of the starting circles.
// @a Depth
// @b Zoom
// @c Line glow

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float t = TAU * cyc(0.1 * u_speed) * u_phase;
  // Zoom in and out gently, a whole number of breaths per loop.
  float zoom = 2.3 / (0.5 + u_b) * (1.0 - 0.08 * sin(t));
  vec2 p = (uv - 0.5) * aspect() * zoom;
  float px = zoom / u_resolution.y;

  float r = 0.4641016;   // radius of the three starting circles: 2 * sqrt(3) - 3
  float scale = 1.0;     // how much the reflections have magnified this spot
  float count = 0.0;     // how many reflections it took
  float a = 0.0;
  bool landed = false;
  int depth = 8 + int(40.0 * u_a);
  for (int i = 0; i < 48; i++) {
    if (i >= depth) break;
    // Inside one of the three starting circles, or outside the big one? Then we have landed.
    a = round((atan(p.y, p.x) - PI / 2.0) / (TAU / 3.0)) * TAU / 3.0 + PI / 2.0;
    if (length(p - (1.0 - r) * vec2(cos(a), sin(a))) < r || length(p) > 1.0) { landed = true; break; }
    // Otherwise we are in a gap. Reflect through the mirror covering it: a small one in
    // the middle (radius (1 - r) / 2) or one of three big ones 2 units out (radius sqrt(3)).
    vec3 mirror = vec3(0.0, 0.0, 0.2679492);
    if (length(p) > mirror.z) {
      float b = round((atan(p.y, p.x) - PI / 6.0) / (TAU / 3.0)) * TAU / 3.0 + PI / 6.0;
      mirror = vec3(2.0 * cos(b), 2.0 * sin(b), 1.7320508);
    }
    vec2 d = p - mirror.xy;
    float k = mirror.z * mirror.z / dot(d, d);
    p = mirror.xy + d * k;   // reflect through the mirror circle
    scale *= k;
    count += 1.0;
  }

  // Where in its circle did we land (0 centre, 1 rim), and how far is the rim on screen?
  bool outside = length(p) > 1.0;
  float inside = outside ? 1.0 / length(p) : length(p - (1.0 - r) * vec2(cos(a), sin(a))) / r;
  float edge = landed ? (outside ? length(p) - 1.0 : r * (1.0 - inside)) / scale : 0.0;

  // Colour each circle by how deep it sits, rippling outward through the generations,
  // and shade it like a ball. Outside the big circle itself is the background.
  float tone = 0.5 + 0.5 * cos(0.9 * count + (outside ? 0.0 : a) - t);
  vec3 col = ramp(0.2 + 0.65 * tone) * (1.0 - 0.6 * inside * inside);
  if (outside && count == 0.0) col = ramp(0.0);
  float line = 1.0 - smoothstep(0.0, 1.5 * px, edge);
  col = mix(col, ramp(1.0), line);
  col += ramp(0.9) * u_c * 0.4 * exp(-edge / (5.0 * px));
  return vec4(col, 1.0);
}
`;

export const PLASMA = `// The classic demoscene plasma: add a few sine waves running in different
// directions (one of them in rings round a moving point) and use the sum to pick
// a colour. As the waves drift, the colours flow and merge.
// @a Scale
// @b Swirl
// @c Colour cycles

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect() * (3.0 + 9.0 * u_a);
  // Every wave moves a whole number of times per loop, so the motion repeats.
  float t = TAU * cyc(0.08 * u_speed) * u_phase;
  p = rot(u_b * 0.3 * length(p)) * p;   // swirl: turn more the further out

  // Four waves: across, down, diagonal, and rings round a point that circles.
  float v = sin(p.x + t);
  v += sin(0.8 * p.y - 2.0 * t);
  v += sin(0.6 * (p.x + p.y) + t);
  vec2 c = p + 3.0 * vec2(sin(t), cos(t));
  v += sin(sqrt(dot(c, c) + 1.0) - t);
  v *= 0.25;   // back to -1..1

  // Run back and forth through the palette, so there is never a hard jump.
  float cycles = 1.0 + 2.0 * u_c;
  vec3 col = ramp(0.5 + 0.5 * sin(PI * v * cycles + t));
  return vec4(col, 1.0);
}
`;

export const GRADIENT = `// Cosine palettes (after Inigo Quilez). One line of maths makes a smooth palette:
//   colour(t) = a + b * cos(TAU * (c * t + d))
// a is the average colour, b the contrast, c how often each channel repeats and
// d where each channel starts. Every band below uses a different classic set.
// @a Cycles
// @b Contrast
// @c Wave

vec3 cosinePalette(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(TAU * (c * t + d));
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // Five horizontal bands. 'band' says which one, 'y' where we are inside it.
  float band = floor(uv.y * 5.0);
  float y = fract(uv.y * 5.0);
  // A whole number of colour cycles per loop, so it repeats seamlessly.
  float shift = cyc(0.05 * u_speed) * u_phase;
  // t runs left to right, bent by a gentle wave.
  float t = uv.x * aspect().x * 0.5 + u_c * 0.12 * sin(TAU * (uv.y * 1.3 + shift));

  vec3 c = vec3(1.0);
  vec3 d = vec3(0.0, 0.33, 0.67);
  if (band == 1.0) d = vec3(0.0, 0.1, 0.2);
  if (band == 2.0) d = vec3(0.3, 0.2, 0.2);
  if (band == 3.0) { c = vec3(1.0, 1.0, 0.5); d = vec3(0.8, 0.9, 0.3); }
  if (band == 4.0) { c = vec3(1.0, 0.7, 0.4); d = vec3(0.0, 0.15, 0.2); }

  vec3 col = cosinePalette(t * (0.5 + 1.5 * u_a), vec3(0.5), vec3(0.15 + 0.7 * u_b), c, d - shift);
  // Soft shading inside each band, and thin gaps between them in the palette's darkest colour.
  col *= 0.88 + 0.12 * sin(PI * y);
  float edge = 5.0 / u_resolution.y;   // one pixel, in band units
  float gap = smoothstep(0.03, 0.03 + edge, y) * smoothstep(0.03, 0.03 + edge, 1.0 - y);
  return vec4(mix(ramp(0.0), col, gap), 1.0);
}
`;

export const KALEIDOSCOPE = `// A kaleidoscope. Each point is turned into an angle and a distance from the
// centre; the angle is folded into one wedge and every other wedge is mirrored,
// so whatever is drawn in one wedge repeats all the way round, like mirrors in a tube.
// @a Mirrors
// @b Zoom
// @c Glow

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float t = TAU * cyc(0.05 * u_speed) * u_phase;
  float zoom = 1.2 + 2.0 * u_b;
  float px = zoom / u_resolution.y;

  // Fold the angle into one wedge and mirror it. Turning by one wedge pair per cycle loops.
  float wedges = floor(3.0 + 6.0 * u_a);
  float wedge = PI / wedges;
  float a = mod(atan(p.y, p.x) + t / wedges, 2.0 * wedge);
  a = abs(a - wedge);
  vec2 q = length(p) * vec2(cos(a), sin(a)) * zoom;

  // Inside the wedge: rings drifting on small loops, each a palette colour.
  vec3 col = vec3(0.0);
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    vec2 c = vec2(0.15 + 1.1 * hash11(fi + 1.0), 0.5 * hash11(fi + 20.0));
    c += 0.2 * vec2(cos(t + fi), sin(2.0 * t + 3.0 * fi));
    float r = 0.05 + 0.2 * hash11(fi + 40.0);
    vec3 tint = ramp(0.3 + 0.7 * hash11(fi + 60.0));
    float d = length(q - c);
    float ring = abs(d - r);
    col += tint * (1.0 - smoothstep(0.008, 0.008 + 1.5 * px, ring));    // crisp line
    col += tint * u_c * 0.25 * exp(-ring * 30.0);                       // glow
    col += tint * 0.12 * (1.0 - smoothstep(r - px, r + px, d));         // tinted glass
  }
  col = 1.0 - exp(-1.4 * col);   // soft limit, so overlaps never burn out

  // The round window of the tube, with a faint glow inside and darkness outside.
  float r = length(p);
  vec3 inside = col + ramp(0.1) * (0.6 - r);
  col = mix(ramp(0.0) * 0.4, inside, 1.0 - smoothstep(0.48, 0.48 + px / zoom, r));
  return vec4(col, 1.0);
}
`;

export const METABALL = `// Metaballs: every ball spreads a field that fades with distance: (r * r) / (d * d).
// Add the fields up and draw where the total crosses 1: balls that come close
// melt into one shape. Dividing by the field's slope keeps the lines even.
// @a Ball size
// @b Glow
// @c Inner lines

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float px = 1.0 / u_resolution.y;
  float t = TAU * cyc(0.06 * u_speed) * u_phase;

  float field = 0.0;
  vec2 slope = vec2(0.0);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    // Each ball loops on its own path, a whole number of times per loop.
    float k = float(1 + i % 3);
    vec2 c = vec2(0.45 * sin(k * t + fi * 2.4), 0.25 * cos((4.0 - k) * t + fi * 1.7));
    float r = (0.08 + 0.05 * hash11(fi)) * (0.6 + 0.9 * u_a);
    vec2 d = p - c;
    float dd = dot(d, d) + 1e-6;
    field += r * r / dd;
    slope -= 2.0 * r * r * d / (dd * dd);
  }
  // Roughly how far this pixel is from the outline, and from two inner contours.
  // (Right at a ball's centre the slope shoots up too, which marks each centre with a dot.)
  float g = length(slope) + 1e-6;
  float edge = abs(field - 1.0) / g;
  float inner = min(abs(field - 1.8), abs(field - 3.5)) / g;

  // Neon: a palette colour that drifts across the picture, a glow and a white-hot core.
  vec3 tint = ramp(0.35 + 0.65 * (0.5 + 0.5 * sin(2.5 * p.x + 1.5 * p.y + t)));
  vec3 col = ramp(0.0);
  col += tint * u_b * 0.7 * exp(-edge * 35.0);
  col += tint * (1.0 - smoothstep(0.004, 0.004 + 1.5 * px, edge));
  col += tint * u_c * 0.6 * (1.0 - smoothstep(0.0015, 0.0015 + 1.5 * px, inner));
  col = mix(col, vec3(1.0), 0.6 * (1.0 - smoothstep(0.0, 0.0015 + px, edge)));
  return vec4(col, 1.0);
}
`;

export const CHROMATIC = `// Chromatic separation: the same drawing is made three times, once each for
// red, green and blue, and each copy is pushed a different way. Where all three
// overlap they add up to white; where they part, coloured fringes appear.
// @a Separation
// @b Rings
// @c Line width

// How much of the line drawing covers point p (0..1): rings and a turning triangle.
float drawing(vec2 p, float t, float px) {
  float w = 0.004 + 0.016 * u_c;
  // Concentric rings, out to the edges of the picture.
  float spacing = 0.2 - 0.14 * u_b;
  float d = abs(fract(length(p) / spacing + 0.5) - 0.5) * spacing;
  // An equilateral triangle outline (from Inigo Quilez's 2D distance functions).
  vec2 q = rot(t) * p;
  const float k = 1.7320508;
  float s = 0.3;
  q.x = abs(q.x) - s;
  q.y = q.y + s / k;
  if (q.x + k * q.y > 0.0) q = vec2(q.x - k * q.y, -k * q.x - q.y) / 2.0;
  q.x -= clamp(q.x, -2.0 * s, 0.0);
  d = min(d, length(q));
  return 1.0 - smoothstep(w - px, w + px, d);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float px = 1.0 / u_resolution.y;
  float t = TAU * cyc(0.06 * u_speed) * u_phase;

  // The push for each channel: a circle of directions, a third of a turn apart.
  vec2 dir = (0.004 + 0.04 * u_a) * vec2(cos(2.0 * t), sin(2.0 * t));
  float red = drawing(p + dir, t, px);
  float green = drawing(p + rot(TAU / 3.0) * dir, t, px);
  float blue = drawing(p + rot(2.0 * TAU / 3.0) * dir, t, px);

  // Add the three copies as light on a dark background.
  vec3 col = ramp(0.0) * 0.5 + vec3(red, green, blue);
  return vec4(col, 1.0);
}
`;
