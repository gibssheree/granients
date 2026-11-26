import { defineShader } from '@/engine/shader';

/**
 * Looks at the picture beneath through moving water. A height field of travelling waves bends
 * each ray by its slope (refraction) and splits colours slightly; where the surface curves like a
 * lens it gathers light into the bright, shifting net you see on the floor of a pool.
 */
export const generators = [
  defineShader({
    id: 'liquid.distortion',
    name: 'Liquid distortion',
    effect: true,
    // Reads the picture away from its own position, so it cannot be rendered in separate tiles.
    caps: { tile: 'none' },
    params: {
      amount: { type: 'float', label: 'Amount', group: 'distort', hint: 'How far the picture is bent.', default: 0.6, min: 0, max: 1.5, rand: [0.4, 0.9] },
      scale: { type: 'float', label: 'Wave size', group: 'distort', hint: 'Small values give broad swells, large values fine ripples.', default: 1, min: 0.3, max: 4, rand: [0.7, 1.7] },
      chop: { type: 'float', label: 'Choppiness', group: 'distort', hint: 'Adds smaller, irregular ripples on top of the swell.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.65] },
      fringe: { type: 'float', label: 'Colour fringing', group: 'color', hint: 'Splits colours slightly, as a prism does.', default: 0.3, min: 0, max: 1, rand: [0.1, 0.5] },
      shine: { type: 'float', label: 'Light net', group: 'light', hint: 'Bright lines where the waves focus the light.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.5] },
    },
    frag: /* glsl */ `
float waterHeight(vec2 p) {
  float sd = floor(u_seed);
  float h = 0.0;
  // Waves travelling in different directions, each a whole number of cycles per loop, bent
  // sideways by their neighbours so the crests are never straight lines.
  for (int i = 0; i < 6; i++) {
    float f = float(i);
    float ang = (f + hash11(f * 3.0 + 1.0 + sd)) * 2.399963;        // spread around the compass
    vec2 dir = vec2(cos(ang), sin(ang));
    float freq = 1.5 + 0.85 * f;
    float bend = 0.55 * sin(dot(p, vec2(-dir.y, dir.x)) * (0.7 + 0.2 * f) + f * 2.1 + TAU * fract(cyc(0.05 * u_speed) * u_phase));
    float turn = TAU * fract(cyc((0.09 + 0.045 * f) * u_speed) * u_phase);
    h += sin(dot(p, dir) * freq + bend - turn + f * 1.7) / (1.0 + 0.75 * f);
  }
  h *= 0.4;
  h += u_chop * 0.22 * loopFbm(p * 1.9 + 5.0 + sd * 0.37, 0.12 * u_speed * u_duration, 2);
  return h;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 p = uv * aspect() * u_scale * 3.0;
  float e = 0.04;
  float h = waterHeight(p);
  float hl = waterHeight(p - vec2(e, 0.0)), hr = waterHeight(p + vec2(e, 0.0));
  float hu = waterHeight(p - vec2(0.0, e)), hd = waterHeight(p + vec2(0.0, e));
  float hdiag = waterHeight(p + vec2(e, e)) + waterHeight(p - vec2(e, e)) - waterHeight(p + vec2(e, -e)) - waterHeight(p + vec2(-e, e));
  vec2 slope = vec2(hr - hl, hd - hu) / (2.0 * e);
  // How the surface curves: along x, along y, and the twist between them.
  float hxx = (hl + hr - 2.0 * h) / (e * e), hyy = (hu + hd - 2.0 * h) / (e * e), hxy = hdiag / (4.0 * e * e);
  vec2 bend = slope * u_amount * 0.045 / aspect();

  float split = 0.35 * u_fringe;
  vec4 mid = backdrop(clamp(uv + bend, 0.0, 1.0));
  vec3 col = vec3(
    backdrop(clamp(uv + bend * (1.0 + split), 0.0, 1.0)).r,
    mid.g,
    backdrop(clamp(uv + bend * (1.0 - split), 0.0, 1.0)).b);

  // Rays of light bent by the same surface land closer together in some places and further
  // apart in others. How much a small patch of light shrinks is the brightness there, and where
  // it shrinks to nothing you get the thin bright lines of a caustic.
  float strength = u_shine * min(u_amount * 2.5, 1.0);
  float reach = 0.26;
  float spot = (1.0 + reach * hxx) * (1.0 + reach * hyy) - reach * reach * hxy * hxy;
  float gain = min(1.0 / (abs(spot) + 0.18), 4.2);
  col *= mix(1.0, 0.9 + 0.085 * gain, strength);
  col += (0.3 + 0.7 * col) * max(gain - 2.0, 0.0) * strength * 0.05;
  return vec4(col, mid.a);
}
`,
  }),
];
