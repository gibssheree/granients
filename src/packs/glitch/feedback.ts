import { defineSim } from '@/engine/sim';

/**
 * Video feedback: a camera filming the screen it is shown on. The screen holds the picture
 * beneath combined with the camera's last take of the screen, zoomed, turned and shifted in
 * hue, so copies of copies recede into a tunnel. The state is real: each take is built from the
 * previous one, so anything moving beneath leaves trails. The camera films at a low frame rate,
 * so the echoes step rather than flow, and now and then it is knocked to a new zoom and angle and
 * the tunnel re-forms.
 */

const COMMON = /* glsl */ `
float seedN() { return floor(u_seed * 64.0 + 0.5); }

// The picture beneath, read straight from the composite: in simulation passes the target is
// the state grid, so the backdrop() helper does not apply. The layer is never tiled.
vec4 picture(vec2 uv) {
  vec4 c = texture(u_backdrop, vec2(clamp(uv.x, 0.0, 1.0), 1.0 - clamp(uv.y, 0.0, 1.0)));
  return c.a > 0.0 ? vec4(c.rgb / c.a, c.a) : vec4(0.0);
}

vec3 hueTurn(vec3 c, float a) {
  vec3 y = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312) * c;
  y.yz = rot(a) * y.yz;
  return mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703) * y;
}

// Where the camera sees the screen from, for a point uv of the new take at time t.
vec2 viewFrom(vec2 uv, float t) {
  vec2 asp = vec2(u_resolution.x / u_resolution.y, 1.0);
  float knock = u_knocks > 0.0 ? floor(t / mix(4.0, 1.2, u_knocks)) : 0.0;
  uint h = hash3U(ivec3(int(knock), int(seedN()), 17));
  vec4 j = vec4(unorm(h), unorm(hashU(h)), unorm(hashU(hashU(h))), unorm(hashU(hashU(hashU(h))))) - 0.5;
  float zoom = u_zoom * (1.0 + u_knocks * 0.09 * j.x);
  float turn = u_twist + u_knocks * 0.35 * j.y;
  vec2 c = u_center + u_knocks * 0.12 * j.zw + 0.035 * u_drift * vec2(cos(TAU * 0.11 * t), sin(TAU * 0.17 * t + 1.0));
  vec2 d = rot(-turn) * ((uv - c) * asp) / zoom;
  return c + d / asp;
}

// The last take as the camera sees it: darker outside the screen, hue turned a little.
vec4 echoAt(sampler2D fb, vec2 uv, float t) {
  vec2 at = viewFrom(uv, t);
  if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) return vec4(0.0);
  vec4 e = S(fb, at);
  e.rgb = hueTurn(e.rgb, u_hue * 0.7);
  return e;
}

// The screen: the picture combined with the echo.
vec4 combine(vec4 src, vec4 echo) {
  float s = u_strength;
  vec3 col;
  float a;
  if (u_mode == 1) {
    // Brightest wins: echoes show only where they are brighter than the picture.
    vec3 e = echo.rgb * s;
    col = max(src.rgb * src.a, e * echo.a);
    a = max(src.a, echo.a * s);
    col = a > 0.0 ? col / max(a, 1e-4) : vec3(0.0);
  } else if (u_mode == 2) {
    // Behind: echoes fill only the dark and see-through parts of the picture.
    float keep = src.a * smoothstep(0.05, 0.3, luma(src.rgb));
    col = mix(echo.rgb * s, src.rgb, keep);
    a = max(keep, max(src.a, echo.a * s));
  } else {
    float w = s * echo.a;
    col = mix(src.rgb, echo.rgb, w);
    a = max(src.a, w);
  }
  return vec4(clamp(col, 0.0, 1.0), a);
}
`;

export const generators = [
  defineSim({
    id: 'glitch.feedback',
    name: 'Video feedback',
    grid: (p) => Number(p.detail),
    caps: { backdrop: true, tile: 'none' },
    warmup: 150,
    params: {
      mode: {
        type: 'select',
        label: 'Blend',
        group: 'color',
        default: 'mix',
        options: [
          { value: 'mix', label: 'Mixed in' },
          { value: 'lighten', label: 'Brightest wins' },
          { value: 'behind', label: 'Behind the picture' },
        ],
        rand: ['mix', 'mix', 'lighten'],
      },
      strength: { type: 'float', label: 'Echo strength', group: 'color', hint: 'How much of each take survives into the next.', default: 0.72, min: 0, max: 0.95, rand: [0.6, 0.82] },
      zoom: {
        type: 'float',
        label: 'Zoom per echo',
        group: 'shape',
        hint: 'Below 1 the echoes shrink into a tunnel; above 1 they grow outward.',
        default: 0.88,
        min: 0.6,
        max: 1.25,
        rand: [0.82, 0.93],
      },
      twist: { type: 'angle', label: 'Twist per echo', group: 'shape', default: 9, rand: [-14, 14] },
      center: { type: 'point', label: 'Tunnel centre', group: 'shape', default: [0.5, 0.5], rand: { x: [0.4, 0.6], y: [0.4, 0.6] } },
      hue: { type: 'float', label: 'Colour shift', group: 'color', hint: 'Each echo turns a little further round the colour wheel.', default: 0.3, min: 0, max: 1, rand: [0.15, 0.45] },
      fps: { type: 'float', label: 'Echo rate', group: 'motion', unit: 'fps', hint: 'How often the camera takes a new picture of the screen.', default: 12, min: 2, max: 60, step: 1, rand: [8, 15] },
      knocks: { type: 'float', label: 'Camera knocks', group: 'motion', hint: 'How often the camera is knocked to a new zoom and angle.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.7] },
      drift: { type: 'float', label: 'Wobble', group: 'motion', hint: 'The camera sways a little.', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      detail: {
        type: 'select',
        label: 'Detail',
        group: 'render',
        hint: 'Size of the screen the camera films. Changing it restarts.',
        default: '384',
        animatable: false,
        options: [
          { value: '256', label: 'Low' },
          { value: '384', label: 'Medium' },
          { value: '512', label: 'High' },
        ],
      },
    },
    buffers: { fb: { filter: 'linear' } },
    common: COMMON,
    passes: [
      {
        to: 'fb',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec4 last = S(u_fb, uv);
  // The camera takes a picture only at the echo rate; in between the screen holds.
  float every = max(1.0, floor(60.0 / max(u_fps, 1.0) + 0.5));
  if (u_stepIndex > 0 && mod(float(u_stepIndex), every) > 0.5) return last;
  // Average a few points of the picture into each cell of the coarser screen.
  vec2 o = u_texel * 0.25;
  vec4 src = (picture(uv + vec2(-o.x, -o.y)) + picture(uv + vec2(o.x, -o.y)) + picture(uv + vec2(-o.x, o.y)) + picture(uv + vec2(o.x, o.y))) * 0.25;
  return combine(src, echoAt(u_fb, uv, u_time));
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // The sharp picture, combined with the camera's latest take, exactly as the screen is built.
  return combine(backdrop(uv), echoAt(u_fb, uv, u_time));
}
`,
  }),
];
