/** Starting code for the effect and feedback shader entries. Each is real, editable GLSL. */

export const HALFTONE = `// A line-screen halftone, like the engraving on a banknote. The picture beneath is
// printed as parallel ink lines that swell where it is dark and thin out where it
// is light. The lines also bend with the brightness, which gives the engraved look.
// @a Line spacing
// @b Angle
// @c Bend

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 src = backdrop(uv);
  float lum = smoothstep(0.05, 0.95, luma(src.rgb));

  // Turn the coordinates so the lines run at the chosen angle.
  float spacing = 0.008 + 0.03 * u_a;                   // a fraction of the picture height
  vec2 p = rot((u_b - 0.5) * PI) * ((uv - 0.5) * aspect());
  // Which line we are on, nudged by the brightness so the lines bend.
  float v = p.y / spacing + u_c * 1.5 * lum;
  float d = abs(fract(v) - 0.5);                        // 0 at a line's centre, 0.5 between lines
  float width = 0.05 + 0.4 * (1.0 - lum);               // dark picture, thick line
  float aa = 1.0 / (u_resolution.y * spacing);          // one pixel, in line units
  float ink = 1.0 - smoothstep(width - aa, width + aa, d);

  // Ink and paper are the two ends of the palette, each with a hint of the picture's colour.
  vec3 paper = mix(ramp(1.0), src.rgb, 0.2);
  vec3 inkColour = mix(ramp(0.0), src.rgb, 0.25);
  return vec4(mix(paper, inkColour, ink), src.a);
}
`;

export const DITHER = `// Ordered dithering down to one bit: every dot is either ink or paper. In-between
// tones are faked with a fixed 8 x 8 pattern of thresholds (a Bayer matrix): a dot
// turns light when the picture is brighter than its threshold.
// @a Dot size
// @b Contrast
// @c Brightness

// The Bayer threshold (0..1) for a dot, made by interleaving the bits of x and y.
float bayer8(ivec2 p) {
  int x = p.x & 7;
  int y = p.y & 7;
  int a = x ^ y;
  int v = ((a & 1) << 5) | ((y & 1) << 4) | ((a & 2) << 2) | ((y & 2) << 1) | ((a & 4) >> 1) | ((y & 4) >> 2);
  return (float(v) + 0.5) / 64.0;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // Chunky dots, sized in thousandths of the short side so exports match the preview.
  float size = max(1.0, (6.0 + 20.0 * u_a) * u_unit);
  vec2 cell = floor(fragCoord / size);
  // Read the picture once per dot, at the dot's centre.
  vec4 src = backdrop((cell + 0.5) * size / u_resolution);
  float lum = luma(src.rgb);
  lum = (lum - 0.5) * (0.7 + 1.0 * u_b) + 0.5 + (u_c - 0.5) * 0.4;

  // Compare with the threshold: below it, the dot is inked.
  float inked = 1.0 - step(bayer8(ivec2(cell)), lum);

  // Ink and paper: the darkest and lightest colours in the palette.
  vec3 ink = u_colors[0], paper = u_colors[0];
  for (int i = 1; i < 12; i++) {
    if (i >= u_colorCount) break;
    if (luma(u_colors[i]) < luma(ink)) ink = u_colors[i];
    if (luma(u_colors[i]) > luma(paper)) paper = u_colors[i];
  }
  // Each dot is a square with a faint hairline round it, like the pixels of an old LCD.
  vec2 f = fract(fragCoord / size);
  float toEdge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * size;   // pixels to the dot's edge
  float square = clamp(toEdge - 0.08 * size + 0.5, 0.0, 1.0);
  float amount = mix(0.12 * (1.0 - square), mix(0.8, 1.0, square), inked);
  return vec4(mix(paper, ink, amount), src.a);
}
`;

export const FLUID = `// A fluid written as feedback. Each step, every pixel looks back along the flow and
// takes the dye that was there a moment ago (this is called advection). The flow is
// written by hand: a swirl round the centre, a pull toward the drain in the middle
// and some noisy turbulence. Three spouts near the rim keep pouring in dye.
// @a Swirl
// @b Drain
// @c Turbulence
// @steps 2
// @warmup 240

// The velocity at p (centred, aspect-corrected), in picture heights per second.
vec2 flow(vec2 p) {
  float r = length(p) + 1e-3;
  vec2 around = vec2(-p.y, p.x) / r;
  vec2 v = around * (0.2 + 0.8 * u_a) * 0.25 / (r + 0.15) - p / r * (0.03 + 0.12 * u_b);
  // Turbulence: the curl of a noise field stirs the water without bunching the dye up.
  float travel = 0.2 * u_duration;
  float e = 0.01;
  float n0 = loopNoise(p * 5.0, travel);
  float nx = loopNoise((p + vec2(e, 0.0)) * 5.0, travel);
  float ny = loopNoise((p + vec2(0.0, e)) * 5.0, travel);
  return v + u_c * 0.06 * vec2(ny - n0, n0 - nx) / e;
}

// update() runs for every step and returns the new state: colour x amount (rgb) and amount (a).
vec4 update(vec2 uv) {
  vec2 p = (uv - 0.5) * aspect();
  float dt = 1.0 / 120.0;                        // two updates per 1/60 s step
  // Advection: fetch the dye from where this water was a moment ago.
  vec2 back = p - flow(p) * dt;
  vec4 s = prev(back / aspect() + 0.5);
  s *= 0.999 * smoothstep(0.01, 0.05, length(p));   // fade slowly, and drain in the middle

  // Spouts: three points near the rim pour in dye whose colour slowly runs through the palette.
  for (int i = 0; i < 3; i++) {
    float a = TAU * float(i) / 3.0;
    vec2 c = 0.42 * vec2(cos(a), sin(a));
    float spout = 1.0 - smoothstep(0.0, 0.07, length(p - c));
    vec3 dye = ramp(0.3 + 0.7 * (0.5 + 0.5 * sin(TAU * 2.0 * u_phase + 2.1 * float(i))));
    s = mix(s, vec4(dye, 1.0), 0.5 * spout);
  }
  return s;
}

// mainImage() turns the state into the picture: dye over the palette's darkest colour.
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec4 s = prev(uv);
  vec3 dye = s.rgb / max(s.a, 1e-3);
  vec3 col = mix(ramp(0.0), dye, clamp(s.a * 1.2, 0.0, 1.0));
  // Shade toward the middle, as if the water dips into the drain.
  col *= 0.55 + 0.45 * smoothstep(0.0, 0.3, length((uv - 0.5) * aspect()));
  return vec4(col, 1.0);
}
`;

export const FEEDBACK = `// Video feedback, like pointing a camera at its own screen. Each step takes the
// last picture, zooms in a little, turns it, shifts its colours and fades it, then
// paints a fresh square in the middle. Old squares stream outward as a tunnel.
// @a Zoom
// @b Twist
// @c Trail length
// @warmup 180

// Turn a colour round the grey axis (Rodrigues' rotation): the hue shifts, saturation stays.
vec3 hueTurn(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  return c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));
}

vec4 update(vec2 uv) {
  vec2 p = (uv - 0.5) * aspect();
  // Read the last picture a little nearer the centre and turned: it grows and spins.
  float zoom = 1.0 - (0.005 + 0.025 * u_a);
  vec2 q = rot(0.08 * (u_b - 0.5)) * p * zoom;
  vec3 old = prev(q / aspect() + 0.5).rgb;
  // Recolour: shift the hue a little every step, and fade.
  old = max(hueTurn(old, 0.012), 0.0) * (0.975 + 0.024 * u_c);

  // Paint a square in the middle. Its colour runs through the palette, with a dark
  // frame every 12 steps, so the copies streaming outward form separate bands.
  float cycle = u_phase * cyc(0.4 * u_speed);
  vec3 ink = ramp(0.3 + 0.7 * (0.5 + 0.5 * sin(TAU * cycle)));
  if (u_stepIndex % 12 < 3) ink = ramp(0.0);
  vec2 s = rot(TAU * cycle) * p;
  float inside = 1.0 - smoothstep(0.06, 0.066, max(abs(s.x), abs(s.y)));
  return vec4(mix(old, ink, inside), 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // Show the state, over the palette's darkest colour.
  return vec4(max(prev(uv).rgb, ramp(0.0)), 1.0);
}
`;
