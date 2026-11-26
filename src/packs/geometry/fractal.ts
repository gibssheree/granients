import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';

/**
 * Raymarched solids that are easier to compute than to build: a ball of 3D Voronoi struts (open
 * cells like bone or foam), and recursive solids (the Menger sponge and Sierpinski tetrahedron).
 */

const HASH3 = /* glsl */ `
// Three random numbers for a lattice cell (Hoskins' hash: cheap and smooth-free).
vec3 cellRand(vec3 c) {
  c += floor(u_seed) * 0.173;
  c = fract(c * vec3(0.1031, 0.1030, 0.0973));
  c += dot(c, c.yxz + 33.33);
  return fract((c.xxy + c.yxx) * c.zyx);
}
`;

const voronoi = defineShader({
  id: 'geometry.voronoi3d',
  name: 'Voronoi lattice',
  palette: { mode: 'ramp', min: 2, max: 6, default: ['#2a1d18', '#7d5e4b', '#cdb49a', '#f4ede2'], moods: ['warm', 'soft', 'cool', 'vivid'] },
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#101114' },
    structure: {
      type: 'select',
      label: 'Structure',
      group: 'shape',
      default: 'struts',
      options: [
        { value: 'struts', label: 'Open struts (bone)' },
        { value: 'walls', label: 'Thin walls (foam)' },
      ],
      rand: ['struts', 'struts', 'walls'],
    },
    cells: { type: 'float', label: 'Cells across', group: 'shape', default: 4.2, min: 2.5, max: 9, rand: [3.5, 6] },
    thickness: { type: 'float', label: 'Thickness', group: 'shape', default: 0.55, min: 0.15, max: 1, rand: [0.4, 0.75] },
    form: {
      type: 'select',
      label: 'Outline',
      group: 'shape',
      default: 'sphere',
      options: [
        { value: 'sphere', label: 'Sphere' },
        { value: 'cube', label: 'Cube' },
        { value: 'capsule', label: 'Capsule' },
      ],
      rand: ['sphere', 'sphere', 'cube', 'capsule'],
    },
    drift: { type: 'float', label: 'Cell drift', group: 'motion', hint: 'How far the cells wander and reshape over the loop.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
    orbit: { type: 'float', label: 'Camera orbit', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    gloss: { type: 'float', label: 'Gloss', group: 'light', default: 0.35, min: 0, max: 1, rand: [0.15, 0.7] },
  },
  frag: /* glsl */ `
${SDF}
${HASH3}
// Distance from the origin (the sample point) to the plane halfway between two cell centres a and b
// (given relative to the point, with their squared distances), positive on a's side.
float planeDist(vec3 ra, vec3 rb, float fa, float fb) { return (fb - fa) / (2.0 * max(length(rb - ra), 1e-4)); }

// Distance to the line where the planes a|b and a|c meet: a Voronoi edge.
float lineDist(vec3 ra, vec3 rb, vec3 rc, float fa, float fb, float fc) {
  vec3 e1 = rb - ra;
  vec3 e2 = rc - ra;
  float l1 = max(length(e1), 1e-4);
  float l2 = max(length(e2), 1e-4);
  float d1 = (fb - fa) / (2.0 * l1);
  float d2 = (fc - fa) / (2.0 * l2);
  float g = dot(e1, e2) / (l1 * l2);
  float k = max(1.0 - g * g, 0.08);
  float a = (d1 - g * d2) / k;
  float b = (d2 - g * d1) / k;
  return sqrt(max(a * a + b * b + 2.0 * a * b * g, 0.0));
}

// Distance to the nearest Voronoi edge (struts) or face (walls), in lattice units.
float lattice(vec3 q) {
  vec3 c = floor(q);
  float f1 = 1e9, f2 = 1e9, f3 = 1e9, f4 = 1e9;
  vec3 r1 = vec3(0.0), r2 = vec3(0.0), r3 = vec3(0.0), r4 = vec3(0.0);
  // Whole cycles only, so wrapping the phase changes nothing but makes the loop bit-exact.
  float ph = TAU * fract(u_phase);
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = c + vec3(float(i), float(j), float(k));
    vec3 h = cellRand(g);
    vec3 o = 0.5 + (0.16 + 0.12 * u_drift) * sin(TAU * h + ph * vec3(1.0, 2.0, 1.0) * step(0.001, u_drift));
    vec3 r = g + o - q;
    float d = dot(r, r);
    if (d < f1) { f4 = f3; r4 = r3; f3 = f2; r3 = r2; f2 = f1; r2 = r1; f1 = d; r1 = r; }
    else if (d < f2) { f4 = f3; r4 = r3; f3 = f2; r3 = r2; f2 = d; r2 = r; }
    else if (d < f3) { f4 = f3; r4 = r3; f3 = d; r3 = r; }
    else if (d < f4) { f4 = d; r4 = r; }
  }
  if (u_structure == 1) return planeDist(r1, r2, f1, f2);
  // The edge of the three nearest cells, and the two edges that meet it at the nearby junction,
  // each of those ending where the third and fourth cells are equally near.
  float d = lineDist(r1, r2, r3, f1, f2, f3);
  d = min(d, max(lineDist(r1, r2, r4, f1, f2, f4), planeDist(r3, r4, f3, f4)));
  d = min(d, max(lineDist(r1, r3, r4, f1, f3, f4), planeDist(r2, r4, f2, f4)));
  return d;
}
float outline(vec3 p) {
  if (u_form == 1) return sdRoundBox(p, vec3(1.05), 0.08);
  if (u_form == 2) return sdCapsule(p, vec3(0.0, -0.45, 0.0), vec3(0.0, 0.45, 0.0), 0.72);
  return sdSphere(p, 1.25);
}
float map(vec3 p) {
  float o = outline(p);
  if (o > 0.25) return o;
  float k = u_cells / 2.5;
  float t = u_structure == 0 ? 0.17 * u_thickness : 0.04 * u_thickness;
  float d = (lattice(p * k) - t) / k;
  return opSmoothIntersect(d * 0.85, o, 0.03);
}
${RAYMARCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = TAU * cyc(0.04 * u_orbit) * fract(u_phase) + 0.7;
  vec3 ro = vec3(4.3 * sin(a), 1.3, 4.3 * cos(a));
  vec3 rd = cameraRay(uv, ro, vec3(0.0), 1.6);
  vec3 bg = toLinear(u_background);
  float r = length((uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0));
  vec3 col = bg * (1.15 - 0.6 * r) + toLinear(ramp(0.5)) * 0.06 * exp(-r * r * 6.0);
  // Skip pixels whose ray misses the outline's bounding sphere.
  vec3 oc = ro;
  float b = dot(oc, rd);
  float h = b * b - dot(oc, oc) + 1.7 * 1.7;
  if (h > 0.0) {
    float t0 = max(0.0, -b - sqrt(h));
    float t = march(ro + rd * t0, rd, 4.0);
    if (t > 0.0) {
      t += t0;
      vec3 p = ro + rd * t;
      vec3 n = calcNormal(p);
      // The key light travels with the camera, up and to the left of it, so the ball is always lit.
      vec3 fw = normalize(-ro);
      vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
      vec3 l = normalize(-rt * 0.7 + vec3(0.0, 0.9, 0.0) - fw * 0.6);
      float ao = calcAO(p, n);
      float depth = clamp(1.0 - length(p) / 1.3, 0.0, 1.0);
      // Deeper inside the lattice is darker and warmer, like light passing through bone.
      vec3 base = toLinear(ramp(clamp(0.45 + 0.6 * ao - 0.3 * depth, 0.0, 1.0)));
      float diff = max(dot(n, l), 0.0);
      float wrap = max(dot(n, l) * 0.5 + 0.5, 0.0);
      // No traced shadow: the lattice is costly to march, and occlusion already darkens its depths.
      float sh = 1.0;
      col = base * (0.16 + 0.85 * diff * sh + 0.3 * wrap) * (0.45 + 0.55 * ao);
      vec3 rf = reflect(rd, n);
      col += studioEnv(rf) * fresnel(n, rd, 0.04) * u_gloss * ao * 0.8;
      col += vec3(1.0) * pow(max(dot(rf, l), 0.0), mix(12.0, 90.0, u_gloss)) * u_gloss * 0.5 * sh;
    }
  }
  col = col / (1.0 + col * 0.6);
  return vec4(toSrgb(col * 1.12), 1.0);
}
`,
});

/* --------------------------------------------------------------- recursion */

const recursive = defineShader({
  id: 'geometry.recursive',
  name: 'Recursive solid',
  palette: { mode: 'discrete', min: 2, max: 6, default: ['#e9e4da', '#f2a65a', '#e05d5d', '#3d5a80', '#98c1d9'], moods: ['vivid', 'warm', 'cool', 'soft'] },
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#d8d2c8' },
    solid: {
      type: 'select',
      label: 'Solid',
      group: 'shape',
      default: 'menger',
      options: [
        { value: 'menger', label: 'Menger sponge' },
        { value: 'sierpinski', label: 'Sierpinski tetrahedron' },
      ],
      rand: ['menger', 'menger', 'sierpinski'],
    },
    depth: { type: 'int', label: 'Levels', group: 'shape', hint: 'How many times the rule is applied.', default: 3, min: 1, max: 5, rand: [3, 4] },
    tint: { type: 'float', label: 'Colour by level', group: 'color', hint: 'Paints each level of holes in its own colour.', default: 0.8, min: 0, max: 1, rand: [0.5, 1] },
    orbit: { type: 'float', label: 'Camera orbit', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
    elevation: { type: 'float', label: 'Camera height', group: 'shape', default: 0.45, min: 0, max: 1, rand: [0.3, 0.7] },
    shadows: { type: 'float', label: 'Shadows', group: 'light', default: 0.8, min: 0, max: 1, rand: [0.6, 0.95] },
  },
  frag: /* glsl */ `
${SDF}
// Which level of the recursion carved the surface nearest to p (0 = the outer solid).
float g_level;

float menger(vec3 p) {
  float d = sdBox(p, vec3(1.0));
  float s = 1.0;
  g_level = 0.0;
  for (int m = 0; m < 5; m++) {
    if (m >= u_depth) break;
    vec3 a = mod(p * s, 2.0) - 1.0;
    s *= 3.0;
    vec3 r = abs(1.0 - 3.0 * abs(a));
    float da = max(r.x, r.y);
    float db = max(r.y, r.z);
    float dc = max(r.z, r.x);
    float c = (min(da, min(db, dc)) - 1.0) / s;
    if (c > d) { d = c; g_level = float(m + 1); }
  }
  return d;
}

float sdTet(vec3 p) { return (max(max(-p.x - p.y - p.z, p.x + p.y - p.z), max(-p.x + p.y + p.z, p.x - p.y + p.z)) - 1.0) * 0.57735; }

float sierpinski(vec3 z) {
  float s = 1.0;
  g_level = 0.0;
  for (int n = 0; n < 7; n++) {
    if (n >= u_depth + 1) break;
    // Fold into one corner, then scale that corner up to fill the whole.
    if (z.x + z.y < 0.0) { z.xy = -z.yx; g_level += 1.0; }
    if (z.x + z.z < 0.0) { z.xz = -z.zx; g_level += 2.0; }
    if (z.y + z.z < 0.0) { z.zy = -z.yz; g_level += 3.0; }
    z = z * 2.0 - vec3(1.0);
    s *= 2.0;
  }
  return sdTet(z) / s;
}

float shapeOf(vec3 p) {
  if (u_solid == 1) {
    // Stand the tetrahedron on a face.
    p = rotX(-0.6155) * rotY(0.7854) * (p - vec3(0.0, -0.18, 0.0));
    return sierpinski(p * 0.85) / 0.85;
  }
  return menger(p);
}
float map(vec3 p) { return shapeOf(p); }
${RAYMARCH}

vec3 levelColor(float k) {
  int n = max(u_colorCount, 1);
  int i = int(mod(k, float(n)));
  return toLinear(u_colors[i]);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float a = TAU * cyc(0.03 * u_orbit) * fract(u_phase) + 0.65;
  float el = mix(0.2, 2.6, u_elevation);
  vec3 ro = vec3(5.3 * sin(a), el + 0.2, 5.3 * cos(a));
  vec3 ta = vec3(0.0, -0.05, 0.0);
  vec3 rd = cameraRay(uv, ro, ta, 1.55);
  vec3 bg = toLinear(u_background);
  vec3 col = bg;
  vec3 l = normalize(vec3(-0.5, 0.9, 0.35));
  // The floor is a plane found exactly; only the solid is marched (inside its bounding sphere).
  float tf = rd.y < -1e-4 ? (-1.0 - ro.y) / rd.y : -1.0;
  float b = dot(ro, rd);
  float h = b * b - dot(ro, ro) + 1.8 * 1.8;
  float t = -1.0;
  if (h > 0.0) {
    float t0 = max(0.0, -b - sqrt(h));
    float ts = march(ro + rd * t0, rd, 4.0);
    if (ts > 0.0) t = ts + t0;
  }
  bool isFloor = t < 0.0 && tf > 0.0;
  if (isFloor) t = tf;
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = isFloor ? vec3(0.0, 1.0, 0.0) : calcNormal(p);
    float sh = mix(1.0, softShadow(p + n * 0.004, l, 0.01, 6.0, 14.0), u_shadows);
    float ao = isFloor ? 1.0 : calcAO(p, n);
    if (isFloor) {
      // Contact darkening under the solid, from its distance.
      float near = clamp(shapeOf(p) / 0.6, 0.0, 1.0);
      col = bg * mix(1.0, 0.25 + 0.75 * sh, 0.85) * (0.55 + 0.45 * near);
    } else {
      shapeOf(p);
      vec3 base = mix(levelColor(0.0), levelColor(g_level), u_tint * step(0.5, g_level));
      float diff = max(dot(n, l), 0.0);
      float sky = 0.5 + 0.5 * n.y;
      col = base * (0.22 * sky + 0.95 * diff * sh) * (0.3 + 0.7 * ao);
      vec3 rf = reflect(rd, n);
      col += studioEnv(rf) * fresnel(n, rd, 0.04) * 0.35 * ao;
    }
    col = mix(col, bg, smoothstep(9.0, 20.0, t));
  }
  float r = length((uv - 0.5) * vec2(u_resolution.x / u_resolution.y, 1.0));
  col *= 1.05 - 0.35 * r * r;
  col = col / (1.0 + col * 0.35);
  return vec4(toSrgb(col * 1.2), 1.0);
}
`,
});

export const generators = [voronoi, recursive];
