/** Starting code for the material and scene shader entries. Each is real, editable GLSL. */

export const RAYMARCHING = `// Raymarching: every pixel sends a ray from the camera and moves it forward by the
// distance to the nearest surface, which map() reports, until it lands on something.
// The scene is an endless field of rounded pillars rising and falling in a wave.
// @a Wave height
// @b Roundness
// @c Ripple size

// The height of the pillar in grid square 'cell', following a wave from the middle.
float pillarHeight(vec2 cell) {
  float t = TAU * cyc(0.1 * u_speed) * u_phase;
  float wave = sin(length(cell) * (0.3 + 0.6 * u_c) - t);
  return 0.2 + (0.3 + 1.2 * u_a) * (0.5 + 0.5 * wave);
}

// The distance from p to the nearest surface in the scene.
float map(vec3 p) {
  vec2 cell = floor(p.xz + 0.5);                  // which pillar we are over
  vec3 q = p - vec3(cell.x, 0.0, cell.y);         // position relative to that pillar
  float h = pillarHeight(cell);
  float d = sdRoundBox(q - vec3(0.0, 0.5 * h - 0.5, 0.0), vec3(0.42, 0.5 * h + 0.5, 0.42), 0.03 + 0.2 * u_b);
  // Don't step far past the edge of this square, so a taller neighbour is not skipped.
  d = min(d, max(0.55 - max(abs(q.x), abs(q.z)), 0.12));
  return min(d, p.y + 1.0);                       // and a floor underneath
}

#include "raymarch"

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(5.0, 8.0, 8.0);                 // the camera, looking down at the middle
  vec3 rd = cameraRay(uv, ro, vec3(0.0, -0.5, 0.0), 1.6);
  vec3 fog = toLinear(ramp(0.05));
  vec3 col = fog;

  float t = march(ro, rd, 40.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 light = normalize(vec3(-0.5, 0.8, 0.35));
    float diffuse = max(dot(n, light), 0.0);
    // Colour by height: low pillars dark, tall ones bright.
    vec3 base = toLinear(ramp(clamp(0.3 + 0.4 * p.y, 0.0, 1.0)));
    col = base * (0.18 + 0.9 * diffuse) * (0.35 + 0.65 * calcAO(p, n));
    col += 0.3 * pow(max(dot(reflect(rd, n), light), 0.0), 20.0) * diffuse;   // highlight
    col = mix(col, fog, 1.0 - exp(-0.007 * t * t));                       // haze far away
  }
  col = col / (1.0 + 0.3 * col);   // roll off the brightest highlights
  return vec4(toSrgb(col), 1.0);
}
`;

export const HOLOGRAPHIC = `// Holographic foil. The sheet is split into small hexagonal facets, each a
// diffraction grating turned a different way. A grating splits light into a
// rainbow, so as the light circles round, every facet flashes its own colour.
// @a Facet size
// @b Sparkle
// @c Rainbow

// Hexagon grid: the offset from the nearest hexagon centre (xy) and that hexagon's id (zw).
vec4 hexagon(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float t = TAU * cyc(0.08 * u_speed) * u_phase;
  vec2 light = vec2(cos(t), sin(t));                // the light circles round
  vec4 h = hexagon(p * (12.0 + 36.0 * (1.0 - u_a)));
  vec2 id = h.zw * 2.0;                             // whole numbers, for the hash
  float angle = TAU * hash21(id);
  vec2 grating = vec2(cos(angle), sin(angle));      // which way this facet's grooves run

  // Broad rainbow bands sweep across the sheet as the light moves; each facet's
  // grooves shift the colour a little, depending on how they line up with the light.
  float facing = 0.5 + 0.5 * dot(grating, light);
  float sweep = dot(p, vec2(0.9, 0.5)) * (0.5 + 1.0 * u_c) + 0.2 * dot(p, light);
  float k = sweep + 0.07 * facing;
  vec3 rainbow = 0.5 + 0.5 * cos(TAU * (k + vec3(0.0, 0.33, 0.67)));
  rainbow = mix(rainbow, vec3(1.0), 0.3);           // a little paler, like foil

  // The bare foil comes from the palette; the rainbow shows most where the light catches it.
  float shine = 0.5 + 0.5 * cos(TAU * dot(p, vec2(0.6, -0.4)) * 1.2 - t);
  vec3 col = mix(ramp(0.5 + 0.4 * facing), rainbow, 0.45 + 0.5 * shine);
  col *= 0.85 + 0.2 * facing;

  // A few facets catch the light exactly and sparkle white.
  float glint = step(1.0 - 0.15 * u_b, hash21(id + 13.0)) * pow(facing, 8.0);
  col = mix(col, vec3(1.0), glint);
  // Darken the thin seams between facets (e is 0.5 on a hexagon's edge).
  float e = max(dot(abs(h.xy), vec2(0.5, 0.8660254)), abs(h.x));
  col *= 0.75 + 0.25 * (1.0 - smoothstep(0.42, 0.5, e));
  return vec4(col, 1.0);
}
`;

export const GLASS = `// Raymarched glass. A ray bends as it enters the shape (refraction), travels
// through the inside to the far wall, and bends again on the way out. Red, green
// and blue bend by slightly different amounts, which splits light into fringes.
// @a Twist
// @b Bend
// @c Rainbow fringes

float map(vec3 p) {
  // Turn slowly. fract() makes the end of the loop land exactly on its start.
  float t = TAU * fract(cyc(0.05 * u_speed) * u_phase);
  p = rotY(t) * rotX(0.5) * p;
  p = opTwist(p, (u_a - 0.5) * 3.0);
  return 0.7 * sdRoundBox(p, vec3(0.55, 0.75, 0.55), 0.18);   // 0.7: twisting stretches distances
}

#include "raymarch"

// The room around the glass: a palette backdrop with bright light strips, so the bending shows.
vec3 room(vec3 d) {
  vec3 col = toLinear(ramp(0.1 + 0.5 * (0.5 + 0.5 * d.y)));
  float strips = smoothstep(0.93, 0.98, abs(sin(atan(d.x, -d.z) * 4.0)));
  return mix(col, 1.6 * toLinear(ramp(1.0)), strips * smoothstep(-0.3, 0.2, d.y));
}

// Leaving the glass: refract, or bounce back inside if the angle is too shallow.
vec3 exitRay(vec3 d, vec3 n, float eta) {
  vec3 r = refract(d, n, eta);
  return dot(r, r) > 0.0 ? r : reflect(d, n);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(0.0, 0.4, 3.4);
  vec3 rd = cameraRay(uv, ro, vec3(0.0), 1.7);
  vec3 col = room(rd);

  float t = march(ro, rd, 8.0);
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    float ior = 1.25 + 0.4 * u_b;                    // how strongly the glass bends light
    // Into the glass, then step through it: inside, -map() is the distance to the far wall.
    vec3 inside = refract(rd, n, 1.0 / ior);
    float s = 0.02;
    for (int i = 0; i < 40; i++) {
      float d = -map(p + inside * s);
      if (d < 0.001) break;
      s += max(d, 0.01);
    }
    vec3 back = -calcNormal(p + inside * s);         // the far wall's normal, facing inward
    // Out again, with each colour bent a little differently.
    float spread = 0.06 * u_c;
    vec3 through = vec3(room(exitRay(inside, back, ior - spread)).r,
                        room(exitRay(inside, back, ior)).g,
                        room(exitRay(inside, back, ior + spread)).b);
    // Mix with the reflection, which is stronger at grazing angles, and add a highlight.
    col = mix(through * 0.95, room(reflect(rd, n)), fresnel(n, rd, 0.04));
    col += 0.8 * pow(max(dot(reflect(rd, n), normalize(vec3(0.5, 0.8, 0.6))), 0.0), 60.0);
  }
  col = col / (1.0 + 0.25 * col);                    // roll off the brightest light
  return vec4(toSrgb(col), 1.0);
}
`;

export const LIQUID = `// Liquid in a tank, seen from the side. The surface is a sum of sine waves that
// slosh back and forth, the liquid gets deeper in colour with depth, and bubbles
// rise from the bottom and vanish at the surface.
// @a Slosh
// @b Bubbles
// @c Fill level

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  p.y = -p.y;                                   // y up, -0.5 at the bottom
  float px = 1.0 / u_resolution.y;
  float t = TAU * cyc(0.1 * u_speed) * u_phase;
  float halfWidth = 0.5 * aspect().x;

  // The surface: a tilt that rocks back and forth, plus two smaller travelling waves.
  float level = mix(-0.25, 0.3, u_c);
  float surface = level + u_a * (0.1 * p.x / halfWidth * sin(t)
                + 0.025 * sin(p.x * 9.0 - 2.0 * t) + 0.012 * sin(p.x * 21.0 + 3.0 * t));
  float depth = surface - p.y;                  // above zero means under the surface

  // Above: a dark backdrop. Below: the liquid, deeper in colour further down.
  vec3 col = ramp(0.0) * (0.7 + 0.3 * uv.y);
  vec3 liquid = ramp(mix(0.9, 0.25, clamp(depth * 1.4, 0.0, 1.0)));
  // Soft rays of light slanting down from the surface.
  liquid += 0.12 * ramp(1.0) * pow(0.5 + 0.5 * sin(p.x * 14.0 + p.y * 5.0 + t), 6.0) * exp(-depth * 3.0);

  // Bubbles rise a whole number of times per loop and wobble from side to side.
  int count = 4 + int(24.0 * u_b);
  for (int i = 0; i < 28; i++) {
    if (i >= count) break;
    float fi = float(i);
    float rise = fract(hash11(fi + 50.0) + u_phase * cyc((0.1 + 0.15 * hash11(fi + 90.0)) * u_speed));
    float r = 0.006 + 0.016 * hash11(fi + 7.0);
    vec2 c = vec2((hash11(fi) - 0.5) * 2.0 * halfWidth, -0.5 + rise * (level + 0.6));
    c.x += 0.015 * sin(rise * TAU * 3.0 + fi);
    float d = length(p - c) - r;
    float under = step(r, surface - c.y);       // gone once it reaches the surface
    float rim = 1.0 - smoothstep(0.0, 1.5 * px + 0.25 * r, abs(d));
    float shine = 1.0 - smoothstep(0.0, 0.35 * r, length(p - c + 0.4 * r));
    liquid = mix(liquid, ramp(1.0), under * (0.6 * rim + 0.8 * shine + 0.1 * step(d, 0.0)));
  }

  col = mix(col, liquid, smoothstep(-px, px, depth));
  // A bright line where the surface meets the air.
  col = mix(col, ramp(1.0), 0.8 * (1.0 - smoothstep(0.002, 0.002 + 1.5 * px, abs(depth))));
  return vec4(col, 1.0);
}
`;

export const FIRE = `// Cartoon fire. Noise rises up the picture and is added to a heat that fades with
// height; the result is cut into a few flat colour bands, like a cel drawing.
// To loop, the noise is read on a cylinder: scrolling once round it lands exactly
// where it started.
// @a Flame height
// @b Colour bands
// @c Flicker

// Fractal noise that rises over time and repeats every 4 units of height.
float risingNoise(vec2 p, float scroll) {
  float a = TAU * (p.y / 4.0 - scroll);
  return fbm(vec3(p.x, vec2(cos(a), sin(a)) * 4.0 / TAU), 4);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float h = 1.0 - uv.y;                           // height: 0 at the bottom, 1 at the top
  float px = 1.0 / u_resolution.y;
  float scroll = cyc(0.3 * u_speed) * u_phase;    // whole turns of the cylinder per loop

  // Tongues: big noise stretched tall sets how high the flame reaches at each spot,
  // and finer noise breaks up its edges.
  float n = risingNoise(vec2(p.x * 4.0, h * 1.0), scroll);
  float detail = risingNoise(vec2(p.x * 7.0, h * 3.0) + 11.0, 2.0 * scroll);
  float height = (0.5 + 0.8 * u_a) * (0.6 + 1.2 * n);
  float heat = 1.0 - h / max(height, 0.05) + (0.15 + 0.4 * u_c) * detail * (0.5 + h);

  // Cut the heat into flat bands. fwidth() is how much it changes over one pixel.
  float bands = floor(3.0 + 4.0 * u_b);
  float s = clamp(heat, 0.0, 1.0) * bands;
  float level = floor(s) + smoothstep(1.0 - fwidth(s), 1.0, fract(s));
  vec3 col = ramp(level / bands);

  // Embers drifting up, each a whole number of times per loop.
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float rise = fract(hash11(fi + 50.0) + u_phase * cyc((0.15 + 0.15 * hash11(fi + 90.0)) * u_speed));
    vec2 c = vec2((hash11(fi) - 0.5) * aspect().x + 0.04 * sin(rise * TAU * 2.0 + fi), 0.5 - rise * 1.05);
    float d = length(p - c);
    float r = 0.004 + 0.004 * hash11(fi + 30.0);
    col = mix(col, ramp(0.9), (1.0 - smoothstep(r - px, r + px, d)) * (1.0 - rise));
  }
  return vec4(col, 1.0);
}
`;

export const WATER = `// Cartoon water seen from above. The foam lines are the borders of Voronoi cells
// (where the nearest and second-nearest points are equally far), wobbled by noise.
// Two foam layers drift past each other over water shaded from deep to shallow.
// @a Foam
// @b Ripple size
// @c Depth contrast

// How close p is to a cell border: 0 on the border, larger inside a cell.
float cellBorder(vec2 p, float t) {
  vec2 c = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = 0.5 + 0.4 * sin(t + TAU * hash22(c + g));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; }
    else if (d < d2) { d2 = d; }
  }
  return d2 - d1;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float scale = 2.5 + 5.0 * (1.0 - u_b);
  vec2 p = (uv - 0.5) * aspect() * scale;
  float px = scale / u_resolution.y;
  float t = TAU * cyc(0.08 * u_speed) * u_phase;
  float travel = 0.06 * u_speed * u_duration;   // loopNoise returns to its start each loop

  // Wobble the coordinates with noise so the borders ripple like foam.
  vec2 w = p + 0.3 * vec2(loopNoise(p * 0.8, travel), loopNoise(p * 0.8 + 5.0, travel));
  // Two layers drifting round small circles in opposite directions.
  float near = cellBorder(w + 0.3 * vec2(cos(t), sin(t)), t);
  float far = cellBorder(w * 1.6 - 0.3 * vec2(sin(t), cos(t)) + 9.0, -t);

  // Water from deep to shallow, then the faint far foam, then the bright near foam.
  float depth = 0.5 + (0.6 + 1.2 * u_c) * loopFbm(p * 0.25, travel, 3);
  vec3 col = ramp(0.1 + 0.5 * clamp(depth, 0.0, 1.0));
  float fw = 0.03 + 0.1 * u_a;
  col = mix(col, ramp(0.75), 0.45 * (1.0 - smoothstep(0.6 * fw, 0.6 * fw + 2.0 * px, far)));
  col = mix(col, ramp(1.0), 1.0 - smoothstep(fw, fw + 1.5 * px, near));
  return vec4(col, 1.0);
}
`;

export const WOOD = `// Procedural wood: floorboards cut from logs. Growth rings are circles round the
// log's core; slicing the log at a slant stretches them into arches, and a little
// noise makes them wander. Fine grain runs along each board, under a moving sheen.
// @a Ring density
// @b Wobble
// @c Board width

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = (uv - 0.5) * aspect();
  float px = 1.0 / u_resolution.y;
  // Boards: rows across the picture, cut into lengths with staggered joints.
  float rows = 3.0 + 6.0 * (1.0 - u_c);
  float row = floor(p.y * rows);
  float y = fract(p.y * rows) - 0.5;              // across the board, -0.5..0.5
  float len = 1.3;
  float x = p.x + hash11(row + 40.0) * len;
  float along = fract(x / len) * len;              // distance along the board
  vec2 h = hash22(vec2(floor(x / len), row) + 7.0);   // random numbers for this board

  // Distance from the log's core. The board dips through the log, so rings form arches.
  float across = y / rows - 0.12 * (h.x - 0.5);
  float dip = 0.01 + 0.05 * abs(along - len * h.y);
  float r = length(vec2(across, dip));
  r += (0.002 + 0.012 * u_b) * fbm(vec3(along * 3.0, across * 12.0, h.x * 9.0), 3);
  float rings = fract(r * (30.0 + 80.0 * u_a));

  // Each ring fades from pale early wood to a dark band of late wood.
  float late = smoothstep(0.55, 0.95, rings);
  float grain = vnoise(vec2(along * 5.0, y * 40.0 + h.x * 60.0));
  vec3 col = ramp(0.75 - 0.4 * late - 0.15 * grain + 0.2 * (h.y - 0.5));

  // Dark joints between boards.
  float joint = min((0.5 - abs(y)) / rows, min(along, len - along));
  col *= 0.45 + 0.55 * smoothstep(0.0, 0.003 + px, joint);
  // A soft varnish sheen sliding across, a whole number of times per loop.
  float shift = cyc(0.05 * u_speed) * u_phase;
  col += 0.12 * pow(0.5 + 0.5 * cos(TAU * (dot(p, vec2(0.45, 0.25)) - shift)), 16.0);
  return vec4(col, 1.0);
}
`;
