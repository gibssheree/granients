import { defineShader } from '@/engine/shader';
import { PALETTE_LIT } from './glsl';

/**
 * The inside of a lava lamp: wax blobs rise from a pool at the bottom, stretch as they travel,
 * join the pool at the top and sink again, lit by the warm bulb underneath. Shapes are a
 * smooth union of distance fields, so blobs neck and pinch as they leave the pools.
 */
export const generators = [
  defineShader({
    id: 'liquid.lavalamp',
    name: 'Lava lamp',
    palette: { mode: 'ramp', min: 3, max: 8, default: ['#1d0638', '#6a0f58', '#ff3b2f', '#ff9a1f', '#ffe27a'], moods: ['warm', 'vivid', 'cool', 'soft'] },
    params: {
      blobs: { type: 'int', label: 'Blobs', group: 'shape', default: 7, min: 2, max: 12, rand: [5, 9], animatable: false },
      size: { type: 'float', label: 'Blob size', group: 'shape', default: 0.11, min: 0.05, max: 0.2, rand: [0.09, 0.14] },
      merge: { type: 'float', label: 'Stickiness', group: 'shape', hint: 'How readily blobs join each other and the pools.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.8] },
      glow: { type: 'float', label: 'Bulb glow', group: 'light', hint: 'Warm light rising from the bottom.', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      glass: { type: 'float', label: 'Glass', group: 'light', hint: 'Curved-glass shading and reflections at the sides.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${PALETTE_LIT}
float lavaSmin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

// Leaves a distance alone outside the wax and levels it off inside, 'lip' deep.
float lavaLevel(float d, float lip) {
  return d >= 0.0 ? d : -lip * (1.0 - exp(d / lip));
}

// Distance to the wax surface (negative inside). Near the surface it is a true distance; deep
// inside it levels off smoothly, so its slope can be used directly as the tilt of a rounded surface.
// p is x: 0..aspect, y: 0..1.
float lavaField(vec2 p) {
  float ar = u_resolution.x / u_resolution.y;
  float s = floor(u_seed);
  float k = 0.035 + 0.11 * u_merge;
  float a = TAU * fract(cyc(0.05 * u_speed) * u_phase);
  float bottom = 0.915 + 0.022 * sin(p.x * 5.0 + a + mod(s, TAU)) + 0.012 * sin(p.x * 11.0 - 2.0 * a + mod(1.3 * s, TAU));
  float top = 0.075 + 0.02 * sin(p.x * 4.0 - a + mod(2.1 * s, TAU)) + 0.01 * sin(p.x * 9.0 + 2.0 * a + mod(0.7 * s, TAU));
  // Pools: flat inside, with a rounded lip.
  float d = lavaSmin(lavaLevel(bottom - p.y, 0.05), lavaLevel(p.y - top, 0.05), k);
  float n = float(u_blobs);
  for (int i = 0; i < 12; i++) {
    if (i >= u_blobs) break;
    float f = float(i);
    float h1 = hash11(f * 7.0 + 1.0 + s), h2 = hash11(f * 13.0 + 5.0 + s), h3 = hash11(f * 17.0 + 9.0 + s);
    float th = TAU * (fract(cyc((0.035 + 0.035 * h1) * u_speed) * u_phase) + h2);
    float sway = 0.035 * sin(TAU * (fract(cyc(0.06 * u_speed) * u_phase) + h3));
    vec2 c = vec2(ar * ((f + 0.5 + (h3 - 0.5) * 0.7) / n) + sway, 0.5 - 0.47 * sin(th));
    // Fastest in the middle of the journey, so that is where a blob is most stretched.
    float sy = 1.0 + 0.4 * abs(cos(th));
    vec2 q = (p - c) / vec2(1.0 / sqrt(sy), sy);
    float r = u_size * (0.6 + 0.75 * h1) * (1.0 + 0.1 * sin(2.0 * th + h2 * TAU));
    // A dome: level at the centre, an ordinary distance from the rim outward.
    float lq = length(q);
    d = lavaSmin(d, (lq >= r ? lq - r : (lq * lq - r * r) / (2.0 * r)) / sqrt(sy), k);
  }
  return d;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect();
  float d = lavaField(p);
  float e = 0.004;
  vec2 g = vec2(lavaField(p + vec2(e, 0.0)) - d, lavaField(p + vec2(0.0, e)) - d) / e;
  float px = 1.0 / u_resolution.y;
  float wax = smoothstep(px, -px, d / max(length(g), 0.3));

  // The slope of the field is the sideways tilt of the wax surface: none in the middle of a
  // blob, vertical at its rim.
  float tilt = min(length(g), 1.0);
  vec3 n = normalize(vec3(g / max(length(g), 1e-4) * tilt, sqrt(1.0 - tilt * tilt) + 0.06));

  // The liquid: dark at the top, glowing near the bulb.
  vec3 deep = paletteLit(0.04, 0.003);
  vec3 warm = paletteLit(0.36, 0.075);
  float heat = pow(uv.y, 1.7);
  float bulb = exp(-dot((uv - vec2(0.5, 1.08)) * vec2(1.3, 1.0), (uv - vec2(0.5, 1.08)) * vec2(1.3, 1.0)) * 2.2);
  vec3 liquid = mix(deep, warm, clamp(heat * 0.55 + bulb * 0.9, 0.0, 1.0) * (0.25 + 0.75 * u_glow));

  // The wax: hotter and brighter underneath, where the light comes from.
  float hot = clamp(0.2 + 0.6 * uv.y + 0.3 * n.y, 0.0, 1.0);
  vec3 waxCol = paletteLit(mix(0.55, 1.0, hot), mix(0.2, 0.74, hot));
  float lit = 0.6 + 0.4 * dot(n, normalize(vec3(0.0, 0.76, 0.65)));
  waxCol *= mix(0.9, lit, 0.85);
  waxCol += warm * 0.18 * heat * u_glow;
  float sheen = pow(max(reflect(-normalize(vec3(-0.5, -0.55, 0.67)), n).z, 0.0), 22.0);
  waxCol += vec3(1.0, 0.94, 0.86) * sheen * 0.16;

  // Wax lights up the liquid right next to it.
  liquid += paletteLit(0.8, 0.5) * exp(-max(d, 0.0) * 22.0) * 0.16 * (0.4 + 0.6 * u_glow);

  vec3 col = mix(liquid, waxCol, wax);

  // Curved glass: darker toward the sides, with two soft reflections of the room.
  float gx = abs(uv.x - 0.5) * 2.0;
  col *= 1.0 - 0.72 * u_glass * pow(gx, 3.5);
  float fall = smoothstep(0.02, 0.4, uv.y) * smoothstep(0.98, 0.5, uv.y);
  float streak = exp(-pow((uv.x - 0.075) / 0.026, 2.0)) * 0.6 + exp(-pow((uv.x - 0.945) / 0.012, 2.0)) * 0.3;
  col += vec3(1.0, 0.95, 0.9) * streak * fall * u_glass * 0.075;

  float peak = max(col.r, max(col.g, col.b));
  if (peak > 0.8) col *= (0.8 + 0.2 * (1.0 - exp(-(peak - 0.8) / 0.2))) / peak;
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
