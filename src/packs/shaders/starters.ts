/** Starting code for the shader-playground entries. Each is real, editable GLSL. */

export const FRAGMENT = `// A fragment shader runs once for every pixel and returns its colour.
// uv goes from (0, 0) at the top-left to (1, 1) at the bottom-right.
// @a Ring count
// @b Wobble
// @c Glow

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // Centre the coordinates and correct for the canvas shape, so circles stay round.
  vec2 p = (uv - 0.5) * aspect();

  // cyc() rounds a speed to whole cycles per loop, so the animation loops seamlessly.
  float t = TAU * cyc(0.1 * u_speed) * u_phase;

  // Distance from the centre, wobbled by an angle-based wave.
  float angle = atan(p.y, p.x);
  float r = length(p) + 0.04 * u_b * sin(angle * 6.0 + t);

  // Rings that travel outward.
  float rings = 0.5 + 0.5 * sin(r * (8.0 + 40.0 * u_a) - t);

  // Colour from the palette, plus a soft glow in the middle.
  vec3 col = ramp(rings * (1.0 - r));
  col += u_c * 0.6 * exp(-r * 6.0) * ramp(1.0);
  return vec4(col, 1.0);
}
`;

export const DISTORTION = `// An effect shader: it reads the layers beneath with backdrop(uv)
// and returns a changed version of them.
// @a Strength
// @b Ripple size
// @c Twist

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 c = vec2(0.5);
  vec2 d = (uv - c) * aspect();
  float r = length(d);
  float t = TAU * cyc(0.12 * u_speed) * u_phase;

  // Ripples spreading from the centre push the picture in and out.
  float wave = sin(r * (20.0 + 60.0 * u_b) - t) * exp(-r * 2.5);
  vec2 offset = normalize(d + 1e-5) * wave * 0.03 * u_a;

  // A gentle twist that is strongest in the middle.
  float twist = (u_c - 0.5) * 2.0 * exp(-r * 4.0);
  vec2 q = rot(twist) * d + offset * aspect();

  return backdrop(c + q / aspect());
}
`;

export const REACTION_DIFFUSION = `// Gray-Scott reaction-diffusion: two chemicals that spread and react.
// The state lives in a texture: red = chemical A, green = chemical B.
// @a Feed rate
// @b Kill rate
// @c Contrast
// @steps 16
// @warmup 150

vec4 update(vec2 uv) {
  vec2 s = prev(uv).rg;

  // First step: fill with A and drop a few seeded spots of B.
  if (u_stepIndex == 0) {
    float b = 0.0;
    for (int i = 0; i < 8; i++) {
      vec2 c = hash22(vec2(float(i), floor(u_seed)));
      b = max(b, step(length((uv - c) * aspect()), 0.04));
    }
    return vec4(1.0, b, 0.0, 1.0);
  }

  // Laplacian: how different this cell is from its neighbours.
  vec2 lap = -s;
  lap += 0.2 * (prev(uv + vec2(u_texel.x, 0.0)).rg + prev(uv - vec2(u_texel.x, 0.0)).rg
              + prev(uv + vec2(0.0, u_texel.y)).rg + prev(uv - vec2(0.0, u_texel.y)).rg);
  lap += 0.05 * (prev(uv + u_texel).rg + prev(uv - u_texel).rg
               + prev(uv + vec2(u_texel.x, -u_texel.y)).rg + prev(uv - vec2(u_texel.x, -u_texel.y)).rg);

  float feed = mix(0.022, 0.062, u_a);
  float kill = mix(0.051, 0.065, u_b);
  float abb = s.r * s.g * s.g;
  float a = s.r + (1.0 * lap.x - abb + feed * (1.0 - s.r));
  float b = s.g + (0.5 * lap.y + abb - (kill + feed) * s.g);
  return vec4(clamp(a, 0.0, 1.0), clamp(b, 0.0, 1.0), 0.0, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float b = prev(uv).g;
  float v = smoothstep(0.08, 0.08 + 0.4 * (1.0 - u_c), b);
  return vec4(ramp(v), 1.0);
}
`;

export const VERTEX = `// A vertex shader moves the points of a flat grid in 3D.
// displace() receives a point (x and z from -1 to 1, y = 0) and returns where it goes.
// surface() returns the colour at a moved point. The engine adds lighting and the camera.
// @a Height
// @b Ripples
// @c Twist

vec3 displace(vec3 p) {
  float t = TAU * cyc(0.08 * u_speed) * u_phase;
  float r = length(p.xz);
  // Concentric ripples plus a slow swell.
  float h = sin(r * (6.0 + 18.0 * u_b) - t) * exp(-r * 1.2) * 0.35;
  h += 0.15 * loopNoise(p.xz * 1.5, 0.08 * u_speed * u_duration);
  // Twist the grid around the centre.
  vec2 xz = rot((u_c - 0.5) * 2.0 * (1.0 - r)) * p.xz;
  return vec3(xz.x, h * (0.3 + 1.4 * u_a), xz.y);
}

vec3 surface(vec3 p) {
  return ramp(0.5 + p.y * 1.2);
}
`;
