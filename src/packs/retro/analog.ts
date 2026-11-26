import { defineShader } from '@/engine/shader';
import { RETRO_GLSL } from './shared';

/**
 * Analog glitch: a broadcast test picture (colour bars or a test card) going wrong the way analog
 * video does. Lines jitter sideways, a tracking band of noise rolls down, the frame slips
 * vertically, colour smears to the right of the brightness, ghosts trail behind and snow fizzes.
 * The picture is drawn by the shader itself, so every smear reads real neighbouring colour.
 */
export const generators = [
  defineShader({
    id: 'retro.analogGlitch',
    name: 'Analog glitch',
    palette: { mode: 'discrete', min: 3, max: 8, default: ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'], moods: ['vivid', 'soft', 'cool', 'warm'] },
    params: {
      picture: {
        type: 'select',
        label: 'Picture',
        group: 'shape',
        default: 'bars',
        options: [
          { value: 'bars', label: 'Colour bars' },
          { value: 'card', label: 'Test card' },
        ],
        rand: ['bars', 'bars', 'card'],
      },
      jitter: { type: 'float', label: 'Line jitter', group: 'distort', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      tracking: { type: 'float', label: 'Tracking noise', group: 'distort', hint: 'A rolling band of torn, noisy lines.', default: 0.7, min: 0, max: 1, rand: [0.4, 0.9] },
      roll: { type: 'float', label: 'Vertical roll', group: 'distort', hint: 'The picture slips upward and a black bar rolls through.', default: 0.35, min: 0, max: 1, rand: [0, 0.6] },
      bleed: { type: 'float', label: 'Colour bleed', group: 'color', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      ghost: { type: 'float', label: 'Ghosting', group: 'distort', default: 0.35, min: 0, max: 1, rand: [0.2, 0.5] },
      snow: { type: 'float', label: 'Snow', group: 'texture', default: 0.25, min: 0, max: 1, rand: [0.1, 0.4] },
      fps: { type: 'float', label: 'Frame rate', group: 'motion', hint: 'How often the glitches change, per second.', default: 15, min: 2, max: 30, rand: [10, 20] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float ar;

vec3 barColour(int i) { return u_colors[i % max(u_colorCount, 1)]; }

// The clean broadcast picture at 'q' (0..1, y down; x may wrap).
vec3 picture(vec2 q) {
  q.x = fract(q.x);
  q.y = fract(q.y);
  int n = max(u_colorCount, 1);
  if (u_picture == 0) {
    // Colour bars: the palette across the top, a reversed strip, then a dark band with steps.
    if (q.y < 0.66) return barColour(int(floor(q.x * float(n))));
    if (q.y < 0.75) {
      int i = int(floor(q.x * float(n)));
      return (i % 2 == 0) ? barColour(n - 1 - i) : vec3(0.07);
    }
    float x = q.x;
    if (x < 0.18) return barColour(n - 1) * 0.55 + vec3(0.0, 0.05, 0.12);
    if (x < 0.36) return vec3(0.95);
    if (x < 0.54) return barColour(n / 2) * 0.5;
    if (x < 0.72) return vec3(0.07);
    return vec3(0.03 + 0.05 * floor((x - 0.72) / 0.28 * 3.0));
  }
  // Test card: grey with a white grid, a big circle holding bars and a grey ramp, and a cross.
  vec2 p = (q - 0.5) * vec2(ar, 1.0);
  vec3 col = vec3(0.42);
  vec2 g = abs(fract(p * 9.0) - 0.5);
  float gw = 0.03;
  col = mix(col, vec3(0.9), step(0.5 - gw, max(g.x, g.y)));
  float r = length(p);
  if (r < 0.42) {
    col = vec3(0.2);
    if (p.y < -0.12) col = barColour(int(floor((p.x / 0.84 + 0.5) * float(n))));
    else if (p.y < 0.12) col = vec3(floor(clamp(p.x / 0.84 + 0.5, 0.0, 0.999) * 6.0) / 5.0);
    else col = p.x < 0.0 ? vec3(0.95) : vec3(0.05);
    if (abs(p.x) < 0.004 || abs(p.y) < 0.004) col = vec3(0.95);
  }
  col = mix(col, vec3(0.95), 1.0 - smoothstep(0.004, 0.008, abs(r - 0.42)));
  return col;
}

vec3 toYIQ(vec3 c) { return mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312) * c; }
vec3 fromYIQ(vec3 c) { return mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703) * c; }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  ar = u_resolution.x / u_resolution.y;
  float frames = cyc(u_fps * max(u_speed, 0.0001));
  float step_ = u_speed > 0.0 ? mod(floor(u_phase * frames), frames) : 0.0;
  float sd = seedInt();
  // Analog lines: about 480 down the picture, whatever the export size.
  float lines = 480.0;
  float line = floor(uv.y * lines);
  vec2 q = uv;

  // Vertical slip: the frame rolls upward by a whole picture per cycle, with a black bar between.
  float rollPh = fract(u_phase * cyc(0.1 * u_speed));
  float slip = u_roll * (rollPh + 0.03 * sin(TAU * rollPh * 3.0));
  q.y = q.y + slip;

  // Sideways jitter: small per-line wobble, bursts of bigger tears on some frames.
  float burst = step(0.7, hash11(step_ * 3.1 + sd));
  float jit = (hash21(vec2(line, step_ + sd)) - 0.5) * 0.004 * u_jitter * (1.0 + 3.0 * burst);
  jit += sin(uv.y * 30.0 + TAU * fract(u_phase * cyc(0.4 * u_speed))) * 0.0025 * u_jitter;
  // Tracking band rolling down the picture.
  float bandY = fract(u_phase * cyc(0.15 * u_speed) + 0.3);
  float dy = abs(uv.y - bandY);
  dy = min(dy, 1.0 - dy);
  float band = smoothstep(0.07, 0.0, dy) * u_tracking;
  float tear = (vnoise(vec2(line * 0.35, step_ * 7.0 + sd)) - 0.5) * 0.12 * band;
  // Head-switching noise along the bottom edge.
  float head = smoothstep(0.955, 0.985, uv.y);
  tear += head * (0.04 + 0.03 * hash21(vec2(line, step_))) ;
  q.x += jit + tear;

  // Brightness is sharp; colour smears to the right and lags behind.
  vec3 yiq = toYIQ(picture(q));
  vec2 chroma = vec2(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 6; i++) {
    float t = float(i) / 5.0;
    float w = 1.0 - 0.7 * t;
    chroma += toYIQ(picture(q - vec2((0.002 + 0.02 * u_bleed) * t + 0.004 * u_bleed, 0.0))).yz * w;
    wsum += w;
  }
  yiq.yz = mix(yiq.yz, chroma / wsum, u_bleed) * (1.0 + 0.35 * u_bleed);
  // A faint ghost of the picture, displaced to the right.
  yiq.x += (toYIQ(picture(q - vec2(0.035, 0.0))).x - 0.4) * 0.3 * u_ghost;
  vec3 col = fromYIQ(yiq);

  // Black bar of the vertical blanking interval, rolling through.
  float bar = fract(q.y);
  col *= mix(1.0, smoothstep(0.0, 0.012, bar) * (1.0 - smoothstep(0.985, 1.0, bar)), step(0.001, u_roll));
  // Tracking band: torn bright streaks and noise.
  float streak = step(0.55, hash21(vec2(floor(uv.x * 40.0 + hash11(line) * 40.0), line + step_ * 13.0)));
  col = mix(col, vec3(0.85), band * streak * 0.6);
  col = mix(col, vec3(hash21(fragCoord + step_ * 17.0)), band * 0.35 + head * 0.25);
  // Snow and scanlines.
  float sn = hash21(floor(fragCoord / max(u_unit * 1.5, 1.0)) + vec2(step_ * 31.0, sd));
  col = mix(col, vec3(sn), u_snow * 0.35);
  float lineFade = smoothstep(1.2, 2.5, u_resolution.y / lines);
  col *= 1.0 - 0.18 * lineFade * (0.5 + 0.5 * cos(uv.y * lines * TAU));
  // Brightness drifts a little with every frame, like a weak signal.
  col *= 0.94 + 0.08 * hash11(step_ + 5.0 + sd);
  return vec4(clamp(col, 0.0, 1.0), 1.0);
}
`,
  }),
];
