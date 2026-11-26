import { defineShader } from '@/engine/shader';
import { LIGHT } from './common';

/**
 * A plasma ball: glowing filaments of electric discharge reach from a central electrode to the
 * glass, writhing and wandering over its surface, forking where they touch it. Thin white-hot
 * cores sit inside coloured glow; the glass catches a faint rim and a window reflection.
 */
export const generators = [
  defineShader({
    id: 'light.plasma',
    name: 'Plasma ball',
    palette: { mode: 'ramp', min: 2, max: 5, default: ['#3b2bff', '#b03bff', '#ff4fd8', '#ffd1f4'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      arcs: { type: 'int', label: 'Filaments', group: 'shape', default: 7, min: 2, max: 10, rand: [5, 9] },
      size: { type: 'float', label: 'Ball size', group: 'shape', default: 1, min: 0.6, max: 1.3, rand: [0.9, 1.1] },
      jagged: { type: 'float', label: 'Crackle', group: 'distort', hint: 'How jagged and twisting the filaments are.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      glow: { type: 'float', label: 'Glow', group: 'light', default: 1, min: 0.3, max: 2, rand: [0.8, 1.3] },
      glass: { type: 'float', label: 'Glass', group: 'light', hint: 'How much the glass globe shows.', default: 0.7, min: 0, max: 1, rand: [0.5, 0.9] },
      background: { type: 'color', label: 'Background', group: 'color', default: '#05040a' },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
${LIGHT}
float segDist(vec2 p, vec2 a, vec2 b, out float h) { vec2 pa = p - a, ba = b - a; h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0); return length(pa - ba * h); }

// Sideways offset of filament 'id' at position t (0 at the electrode, 1 at the glass).
float wiggle(float t, float id, float ph, float jag) {
  float w = sin(t * 5.1 + ph + id * 2.3) * 0.5 + sin(t * 11.7 - ph * 2.0 + id * 1.7) * 0.28 * jag + sin(t * 23.3 + ph * 3.0 + id * 4.1) * 0.12 * jag;
  // Small kinks that change in steps along the filament.
  float frames = floor(12.0 * min(u_speed, 3.0) + 0.5);
  w += (hash11(floor(t * 18.0) + id * 57.0 + floor(fract(u_phase) * frames) * 7.0) - 0.5) * 0.18 * jag;
  return w * sin(PI * t);
}

// Distance from p to one filament, sampled as a chain of segments; 'along' is how far along it the closest point lies.
float filament(vec2 p, vec2 a, vec2 b, float amp, float id, float ph, float jag, int steps, out float along) {
  vec2 dir = b - a;
  vec2 nrm = normalize(vec2(-dir.y, dir.x));
  float best = 1e9;
  along = 0.0;
  vec2 prev = a;
  for (int k = 1; k <= 18; k++) {
    if (k > steps) break;
    float t = float(k) / float(steps);
    vec2 cur = a + dir * t + nrm * amp * wiggle(t, id, ph, jag);
    float h;
    float d = segDist(p, prev, cur, h);
    if (d < best) { best = d; along = (float(k - 1) + h) / float(steps); }
    prev = cur;
  }
  return best;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 c = vec2(0.5 * asp.x, 0.46);
  vec2 p = uv * asp - c;
  float s = floor(u_seed);
  float R = 0.34 * u_size;
  float core = 0.045 * u_size;
  float n = float(u_arcs);
  float trav = 0.9 * min(u_speed, 3.0);
  float px = 1.0 / u_resolution.y;

  vec3 light = vec3(0.0);
  float hot = 0.0;
  for (int i = 0; i < 10; i++) {
    if (i >= u_arcs) break;
    float f = float(i);
    float h1 = hash11(f * 7.0 + s * 3.0 + 1.0), h2 = hash11(f * 11.0 + s * 5.0 + 2.0);
    // Where it touches the glass wanders around the ball; some reach toward or away from you, so they look shorter.
    float ang = TAU * (f + 0.6 * h1) / n + 0.9 * circleNoise(vec2(f * 3.1 + s, 1.0), 0.6 * trav, cyc(0.08 * u_speed));
    float depth = 0.72 + 0.28 * sin(TAU * (cyc(0.06 * u_speed) * u_phase + h2));
    vec2 end = R * depth * vec2(cos(ang), sin(ang));
    vec2 start = core * 0.8 * normalize(end);
    float ph = TAU * cyc(0.15 * u_speed) * u_phase + h1 * 10.0;
    float amp = 0.07 * R * (0.6 + u_jagged);
    float along;
    float d = filament(p, start, end, amp, f + s, ph, u_jagged, 18, along);
    // A fork near the glass.
    vec2 forkStart = start + (end - start) * 0.62;
    vec2 forkEnd = R * depth * vec2(cos(ang + 0.22 + 0.1 * h2), sin(ang + 0.22 + 0.1 * h2));
    float a2;
    float d2 = filament(p, forkStart, forkEnd, amp * 0.6, f + s + 31.0, ph + 1.3, u_jagged, 7, a2);
    float fork = d2 < d ? 1.0 : 0.0;
    float dd = min(d, d2);
    float t = mix(along, 0.62 + 0.38 * a2, fork);
    // Thinner and fainter toward the glass; deeper filaments are dimmer.
    float w = mix(0.0032, 0.0016, t) * (0.8 + 0.4 * depth);
    float bright = (0.75 + 0.25 * depth) * (fork > 0.5 ? 0.7 : 1.0);
    vec3 col = toLinear(ramp(0.25 + 0.6 * t * depth));
    float coreL = exp(-dd * dd / (w * w));
    light += (mix(col, vec3(1.0), 0.75) * coreL * 1.6 + col * (0.45 * exp(-dd / 0.006) + 0.16 * exp(-dd / 0.03))) * bright;
    hot = max(hot, coreL);
    // The spot where it touches the glass.
    float de = length(p - end);
    light += col * (0.6 * exp(-de / 0.012) + 0.2 * exp(-de / 0.05)) * depth;
  }
  light *= u_glow;

  float r = length(p);
  vec3 gas = toLinear(ramp(0.15));
  // Electrode: a small bright ball at the centre.
  light += mix(toLinear(ramp(0.7)), vec3(1.0), 0.6) * (smoothstep(core, core - px * 1.5, r) * 1.4 + 0.6 * exp(-max(r - core, 0.0) / 0.02));
  // Faint glowing gas filling the globe.
  float inside = smoothstep(R, R - px * 1.5, r);
  light += gas * inside * (0.05 + 0.12 * exp(-r / (0.4 * R)));

  vec3 bg = toLinear(u_background) * (1.0 - 0.4 * length(uv - 0.5));
  // Base: a dark stand under the globe, catching the glow on its rim.
  vec2 b = p - vec2(0.0, R + 0.08);
  float standW = mix(0.13, 0.2, clamp((b.y + 0.09) / 0.2, 0.0, 1.0)) * u_size;
  float stand = smoothstep(px, -px, max(abs(b.x) - standW, abs(b.y) - 0.09)) * step(-0.09, b.y);
  vec3 col = bg;
  vec3 standCol = vec3(0.0025) + gas * 0.05 * exp(-max(b.y + 0.09, 0.0) * 30.0) + vec3(0.002) * (abs(b.x) / standW);
  col = mix(col, standCol, stand);

  // Glass: a thin bright rim, a soft window reflection, a little darkening at the edge.
  float rim = exp(-abs(r - R) / (0.004 * u_size)) * 0.25 + exp(-max(R - r, 0.0) / 0.04) * inside * 0.05;
  vec2 hl = (p - vec2(-0.45, -0.5) * R) / R;
  float refl = exp(-pow(length(hl * vec2(1.0, 1.6)) / 0.28, 2.0)) * inside;
  col += (vec3(0.6, 0.62, 0.8) * rim + vec3(0.9) * refl * 0.08) * u_glass;
  col += light * (1.0 - stand);
  col = rolloff(col);
  return vec4(toSrgb(col) + dither(fragCoord), 1.0);
}
`,
  }),
];
