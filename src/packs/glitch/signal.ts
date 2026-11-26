import { defineShader } from '@/engine/shader';
import { GLITCH } from './common';

/**
 * Faults of analogue and digital signals: tape, tube screens, broken sync, radio interference
 * and sensor noise. All but the noise read the picture away from their own pixel, so they
 * cannot be rendered in separate tiles.
 */

/**
 * A worn VHS tape: colour smeared to the right of everything, haloed edges, wobbling lines,
 * a tracking band of torn lines and static, the ragged head-switching strip at the bottom,
 * white dropouts and washed-out colour.
 */
const vhs = defineShader({
  id: 'glitch.vhs',
  name: 'VHS',
  effect: true,
  caps: { tile: 'none' },
  params: {
    bleed: { type: 'float', label: 'Colour bleed', group: 'color', hint: 'Colour smears to the right of shapes, as tape stores it at low detail.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
    tracking: { type: 'float', label: 'Tracking error', group: 'distort', hint: 'A band of torn, noisy lines travelling through the picture.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
    jitter: { type: 'float', label: 'Wobble', group: 'distort', hint: 'Lines shiver sideways.', default: 0.4, min: 0, max: 1, rand: [0.25, 0.6] },
    noise: { type: 'float', label: 'Tape noise', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.25, 0.55] },
    dropouts: { type: 'float', label: 'Dropouts', group: 'texture', hint: 'Short white streaks where the tape lost its coating.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    soft: { type: 'float', label: 'Softness', group: 'texture', hint: 'Blur with bright and dark halos around edges.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    wash: { type: 'float', label: 'Faded colour', group: 'color', default: 0.4, min: 0, max: 1, rand: [0.25, 0.55] },
    speed: { type: 'float', label: 'Speed', group: 'motion', hint: '0 pauses the tape.', default: 1, min: 0, max: 2, rand: [0.7, 1.3] },
  },
  frag: /* glsl */ `
${GLITCH}

vec3 yiqAt(vec2 uv) { return toYiq(under(uv).rgb); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(30.0 * u_speed);            // video frames
  float lines = 486.0;                         // visible lines of a tape frame
  float line = floor(uv.y * lines);
  float px = 1.0 / u_resolution.x;

  // Wobble: a slow sway down the frame plus a shiver per line, new every frame.
  float shift = (sin(uv.y * 8.0 + TAU * rnd(k, 1.0)) * 0.0016 + (cellRnd(vec2(line, 0.0), k, 2.0) - 0.5) * 0.0024) * u_jitter;

  // The tracking band creeps up the picture; inside it lines tear and fill with static.
  float bandY = fract(0.85 - cyc(0.045 * u_speed) * u_phase + 0.2 * hash11(seedInt()));
  float d = uv.y - bandY;
  d -= floor(d + 0.5);
  float bandW = 0.035 + 0.03 * rnd(floor(k / 8.0), 3.0);
  float band = exp(-d * d / (bandW * bandW)) * u_tracking;
  shift += band * (cellRnd(vec2(line, 1.0), k, 4.0) - 0.25) * 0.06;

  // Head switching: the last lines of the frame are dragged sideways.
  float head = smoothstep(0.968, 0.982, uv.y);
  shift += head * (0.012 + 0.03 * cellRnd(vec2(line, 2.0), k, 5.0));
  vec2 st = vec2(uv.x + shift, uv.y);

  // Brightness: softened, with a halo where tape players sharpen edges.
  vec3 c0 = yiqAt(st);
  float w1 = 1.6 * u_unit * px, w2 = 5.0 * u_unit * px;
  float near = (yiqAt(st - vec2(w1, 0.0)).x + yiqAt(st + vec2(w1, 0.0)).x) * 0.5;
  float far = (yiqAt(st - vec2(w2, 0.0)).x + yiqAt(st + vec2(w2, 0.0)).x) * 0.5;
  float y = mix(c0.x, (c0.x + near) * 0.5, u_soft);
  y += (y - far) * 0.9 * u_soft;

  // Colour: stored at a fraction of the detail and late, so it smears off to the right.
  float width = (0.004 + 0.03 * u_bleed);
  float delay = (0.002 + 0.01 * u_bleed);
  vec2 iq = vec2(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 9; i++) {
    float t = float(i) / 8.0;
    float w = exp(-3.0 * t);
    iq += yiqAt(st - vec2(delay + t * width, 0.0)).yz * w;
    wsum += w;
  }
  iq /= wsum;
  iq = mix(c0.yz, iq, min(1.0, 0.4 + u_bleed));

  // Tape noise: horizontal streaks, plus snow in the tracking band and at the bottom.
  float seg = floor(fragCoord.x / (7.0 * u_unit));
  float streak = cellRnd(vec2(seg, line), k, 6.0) - 0.5;
  float fine = cellRnd(floor(fragCoord / max(u_unit * 1.5, 1.0)), k, 7.0) - 0.5;
  y += (streak * 0.06 + fine * 0.05) * u_noise;
  float snow = clamp(band * 1.3 + head * 0.8, 0.0, 1.0);
  float speck = step(0.6, cellRnd(vec2(floor(fragCoord.x / (3.0 * u_unit)), line), k, 8.0));
  y = mix(y, 0.25 + 0.75 * speck * cellRnd(vec2(seg, line), k, 9.0), snow * 0.8);
  iq *= 1.0 - snow * 0.7;

  // Dropouts: short white streaks, a different few every frame.
  vec2 dr = cellRnd2(vec2(line, 3.0), k, 10.0);
  if (dr.x < 0.012 * u_dropouts) {
    float x0 = dr.y, len = 0.02 + 0.12 * cellRnd(vec2(line, 4.0), k, 11.0);
    float t = (uv.x - x0) / len;
    if (t > 0.0 && t < 1.0) y = mix(y, 1.0, 0.85 * (1.0 - t * t));
  }

  vec3 col = fromYiq(vec3(y, iq * (1.0 - 0.35 * u_wash)));
  // Faded tape: lifted blacks, softer whites and a slight warm cast.
  col = mix(col, col * vec3(0.92, 0.9, 0.82) + vec3(0.06, 0.05, 0.07), u_wash);
  return vec4(rolloff(col), under(st).a);
}
`,
});

/**
 * An old tube television: the picture bulges on curved glass inside a dark bezel, drawn as
 * glowing scanlines that swell where the picture is bright, through a fine mask of red, green
 * and blue phosphors, with a soft glow, a glass reflection and a slight unsteady flicker.
 */
const crt = defineShader({
  id: 'glitch.crt',
  name: 'CRT screen',
  effect: true,
  caps: { tile: 'none' },
  params: {
    curve: { type: 'float', label: 'Curvature', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    lines: { type: 'float', label: 'Lines', group: 'shape', hint: 'Scanlines from top to bottom of the screen.', default: 240, min: 80, max: 600, step: 1, rand: [180, 300] },
    mask: {
      type: 'select',
      label: 'Phosphors',
      group: 'texture',
      default: 'grille',
      options: [
        { value: 'grille', label: 'Stripes (aperture grille)' },
        { value: 'dots', label: 'Dots (shadow mask)' },
        { value: 'slots', label: 'Slots' },
      ],
      rand: ['grille', 'dots', 'slots'],
    },
    maskStrength: { type: 'float', label: 'Phosphor strength', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.35, 0.65] },
    glow: { type: 'float', label: 'Glow', group: 'light', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
    vignette: { type: 'float', label: 'Dark corners', group: 'light', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
    bezel: { type: 'bool', label: 'Bezel', group: 'shape', hint: 'A dark plastic frame around the rounded screen.', default: true },
    flicker: { type: 'float', label: 'Flicker', group: 'motion', hint: 'The picture flickers, shivers and now and then hops by a line. 0 holds it still.', default: 0.4, min: 0, max: 1, rand: [0.25, 0.55] },
    static: { type: 'float', label: 'Static', group: 'texture', hint: 'Faint snow over the picture.', default: 0.25, min: 0, max: 1, rand: [0.1, 0.4] },
  },
  frag: /* glsl */ `
${GLITCH}

vec3 linePic(float row, float x, float lines) { return toLinear(under(vec2(x, (row + 0.5) / lines)).rgb); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  float k = stepAt(12.0 * (u_flicker > 0.0 ? 1.0 : 0.0));

  // The curved glass: points further from the middle reach further out into the picture.
  vec2 c = (uv - 0.5) * 2.0;
  vec2 ca = c * asp / length(asp);
  float bend = 0.16 * u_curve;
  vec2 w = c * (1.0 + bend * dot(ca, ca)) / (1.0 + 0.32 * bend);
  if (u_bezel) w *= 1.06;
  vec2 src = 0.5 + 0.5 * w;

  // Now and then the picture hops by one line, and it never quite holds still sideways.
  float hop = step(1.0 - 0.15 * u_flicker, rnd(k, 1.0)) * (rnd(k, 2.0) < 0.5 ? -1.0 : 1.0);
  src.x += (rnd(k, 4.0) - 0.5) * 0.004 * u_flicker;
  float lines = u_lines;
  float ly = src.y * lines - 0.5 + hop;
  float row = floor(ly), f = ly - row;
  vec3 a = linePic(row, src.x, lines), b = linePic(row + 1.0, src.x, lines);

  // Each line is a soft beam that grows wider where it is bright.
  float wa = mix(0.22, 0.42, sqrt(clamp(max(a.r, max(a.g, a.b)), 0.0, 1.0)));
  float wb = mix(0.22, 0.42, sqrt(clamp(max(b.r, max(b.g, b.b)), 0.0, 1.0)));
  vec3 col = a * exp(-f * f / (2.0 * wa * wa)) + b * exp(-(1.0 - f) * (1.0 - f) / (2.0 * wb * wb));
  float linePx = u_resolution.y / lines;
  // Lines too fine for the pixels blend into their average instead of a moiré.
  col = mix((a + b) * 0.5 * 0.85, col * 1.55, smoothstep(1.6, 3.2, linePx));

  // Phosphor mask, at the scale of one line.
  float pitch = max(linePx, 3.0);
  float mx = fragCoord.x / pitch;
  vec3 tri = 0.5 + 0.5 * cos(TAU * (mx - vec3(0.0, 1.0, 2.0) / 3.0));
  vec3 m = tri;
  if (u_mask == 1) {
    float rowOff = mod(floor(fragCoord.y / pitch), 2.0) * 0.5;
    m = 0.5 + 0.5 * cos(TAU * (mx + rowOff - vec3(0.0, 1.0, 2.0) / 3.0));
    float dotY = 0.5 + 0.5 * cos(TAU * fragCoord.y / pitch);
    m *= 0.55 + 0.45 * dotY;
  } else if (u_mask == 2) {
    float slot = mod(floor(mx) , 2.0) * 0.5;
    float sy = fract(fragCoord.y / (pitch * 2.0) + slot);
    m *= smoothstep(0.0, 0.12, sy) * smoothstep(1.0, 0.88, sy) * 0.4 + 0.6;
  }
  float maskVisible = u_maskStrength * smoothstep(2.0, 4.0, pitch);
  col *= mix(vec3(1.0), 0.35 + 1.3 * m, maskVisible);

  // Glow: light from the picture spreading through the glass.
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float an = float(i) * 0.785 + 0.3;
    glow += toLinear(under(src + vec2(cos(an), sin(an)) * 0.012 / asp).rgb);
  }
  col += glow / 8.0 * 0.35 * u_glow;

  // Flicker, faint snow, dark corners and the edge of the tube.
  col *= 1.0 - 0.1 * u_flicker * rnd(k, 3.0);
  float snowK = stepAt(24.0 * (u_static > 0.0 ? 1.0 : 0.0));
  col += (cellRnd(floor(fragCoord / max(1.5 * u_unit, 1.0)), snowK, 5.0) - 0.5) * 0.06 * u_static;
  vec2 e = abs(w);
  float vig = pow(max(e.x, 0.0), 6.0) + pow(max(e.y, 0.0), 6.0);
  col *= 1.0 - u_vignette * (0.25 * dot(ca, ca) + 0.5 * vig);

  // Rounded screen edge: outside it, the bezel.
  vec2 q = abs(w) - (1.0 - 0.08);
  float corner = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.08;
  float aa = 2.5 / u_resolution.y;
  float screen = 1.0 - smoothstep(-aa, aa, corner);
  if (!u_bezel) screen = 1.0 - smoothstep(-aa, aa, max(abs(w.x), abs(w.y)) - 1.0);

  // A faint reflection of a window on the glass.
  float sheen = smoothstep(0.55, 0.0, length((c - vec2(-0.45, -0.55)) * vec2(1.0, 1.6)));
  col += vec3(0.02, 0.022, 0.025) * sheen * (0.5 + u_curve);

  vec3 outCol = toSrgb(col);
  vec3 frame = vec3(0.045, 0.045, 0.05) * (1.0 - 0.4 * smoothstep(0.0, 0.15, corner));
  frame += vec3(0.05) * smoothstep(0.03, 0.0, abs(corner - 0.012)) * smoothstep(0.6, -0.6, c.y);
  outCol = mix(frame, outCol, screen);
  float alpha = mix(1.0, under(src).a, screen);
  if (!u_bezel) alpha = under(src).a * screen;
  return vec4(rolloff(outCol), alpha);
}
`,
});

/**
 * Broken sync: every thin line of the picture slips sideways on its own, odd and even lines
 * comb apart as in an interlaced picture, the picture now and then shears off diagonally from
 * one line down, and lines drop out or repeat.
 */
const scanSlip = defineShader({
  id: 'glitch.scanSlip',
  name: 'Scanline distortion',
  effect: true,
  caps: { tile: 'none' },
  params: {
    amount: { type: 'float', label: 'Slip', group: 'distort', hint: 'How far lines slide sideways.', default: 0.55, min: 0, max: 1, rand: [0.4, 0.75] },
    lineHeight: { type: 'float', label: 'Line height', group: 'shape', hint: 'Relative to the artwork.', default: 3, min: 1, max: 24, rand: [2, 5] },
    interlace: { type: 'float', label: 'Comb', group: 'distort', hint: 'Odd and even lines pull apart, like an interlaced picture.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    shear: { type: 'float', label: 'Sync loss', group: 'distort', hint: 'How often the picture shears off diagonally from one line down.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    dropout: { type: 'float', label: 'Dropped lines', group: 'texture', hint: 'Lines that go dark or repeat the ones above.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.5] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', hint: '0 freezes one frame.', default: 10, min: 0, max: 30, step: 1, rand: [6, 14] },
  },
  frag: /* glsl */ `
${GLITCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  float lh = max(u_lineHeight * u_unit, 1.0);
  float line = floor(fragCoord.y / lh);

  // A wandering slip shared by neighbouring lines, plus a shiver of each line on its own.
  float wave = (vnoise(vec2(line * lh / u_unit * 0.012, k * 3.71 + seedInt() * 0.13)) - 0.5) * 2.0;
  float fine = cellRnd(vec2(line, 0.0), k, 1.0) - 0.5;
  float dx = (wave * 0.045 + fine * 0.014) * u_amount;
  // Comb: even lines one way, odd lines the other.
  float parity = mod(line, 2.0) * 2.0 - 1.0;
  dx += parity * u_interlace * 0.007 * (0.4 + rnd(k, 2.0));

  // Sync loss: from one line down, every line slips a little further than the one above.
  if (rnd(k, 3.0) < 0.55 * u_shear) {
    float y0 = rnd(k, 4.0) * 0.8;
    float span = 0.12 + 0.5 * rnd(k, 5.0);
    float t = clamp((uv.y - y0) / span, 0.0, 1.0);
    dx += t * t * (rnd(k, 6.0) - 0.5) * 0.9 * u_amount;
  }

  // Dropped lines repeat one of the lines above, or go dark.
  vec2 dr = cellRnd2(vec2(line, 1.0), k, 7.0);
  float back = 0.0;
  float dark = 1.0;
  if (dr.x < 0.05 * u_dropout) dark = 0.12;
  else if (dr.x < 0.22 * u_dropout) back = 1.0 + floor(4.0 * dr.y);
  float y = (fragCoord.y - back * lh) / u_resolution.y;
  float sx = uv.x + dx;

  // Colour channels slip a little differently, so moved lines get coloured edges.
  float cs = dx * 0.18 + 0.0012 * u_amount;
  vec4 mid = underWrap(vec2(sx, y));
  vec3 col = vec3(underWrap(vec2(sx + cs, y)).r, mid.g, underWrap(vec2(sx - cs, y)).b);
  col *= dark * (0.97 + 0.06 * cellRnd(vec2(line, 2.0), k, 8.0));
  return vec4(col, mid.a);
}
`,
});

/**
 * Radio interference on an analogue picture: zig-zag herringbone bars, a faint ghost from a
 * reflected signal, colour that drifts in hue down the picture, dark hum bars rolling up and
 * snow, with moments where the signal drops into bands of static.
 */
const interference = defineShader({
  id: 'glitch.interference',
  name: 'Signal interference',
  effect: true,
  caps: { tile: 'none' },
  params: {
    bars: { type: 'float', label: 'Interference bars', group: 'texture', hint: 'Fine zig-zag stripes from a nearby transmitter.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
    barSize: { type: 'float', label: 'Bar size', group: 'shape', hint: 'Relative to the artwork.', default: 6, min: 2, max: 30, rand: [4, 10] },
    ghost: { type: 'float', label: 'Ghost', group: 'distort', hint: 'A faint echo of the picture off to the right.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.65] },
    hue: { type: 'float', label: 'Colour drift', group: 'color', hint: 'The colours drift in hue down the picture.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    hum: { type: 'float', label: 'Hum bars', group: 'light', hint: 'Broad dark bands rolling up the picture.', default: 0.4, min: 0, max: 1, rand: [0.25, 0.6] },
    snow: { type: 'float', label: 'Snow', group: 'texture', default: 0.3, min: 0, max: 1, rand: [0.15, 0.45] },
    bursts: { type: 'float', label: 'Signal drops', group: 'motion', hint: 'How often the signal breaks up into static.', default: 0.3, min: 0, max: 1, rand: [0.15, 0.45] },
    speed: { type: 'float', label: 'Speed', group: 'motion', hint: '0 freezes the picture.', default: 1, min: 0, max: 2, rand: [0.7, 1.3] },
  },
  frag: /* glsl */ `
${GLITCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(6.0 * u_speed);            // the interference changes in steps
  float f = stepAt(24.0 * u_speed);           // snow changes every frame
  float burst = burstAt(k, u_bursts);
  float pxu = u_unit / u_resolution.x;

  // Ghost: the same picture arriving a moment later along a longer path.
  vec4 src = under(uv);
  float gx = (18.0 + 30.0 * rnd(k, 1.0)) * pxu;
  vec3 ghost = under(uv - vec2(gx, 0.0)).rgb;
  vec3 col = src.rgb + (ghost - 0.5) * 0.4 * u_ghost;
  col = mix(col, ghost, 0.12 * u_ghost);

  vec3 yiq = toYiq(col);
  // Hue drift down the picture, jumping a little at each step.
  float drift = u_hue * (0.7 * sin(uv.y * 5.0 + TAU * rnd(k, 2.0)) + 0.5 * (rnd(k, 3.0) - 0.5) + 1.2 * burst * (rnd(k, 4.0) - 0.5));
  yiq.yz = rot(drift) * yiq.yz;

  // Herringbone bars: fine diagonal stripes bent into a zig-zag, travelling in steps.
  vec2 p = fragCoord / (u_barSize * u_unit);
  float zig = abs(fract(p.y / 9.0 + 0.37 * rnd(k, 5.0)) - 0.5) * 2.0;
  float stripes = sin(TAU * (p.x * 0.5 + p.y * 0.12 + zig * 2.2 + rnd(k, 6.0)));
  float level = u_bars * (0.45 + 0.55 * rnd(k, 7.0)) * (1.0 + burst);
  yiq.x += stripes * 0.11 * level;
  yiq.yz += vec2(stripes, -stripes) * 0.08 * level;

  // Hum bars roll up a whole number of times per loop.
  float hb = 0.5 + 0.5 * sin(TAU * (uv.y * 1.6 + cyc(0.12 * u_speed) * u_phase));
  yiq.x *= 1.0 - u_hum * 0.32 * hb * hb * hb;

  col = fromYiq(yiq);

  // Snow, and in a signal drop whole bands of static.
  float n = cellRnd(floor(fragCoord / max(1.4 * u_unit, 1.0)), f, 8.0);
  float bandRow = floor(uv.y * (6.0 + 10.0 * rnd(k, 9.0)));
  float lost = burst * step(0.55, cellRnd(vec2(bandRow, 0.0), k, 10.0));
  float amountSnow = u_snow * 0.28 + lost * 0.85;
  col = mix(col, vec3(n * 0.95 + 0.03), clamp(amountSnow, 0.0, 1.0));
  return vec4(rolloff(col), src.a);
}
`,
});

/**
 * Digital sensor and compression noise: coloured noise in square cells of mixed sizes that is
 * worst in the shadows, stuck pixels that never change, faint row banding and colours crushed
 * into visible steps.
 */
const noise = defineShader({
  id: 'glitch.noise',
  name: 'Digital noise',
  effect: true,
  params: {
    amount: { type: 'float', label: 'Amount', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.35, 0.65] },
    shadows: { type: 'float', label: 'Worse in the dark', group: 'texture', hint: 'Like a camera at a high ISO setting.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
    blocks: { type: 'float', label: 'Blocky noise', group: 'texture', hint: 'Noise in square cells of mixed sizes, as after heavy compression.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    chroma: { type: 'float', label: 'Colour noise', group: 'color', default: 0.75, min: 0, max: 1, rand: [0.5, 0.9] },
    crush: { type: 'float', label: 'Fewer colours', group: 'color', hint: 'Cuts the shades down so smooth areas break into steps.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.6] },
    stuck: { type: 'float', label: 'Stuck pixels', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    grain: { type: 'float', label: 'Grain size', group: 'shape', hint: 'Relative to the artwork.', default: 1.6, min: 0.6, max: 6, rand: [1.2, 2.4] },
    fps: { type: 'float', label: 'Noise rate', group: 'motion', unit: 'fps', hint: '0 freezes the noise.', default: 15, min: 0, max: 30, step: 1, rand: [10, 20] },
  },
  frag: /* glsl */ `
${GLITCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_fps);
  vec4 src = backdrop(uv);
  float cellPx = max(u_grain * u_unit, 1.0);

  // Mixed cell sizes: each coarse block chooses whether its noise comes in 1, 2, 4 or 8 grains.
  vec2 macro = floor(fragCoord / (cellPx * 8.0));
  vec2 pick = cellRnd2(macro, k, 1.0);
  float size = pick.x < u_blocks * 0.75 ? exp2(1.0 + floor(3.0 * pick.y)) : 1.0;
  vec2 g = floor(fragCoord / (cellPx * size));
  vec3 n = vec3(cellRnd(g, k, 2.0), cellRnd(g, k, 3.0), cellRnd(g, k, 4.0));
  // Roughly bell-shaped noise from two numbers per channel.
  n = (n + vec3(cellRnd(g, k, 5.0), cellRnd(g, k, 6.0), cellRnd(g, k, 7.0))) - 1.0;
  vec3 grainCol = mix(vec3(n.g), n, u_chroma);

  float l = luma(src.rgb);
  float w = mix(1.0, 0.2 + 1.7 * pow(1.0 - l, 1.5), u_shadows);
  vec3 col = src.rgb + grainCol * u_amount * 0.32 * w;

  // Faint banding along rows from the sensor read-out.
  float row = floor(fragCoord.y / cellPx);
  col += (cellRnd(vec2(row, 0.0), k, 8.0) - 0.5) * 0.035 * u_amount;

  // Fewer shades: smooth areas break into steps.
  if (u_crush > 0.0) {
    float levels = floor(mix(48.0, 5.0, pow(u_crush, 0.7)));
    col = floor(col * levels + 0.5) / levels;
  }

  // Stuck pixels stay put for the whole loop.
  vec2 sp = floor(fragCoord / cellPx);
  vec2 sr = cellRnd2(sp, 0.0, 9.0);
  if (sr.x < 0.0015 * u_stuck) {
    float c = floor(sr.y * 4.0);
    col = c < 0.5 ? vec3(1.0, 0.15, 0.1) : c < 1.5 ? vec3(0.2, 1.0, 0.2) : c < 2.5 ? vec3(0.25, 0.35, 1.0) : vec3(1.0);
  }
  return vec4(clamp(col, 0.0, 1.0), src.a);
}
`,
});

export const generators = [vhs, crt, scanSlip, interference, noise];
