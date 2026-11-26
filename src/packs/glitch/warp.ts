import { defineShader } from '@/engine/shader';
import { GLITCH } from './common';

/**
 * Glitches that move the picture around: hard-stepped displacement maps, stair-stepped waves,
 * liquify brush strokes and a mirror-box kaleidoscope. All read the picture away from their own
 * pixel, so none can be rendered in separate tiles.
 */

/**
 * Displacement map with hard steps: a map of flat levels (noise cut into terraces, the
 * picture's own brightness, blocks or bars) pushes the picture along one direction, so it
 * shears apart along the edges between levels. The map jumps to a new one in steps.
 */
const displace = defineShader({
  id: 'glitch.displace',
  name: 'Stepped displacement',
  effect: true,
  caps: { tile: 'none' },
  params: {
    map: {
      type: 'select',
      label: 'Map',
      group: 'distort',
      default: 'terraces',
      options: [
        { value: 'terraces', label: 'Noise terraces' },
        { value: 'self', label: 'The picture’s own brightness' },
        { value: 'blocks', label: 'Blocks' },
        { value: 'bars', label: 'Bars' },
      ],
      rand: ['terraces', 'self', 'blocks', 'bars'],
    },
    amount: { type: 'float', label: 'Amount', group: 'distort', unit: '%', hint: 'How far the highest level pushes, as a share of the artwork height.', default: 9, min: 0, max: 30, rand: [6, 12] },
    angle: { type: 'angle', label: 'Direction', group: 'distort', hint: '0 pushes sideways.', default: 0, rand: [-20, 20] },
    levels: { type: 'int', label: 'Levels', group: 'shape', hint: 'How many flat steps the map has.', default: 4, min: 2, max: 16, rand: [3, 6] },
    scale: { type: 'float', label: 'Map scale', group: 'shape', hint: 'Higher gives smaller, busier shapes.', default: 1.6, min: 0.5, max: 10, rand: [1.2, 2.6] },
    fringe: { type: 'float', label: 'Colour fringe', group: 'color', hint: 'Colours are pushed by slightly different amounts.', default: 0.3, min: 0, max: 1, rand: [0.15, 0.5] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', hint: '0 keeps one map.', default: 2, min: 0, max: 16, step: 1, rand: [1, 4] },
  },
  frag: /* glsl */ `
${GLITCH}

float level(vec2 uv, float k) {
  vec2 p = uv * aspect() * u_scale + rnd2(k, 1.0) * 37.0;
  float m;
  if (u_map == 1) m = luma(backdrop(uv).rgb);
  else if (u_map == 2) m = cellRnd(floor(p * vec2(1.0, 2.5)), k, 2.0);
  else if (u_map == 3) m = cellRnd(vec2(floor(p.x * 2.0), 0.0), k, 3.0);
  else m = clamp(fbm(vec3(p, k * 1.7), 3) * 0.8 + 0.5, 0.0, 0.999);
  float n = float(u_levels);
  return floor(m * n) / max(n - 1.0, 1.0);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  float m = level(uv, k) * 2.0 - 1.0;
  vec2 dir = vec2(cos(u_angle), sin(u_angle)) / aspect();
  vec2 off = dir * m * u_amount * 0.01;
  float f = 0.35 * u_fringe;
  vec4 mid = underMirror(uv + off);
  return vec4(underMirror(uv + off * (1.0 + f)).r, mid.g, underMirror(uv + off * (1.0 - f)).b, mid.a);
}
`,
});

/**
 * Wave distortion with a digital stutter: rows (or columns) slide along a sine, square, saw or
 * triangle wave, cut into stair steps, with the colours on slightly different phases. The wave
 * moves at a low frame rate, so it ticks rather than flows.
 */
const wave = defineShader({
  id: 'glitch.wave',
  name: 'Stutter wave',
  effect: true,
  caps: { tile: 'none' },
  params: {
    shape: {
      type: 'select',
      label: 'Wave',
      group: 'shape',
      default: 'sine',
      options: [
        { value: 'sine', label: 'Sine' },
        { value: 'square', label: 'Square' },
        { value: 'saw', label: 'Sawtooth' },
        { value: 'triangle', label: 'Triangle' },
      ],
      rand: ['sine', 'square', 'saw', 'triangle'],
    },
    axis: {
      type: 'select',
      label: 'Direction',
      group: 'shape',
      default: 'rows',
      options: [
        { value: 'rows', label: 'Rows slide sideways' },
        { value: 'columns', label: 'Columns slide up and down' },
        { value: 'both', label: 'Both' },
      ],
      rand: ['rows', 'rows', 'columns', 'both'],
    },
    amplitude: { type: 'float', label: 'Height', group: 'distort', unit: '%', hint: 'How far the picture slides, as a share of the artwork height.', default: 4, min: 0, max: 20, rand: [2.5, 6] },
    wavelength: { type: 'float', label: 'Wavelength', group: 'shape', hint: 'Length of one wave, as a share of the artwork height.', default: 0.28, min: 0.03, max: 1.5, rand: [0.18, 0.45] },
    stairs: { type: 'float', label: 'Stair steps', group: 'shape', hint: 'Cuts the wave into flat bands of this height. 0 keeps it smooth.', default: 10, min: 0, max: 80, rand: [5, 18] },
    spread: { type: 'float', label: 'Colour spread', group: 'color', hint: 'Red and blue ride the wave a little ahead and behind.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
    speed: { type: 'float', label: 'Speed', group: 'motion', hint: 'Waves per second passing by.', default: 0.4, min: 0, max: 3, rand: [0.25, 0.7] },
    fps: { type: 'float', label: 'Frame rate', group: 'motion', unit: 'fps', hint: 'Low rates make the wave tick instead of flow.', default: 10, min: 1, max: 60, step: 1, rand: [6, 14] },
  },
  frag: /* glsl */ `
${GLITCH}

float waveform(float t) {
  if (u_shape == 1) return clamp(sin(TAU * t) * 6.0, -1.0, 1.0);
  if (u_shape == 2) return fract(t) * 2.0 - 1.0;
  if (u_shape == 3) return 1.0 - 4.0 * abs(fract(t + 0.25) - 0.5);
  return sin(TAU * t);
}

// How far the line through 'along' (in artwork pixels across the wave) slides, in height units.
vec3 slides(float along, float ph) {
  float bandPx = u_stairs * u_unit;
  if (bandPx >= 1.0) along = (floor(along / bandPx) + 0.5) * bandPx;
  float t = along / (u_wavelength * u_resolution.y) - ph;
  float sp = 0.05 * u_spread;
  float amp = u_amplitude * 0.01;
  // A smaller, faster wave rides on the big one.
  float rider = 0.3 * waveform(t * 3.7 + 0.31);
  return vec3(waveform(t + sp) + rider, waveform(t) + rider, waveform(t - sp) + rider) * amp / 1.3;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // The wave moves a whole number of times per loop, one frame at a time.
  float frames = stepCount(u_fps);
  float ph = cyc(u_speed) * stepAt(u_fps) / frames;
  vec2 asp = aspect();
  vec3 dx = vec3(0.0), dy = vec3(0.0);
  if (u_axis != 1) dx = slides(fragCoord.y, ph) / asp.x;
  if (u_axis != 0) dy = slides(fragCoord.x, ph + 0.37);
  vec4 r = underMirror(uv + vec2(dx.r, dy.r));
  vec4 g = underMirror(uv + vec2(dx.g, dy.g));
  vec4 b = underMirror(uv + vec2(dx.b, dy.b));
  return vec4(r.r, g.g, b.b, g.a);
}
`,
});

/**
 * Liquify: the picture pushed around by brush strokes, as in a photo editor. Strokes smear it
 * forward, twirl it round or bloat and pinch it; every so often the strokes are redone
 * elsewhere, gliding from one set to the next.
 */
const liquify = defineShader({
  id: 'glitch.liquify',
  name: 'Liquify',
  effect: true,
  caps: { tile: 'none' },
  params: {
    tool: {
      type: 'select',
      label: 'Brush',
      group: 'distort',
      default: 'mixed',
      options: [
        { value: 'mixed', label: 'A mix of all three' },
        { value: 'push', label: 'Push (smear forward)' },
        { value: 'twirl', label: 'Twirl' },
        { value: 'bloat', label: 'Bloat and pinch' },
      ],
      rand: ['mixed', 'mixed', 'push', 'twirl', 'bloat'],
    },
    strokes: { type: 'int', label: 'Strokes', group: 'distort', default: 6, min: 1, max: 12, rand: [4, 8] },
    size: { type: 'float', label: 'Brush size', group: 'shape', hint: 'As a share of the artwork height.', default: 0.24, min: 0.05, max: 0.7, rand: [0.18, 0.32] },
    strength: { type: 'float', label: 'Strength', group: 'distort', default: 0.75, min: 0, max: 1.5, rand: [0.55, 1] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', hint: 'How often the strokes are redone. 0 keeps one set.', default: 0.6, min: 0, max: 4, step: 0.1, rand: [0.4, 1] },
    glide: { type: 'float', label: 'Glide', group: 'motion', hint: 'Share of each change spent sliding to the new strokes. 0 jumps.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.6] },
  },
  frag: /* glsl */ `
${GLITCH}

// Where the picture comes from at p (aspect units) after the strokes of set k.
vec2 liquified(vec2 p, float k) {
  vec2 asp = aspect();
  float R = u_size;
  for (int j = 0; j < 12; j++) {
    if (j >= u_strokes) break;
    float fj = float(j);
    vec2 c = (0.1 + 0.8 * rnd2(k, 10.0 + fj)) * asp;
    vec2 rr = rnd2(k, 30.0 + fj);
    float amt = u_strength * (0.6 + 0.6 * rr.x);
    int tool = u_tool == 0 ? int(floor(rr.y * 3.0)) : u_tool - 1;
    float an = TAU * rnd(k, 50.0 + fj);
    vec2 dir = vec2(cos(an), sin(an));
    float r = R * (0.7 + 0.6 * rnd(k, 70.0 + fj));
    if (tool == 0) {
      // Push: a stroke dragged along a short path smears the picture forward like a finger.
      for (int s = 0; s < 4; s++) {
        vec2 cs = c + dir * r * 0.35 * float(s);
        vec2 d = p - cs;
        float fall = exp(-dot(d, d) / (r * r * 0.5));
        p -= dir * r * 0.22 * amt * fall;
      }
    } else if (tool == 1) {
      vec2 d = p - c;
      float fall = exp(-dot(d, d) / (r * r * 0.6));
      p = c + rot(amt * 2.6 * fall * (rr.x < 0.5 ? -1.0 : 1.0)) * d;
    } else {
      vec2 d = p - c;
      float fall = exp(-dot(d, d) / (r * r * 0.5));
      float grow = (rr.x < 0.55 ? 0.55 : -0.45) * amt * fall;
      p = c + d * (1.0 - grow);
    }
  }
  return p;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float n = stepCount(u_rate);
  float k = stepAt(u_rate);
  float f = stepFrac(u_rate);
  // Hold most of the step, then glide into the next set of strokes.
  float e = u_glide > 0.0 ? smoothstep(1.0 - u_glide, 1.0, f) : 0.0;
  float nextK = mod(k + 1.0, n);
  vec2 asp = aspect();
  vec2 p = uv * asp;
  vec2 a = liquified(p, k);
  vec2 b = e > 0.0 ? liquified(p, nextK) : a;
  vec2 q = mix(a, b, e) / asp;
  return underMirror(q);
}
`,
});

/**
 * A mirror-box kaleidoscope over the picture beneath: three mirrors in a triangle (or four in a
 * square, or a six-fold star) tile the whole plane with reflections of one window of the
 * picture. Each step the view clicks round to a new window and angle, and some tiles slip out of
 * line.
 */
const kaleido = defineShader({
  id: 'glitch.kaleido',
  name: 'Mirror box',
  effect: true,
  caps: { tile: 'none' },
  params: {
    mirrors: {
      type: 'select',
      label: 'Mirrors',
      group: 'shape',
      default: 'triangle',
      options: [
        { value: 'triangle', label: 'Three (triangles)' },
        { value: 'square', label: 'Four (squares)' },
        { value: 'star', label: 'Six-fold star' },
      ],
      rand: ['triangle', 'square', 'star'],
    },
    size: { type: 'float', label: 'Tile size', group: 'shape', hint: 'As a share of the artwork height.', default: 0.3, min: 0.06, max: 1, rand: [0.22, 0.42] },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0, rand: [0, 360] },
    source: { type: 'point', label: 'Window', group: 'shape', hint: 'Which part of the picture the mirrors reflect.', default: [0.5, 0.5], rand: { x: [0.35, 0.65], y: [0.35, 0.65] } },
    clicks: { type: 'float', label: 'Clicks', group: 'motion', hint: 'How far the view turns and moves at each step.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.7] },
    slip: { type: 'float', label: 'Slipped tiles', group: 'distort', hint: 'Tiles that jump out of line.', default: 0.3, min: 0, max: 1, rand: [0.15, 0.45] },
    seams: { type: 'float', label: 'Mirror edges', group: 'light', hint: 'Fine lines where the mirrors meet.', default: 0.3, min: 0, max: 1, rand: [0.15, 0.45] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', default: 1.5, min: 0, max: 8, step: 0.5, rand: [1, 2.5] },
  },
  frag: /* glsl */ `
${GLITCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  vec2 asp = aspect();
  float turn = u_angle + u_clicks * TAU * 0.25 * (rnd(k, 1.0) - 0.5) * 2.0;
  vec2 win = (u_source + (rnd2(k, 2.0) - 0.5) * 0.35 * u_clicks) * asp;
  float zoom = u_size * (1.0 + 0.5 * u_clicks * (rnd(k, 3.0) - 0.5));
  mat2 R = rot(turn);
  vec2 p = R * ((uv - 0.5) * asp) / zoom;
  float aa = 1.5 / (u_resolution.y * zoom);

  vec2 src;
  float seam;
  if (u_mirrors == 1) {
    // Four mirrors: fold into one square, every neighbour a reflection.
    vec2 q = p;
    vec2 cell = floor(q);
    if (cellRnd(cell, k, 4.0) < 0.3 * u_slip) q += (cellRnd2(cell, k, 5.0) - 0.5) * 0.6;
    vec2 t = abs(fract(q * 0.5) * 2.0 - 1.0);
    seam = min(min(t.x, 1.0 - t.x), min(t.y, 1.0 - t.y));
    src = win + transpose(R) * (t - 0.5) * zoom;
  } else {
    // Three mirrors: a lattice of triangles whose corners take three labels, so each triangle
    // maps onto the window triangle with neighbours mirrored across their shared edge.
    vec2 q = vec2(p.x - p.y / sqrt(3.0), 2.0 * p.y / sqrt(3.0));
    vec2 cell = floor(q);
    if (cellRnd(cell, k, 4.0) < 0.3 * u_slip) q += (cellRnd2(cell, k, 5.0) - 0.5) * 0.5;
    cell = floor(q);
    vec2 f = fract(q);
    vec3 w;
    vec2 v0, v1, v2;
    if (f.x + f.y < 1.0) { v0 = cell; v1 = cell + vec2(1.0, 0.0); v2 = cell + vec2(0.0, 1.0); w = vec3(1.0 - f.x - f.y, f.x, f.y); }
    else { v0 = cell + vec2(1.0, 1.0); v1 = cell + vec2(0.0, 1.0); v2 = cell + vec2(1.0, 0.0); w = vec3(f.x + f.y - 1.0, 1.0 - f.x, 1.0 - f.y); }
    vec3 lab = floor(mod(vec3(v0.x - v0.y, v1.x - v1.y, v2.x - v2.y) + 0.5, 3.0));
    // Weight of each label.
    vec3 bylab = vec3(0.0);
    bylab += w.x * vec3(equal(vec3(lab.x), vec3(0.0, 1.0, 2.0)));
    bylab += w.y * vec3(equal(vec3(lab.y), vec3(0.0, 1.0, 2.0)));
    bylab += w.z * vec3(equal(vec3(lab.z), vec3(0.0, 1.0, 2.0)));
    if (u_mirrors == 2) {
      // Six-fold: fold the triangle again across its middles, into one sixth of it.
      float hi = max(bylab.x, max(bylab.y, bylab.z));
      float lo = min(bylab.x, min(bylab.y, bylab.z));
      bylab = vec3(hi, bylab.x + bylab.y + bylab.z - hi - lo, lo);
    }
    seam = min(bylab.x, min(bylab.y, bylab.z)) * 1.5;
    // The window triangle, side 1 in tile units.
    vec2 A = vec2(0.0, -0.57735), B = vec2(-0.5, 0.288675), C = vec2(0.5, 0.288675);
    vec2 local = bylab.x * A + bylab.y * B + bylab.z * C;
    src = win + transpose(R) * local * zoom;
  }
  vec4 c = underMirror(src / asp);
  float line = 1.0 - smoothstep(0.0, aa * 2.0, seam);
  c.rgb = mix(c.rgb, c.rgb * 0.55 + 0.35, line * u_seams);
  return c;
}
`,
});

export const generators = [displace, wave, liquify, kaleido];
