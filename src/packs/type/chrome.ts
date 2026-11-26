import { defineShader } from '@/engine/shader';

/**
 * Classic chrome lettering, computed: the word is blurred in two passes into a height field, its
 * slope gives each pixel a surface normal, and the normal reflects a chrome sky-and-desert
 * environment with a hard horizon running through the letters. A glint sweeps across, stars
 * twinkle on the bevels, and an optional neon grid floor scrolls toward the viewer.
 */
export const generators = [
  defineShader({
    id: 'type.chrome',
    name: 'Chrome lettering',
    palette: { mode: 'ramp', min: 3, max: 7, default: ['#0b1c78', '#59a8ff', '#ffffff', '#ff9a3c', '#3a1206'], moods: ['vivid', 'warm', 'cool', 'mono'] },
    // Reads its height field around each pixel, so it cannot be rendered in separate tiles.
    caps: { tile: 'none' },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'CHROME', maxLength: 16, rand: ['CHROME', 'METAL', 'TURBO', 'RADICAL', 'NITRO', 'STEEL', 'MAX', 'HYPER'] },
      weight: { type: 'int', label: 'Weight', group: 'shape', default: 900, min: 500, max: 900, rand: [800, 900] },
      italic: { type: 'bool', label: 'Slanted', group: 'shape', default: true, rand: 0.6 },
      bevel: { type: 'float', label: 'Bevel', group: 'shape', hint: 'How rounded the edges are.', default: 0.55, min: 0.15, max: 1, rand: [0.4, 0.75] },
      horizon: { type: 'float', label: 'Horizon', group: 'light', hint: 'Where the reflected horizon crosses the letters.', default: 0.1, min: -0.6, max: 0.6, rand: [-0.15, 0.3] },
      shine: { type: 'float', label: 'Sparkle', group: 'light', default: 0.7, min: 0, max: 1, rand: [0.4, 1] },
      floor: { type: 'bool', label: 'Grid floor', group: 'shape', default: true, rand: 0.6 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#0c0820' },
    },
    texts: {
      word: (p) => ({ text: String(p.text || 'CHROME'), size: 0.34, weight: Number(p.weight), italic: Boolean(p.italic), fitWidth: 0.8, y: 0.45 }),
    },
    passes: [
      {
        name: 'blurX',
        scale: 0.5,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  float r = 0.022 * u_bevel * u_resolution.y / u_resolution.x;
  float sum = 0.0, wsum = 0.0;
  for (int i = -10; i <= 10; i++) {
    float x = float(i) / 10.0;
    float w = exp(-x * x * 3.0);
    sum += textAt(u_word, uv + vec2(x * r, 0.0)) * w;
    wsum += w;
  }
  return vec4(sum / wsum, 0.0, 0.0, 1.0);
}`,
      },
      {
        name: 'blurY',
        scale: 0.5,
        frag: /* glsl */ `
vec4 process(vec2 uv, vec2 fragCoord) {
  float r = 0.022 * u_bevel;
  float sum = 0.0, wsum = 0.0;
  for (int i = -10; i <= 10; i++) {
    float y = float(i) / 10.0;
    float w = exp(-y * y * 3.0);
    sum += P(u_blurX, uv + vec2(0.0, y * r)).r * w;
    wsum += w;
  }
  return vec4(sum / wsum, 0.0, 0.0, 1.0);
}`,
      },
    ],
    frag: /* glsl */ `
vec3 pal(float t) { return toLinear(ramp(t)); }
float height(vec2 uv) { return P(u_blurY, uv).r; }

vec3 rolloff(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.8) {
    float np = 0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) / 0.2));
    vec3 s = c * (np / peak);
    float w = clamp((peak - 0.8) / 3.0, 0.0, 1.0);
    c = mix(s, vec3(np), w * w);
  }
  return c;
}

// The chrome's world: a deep sky fading to a white glare at the horizon, a dark line, then a warm
// desert falling away to shadow. 't' above 0 is sky.
vec3 world(float t, float side) {
  vec3 col;
  if (t > 0.0) {
    col = mix(pal(0.25), pal(0.0), smoothstep(0.0, 0.8, t));
    col += pal(0.5) * 1.6 * exp(-t * 16.0);
    col += pal(0.5) * 0.35 * smoothstep(0.6, 0.95, side);
  } else {
    col = mix(pal(0.72), pal(1.0), smoothstep(0.0, 0.55, -t));
    col *= 0.25 + 0.75 * smoothstep(0.0, 0.05, -t);
    col += pal(0.72) * 0.6 * exp(t * 10.0) * smoothstep(0.0, 0.03, -t);
  }
  return col;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 ax = aspect();
  float a = TAU * fract(cyc(0.1 * u_speed) * u_phase);
  vec3 bgc = toLinear(u_background);

  // Background: dusk gradient, horizon glow and an optional neon floor.
  float hz = 0.62;
  vec3 col = mix(bgc * 1.6, bgc * 0.6, uv.y);
  col += pal(0.72) * 0.25 * exp(-abs(uv.y - hz) * 18.0);
  if (u_floor && uv.y > hz) {
    float d = uv.y - hz;
    float z = 0.35 / d;
    vec2 g = vec2((uv.x - 0.5) * ax.x * z * 5.0, z * 1.6 + fract(cyc(0.1 * u_speed) * u_phase));
    vec2 w = fwidth(g);
    vec2 l = abs(fract(g) - 0.5) / max(w, vec2(1e-5));
    float lw = max(0.6, 1.3 * u_unit);
    float line = 1.0 - smoothstep(lw - 0.5, lw + 0.5, min(l.x, l.y));
    col = mix(col, pal(0.72) * 1.3, line * smoothstep(0.0, 0.12, d) * 0.8);
  }

  float cov = textAt(u_word, uv);
  // Drop shadow and a dark keyline around the letters.
  float sh = height(uv - vec2(0.008 / ax.x, 0.018));
  col *= 1.0 - 0.65 * smoothstep(0.05, 0.6, sh) * (1.0 - cov);
  float ow = 0.0045;
  float dil = 0.0;
  for (int i = 0; i < 8; i++) {
    float t = float(i) * TAU / 8.0;
    dil = max(dil, textAt(u_word, uv + vec2(cos(t) / ax.x, sin(t)) * ow));
  }
  col = mix(col, vec3(0.006, 0.005, 0.012), dil * (1.0 - cov));

  // The chrome face.
  float e = 0.006;
  float gx = height(uv + vec2(e / ax.x, 0.0)) - height(uv - vec2(e / ax.x, 0.0));
  float gy = height(uv + vec2(0.0, e)) - height(uv - vec2(0.0, e));
  vec3 n = normalize(vec3(-gx, gy, 0.22 + 0.25 * u_bevel));
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  float across = (uv.y - 0.45) / 0.13;   // -1 at the cap line, +1 at the baseline
  float t = r.y * 1.3 - across * 0.55 + u_horizon + 0.08 * sin(a);
  vec3 chrome = world(t, abs(r.x));
  // Rim light where the bevel turns away.
  chrome += pal(0.5) * 0.5 * pow(1.0 - n.z, 3.0);
  // A glint sweeping across once per loop.
  float sweep = mix(-0.4, ax.x + 0.4, fract(a / TAU + 0.15) * 1.6);
  float band = exp(-pow((uv.x * ax.x - (uv.y - 0.45) * 0.5 - sweep) * 9.0, 2.0));
  chrome += vec3(1.2) * band * 0.7;
  col = mix(col, chrome, cov);

  // Four-point stars that flash on the bevels.
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec2 sp = vec2(0.5 + (hash21(vec2(fi, floor(u_seed))) - 0.5) * 0.75, 0.45 + (hash21(vec2(fi + 9.0, floor(u_seed))) - 0.5) * 0.24);
    float edge = height(sp);
    float on = smoothstep(0.15, 0.35, edge) * smoothstep(0.85, 0.6, edge);
    float flash = pow(max(0.0, sin(a * 2.0 + fi * 2.4)), 12.0) * on * u_shine;
    vec2 d = (uv - sp) * ax;
    float star = exp(-abs(d.x) * 260.0) * exp(-abs(d.y) * 26.0) + exp(-abs(d.y) * 260.0) * exp(-abs(d.x) * 26.0);
    star += exp(-dot(d, d) * 6000.0);
    col += vec3(1.0, 0.97, 0.92) * star * flash * 2.0;
  }
  return vec4(toSrgb(rolloff(col)), 1.0);
}
`,
  }),
];
