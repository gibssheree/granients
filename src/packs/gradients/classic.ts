import { defineShader } from '@/engine/shader';

/**
 * Linear, radial and conic gradients with the same geometry as CSS, so the CSS export is exact:
 *  - linear: angle 0 points up, clockwise, gradient line through the centre, corner to corner.
 *  - radial: a circle whose radius is `scale` × half the diagonal.
 *  - conic: starts at `angle` (0 = up), clockwise.
 */
export const generators = [
  defineShader({
    id: 'gradient.classic',
    name: 'Classic gradient',
    caps: { exports: ['css', 'svg', 'glsl', 'three'] },
    palette: { mode: 'ramp', min: 2, max: 32, default: ['#ff5f6d', '#ffc371', '#3ad1c9', '#4b6cff'] },
    params: {
      type: {
        type: 'select',
        label: 'Type',
        group: 'shape',
        default: 'linear',
        animatable: false,
        options: [
          { value: 'linear', label: 'Linear' },
          { value: 'radial', label: 'Radial' },
          { value: 'conic', label: 'Conic' },
        ],
      },
      angle: {
        type: 'angle',
        label: 'Angle',
        group: 'shape',
        default: 135,
        rand: [0, 360],
        when: (p) => p.type !== 'radial',
      },
      center: {
        type: 'point',
        label: 'Centre',
        group: 'shape',
        default: [0.5, 0.5],
        rand: { x: [0.25, 0.75], y: [0.25, 0.75] },
        when: (p) => p.type !== 'linear',
      },
      scale: {
        type: 'float',
        label: 'Spread',
        group: 'shape',
        default: 1,
        min: 0.1,
        max: 3,
        rand: [0.7, 1.4],
        when: (p) => p.type !== 'conic',
      },
      repeat: {
        type: 'select',
        label: 'Edges',
        group: 'shape',
        default: 'clamp',
        animatable: false,
        options: [
          { value: 'clamp', label: 'Extend' },
          { value: 'repeat', label: 'Repeat' },
          { value: 'mirror', label: 'Mirror' },
        ],
        when: (p) => p.type !== 'conic',
      },
      flow: {
        type: 'float',
        label: 'Flow',
        group: 'motion',
        hint: 'Slides the colours along the gradient. Uses Mirror edges so there is no seam.',
        default: 0,
        min: -3,
        max: 3,
        rand: [0, 0],
      },
      spin: {
        type: 'float',
        label: 'Spin',
        group: 'motion',
        hint: 'Rotates the gradient.',
        default: 0,
        min: -3,
        max: 3,
        rand: [0, 0],
        when: (p) => p.type !== 'radial',
      },
    },
    frag: /* glsl */ `
float mirrorT(float t) { float m = mod(t, 2.0); return m > 1.0 ? 2.0 - m : m; }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 res = u_resolution;
  float angle = u_angle + TAU * cyc(abs(u_spin) * 0.05) * sign(u_spin) * u_phase;
  // Flow moves by whole palette lengths per loop (two for mirrored edges), so it loops exactly.
  float flow = 2.0 * cyc(abs(u_flow) * 0.05) * sign(u_flow) * u_phase;
  float t;
  if (u_type == 0) {
    vec2 dir = vec2(sin(angle), -cos(angle));
    float len = abs(res.x * dir.x) + abs(res.y * dir.y);
    t = dot(fragCoord - 0.5 * res, dir) / len / u_scale + 0.5;
  } else if (u_type == 1) {
    t = length(fragCoord - u_center * res) / (u_scale * 0.5 * length(res));
  } else {
    vec2 d = fragCoord - u_center * res;
    t = fract((atan(d.x, -d.y) - angle) / TAU);
  }
  t -= (u_type == 2 ? 0.5 : 1.0) * flow;
  if (u_type == 2) t = u_flow != 0.0 ? mirrorT(t * 2.0) : fract(t);
  else if (u_repeat == 1 && u_flow == 0.0) t = fract(t);
  else if (u_repeat == 2 || u_flow != 0.0) t = mirrorT(t);
  return vec4(ramp(t), 1.0);
}
`,
  }),
];
