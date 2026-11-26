import { defineShader } from '@/engine/shader';

/**
 * Domain colouring of a complex function: every point z of the plane is coloured by the value
 * f(z), its angle mapped round the palette and its size drawn as rings. The function is a ratio
 * of seeded zeros and poles, which orbit slowly so the whole field flows; colour wheels spin
 * around the zeros and the poles, and lines of equal angle stream between them.
 */
export const generators = [
  defineShader({
    id: 'generative.domainColoring',
    name: 'Domain colouring',
    palette: { mode: 'discrete', min: 3, max: 8, default: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'] },
    params: {
      style: {
        type: 'select',
        label: 'Style',
        group: 'texture',
        default: 'rings',
        options: [
          { value: 'rings', label: 'Colour wheel and rings' },
          { value: 'grid', label: 'Conformal grid' },
          { value: 'smooth', label: 'Smooth' },
        ],
        rand: ['rings', 'rings', 'grid', 'smooth'],
      },
      zeros: { type: 'int', label: 'Zeros', group: 'shape', hint: 'Points where the colours swirl one way.', default: 3, min: 1, max: 6, rand: [2, 4] },
      poles: { type: 'int', label: 'Poles', group: 'shape', hint: 'Points where they swirl the other way.', default: 2, min: 0, max: 6, rand: [1, 3] },
      spread: { type: 'float', label: 'Spread', group: 'shape', default: 1, min: 0.3, max: 2, rand: [0.7, 1.3] },
      rings: { type: 'float', label: 'Ring density', group: 'texture', default: 1, min: 0.2, max: 4, rand: [0.6, 1.6] },
      lines: { type: 'int', label: 'Angle lines', group: 'texture', default: 12, min: 0, max: 36, rand: [6, 18] },
      contrast: { type: 'float', label: 'Contrast', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.5] },
    },
    frag: /* glsl */ `
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / max(dot(b, b), 1e-12); }

vec2 point(int i, float kind, float s, float turn) {
  float f = float(i);
  vec2 h = vec2(hash11(f * 7.0 + kind * 31.0 + s), hash11(f * 13.0 + kind * 17.0 + s + 5.0));
  vec2 c = (h - 0.5) * vec2(2.2, 1.4) * u_spread;
  float r = 0.12 + 0.18 * hash11(f * 3.0 + kind * 5.0 + s + 9.0);
  float dir = hash11(f + kind * 11.0 + s) > 0.5 ? 1.0 : -1.0;
  float a = turn * dir + TAU * h.x;
  return c + r * vec2(cos(a), sin(a));
}

// Screen-space width of an angle-like value that jumps by 'period' across the branch cut.
float wrapWidth(float a, float period) {
  float dx = dFdx(a);
  float dy = dFdy(a);
  dx -= period * floor(dx / period + 0.5);
  dy -= period * floor(dy / period + 0.5);
  return abs(dx) + abs(dy);
}

// Colour round the palette as a closed loop.
vec3 wheel(float t) {
  int n = max(u_colorCount, 1);
  float x = fract(t) * float(n);
  int i = int(floor(x));
  float f = smoothstep(0.0, 1.0, fract(x));
  return mix(toLinear(u_colors[i % n]), toLinear(u_colors[(i + 1) % n]), f);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float s = floor(u_seed);
  float turn = TAU * cyc(0.03 * u_speed) * u_phase;
  vec2 z = (uv - 0.5) * aspect() * 2.6;
  z.y = -z.y;
  vec2 w = vec2(1.0, 0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= u_zeros) break;
    w = cmul(w, z - point(i, 0.0, s, turn));
  }
  vec2 den = vec2(1.0, 0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= u_poles) break;
    den = cmul(den, z - point(i, 1.0, s, turn));
  }
  w = cdiv(w, den);
  float arg = atan(w.y, w.x) / TAU;
  float lm = log2(max(length(w), 1e-12));
  vec3 col = wheel(arg + hash11(s + 2.0));

  if (u_style == 0) {
    // Rings of equal size: a sawtooth in brightness on log|f|.
    float r = fract(lm * u_rings);
    float aa = fwidth(lm * u_rings);
    float saw = r * (1.0 - smoothstep(1.0 - aa, 1.0, r));
    col *= mix(1.0, 0.55 + 0.45 * saw, u_contrast);
  } else if (u_style == 1) {
    // Conformal grid: a chequerboard in (log|f|, angle).
    float a = arg * float(max(u_lines, 2));
    float b = lm * u_rings * 1.5;
    vec2 g = vec2(a, b);
    vec2 fw = max(vec2(wrapWidth(a, float(max(u_lines, 2))), fwidth(b)), vec2(1e-4));
    vec2 sq = clamp((abs(fract(g) - 0.5) - 0.25) / fw, -0.5, 0.5);
    float chk = 0.5 - 2.0 * sq.x * sq.y;
    col *= mix(1.0, 0.45 + 0.55 * chk, u_contrast);
  } else {
    col *= mix(1.0, 0.7 + 0.3 * (0.5 + 0.5 * tanh(lm * 0.4)), u_contrast);
  }

  if (u_lines > 0 && u_style != 1) {
    float a = arg * float(u_lines);
    float d = abs(fract(a + 0.5) - 0.5) / max(wrapWidth(a, float(u_lines)), 1e-4);
    col *= mix(1.0, 0.25 + 0.75 * smoothstep(0.0, 1.4, d), 0.65 * u_contrast);
  }
  // Soften the infinitely busy points where the zeros and poles sit.
  float busy = clamp(fwidth(lm) * 0.5, 0.0, 1.0);
  col = mix(col, wheel(arg + hash11(s + 2.0)) * 0.7, busy);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
