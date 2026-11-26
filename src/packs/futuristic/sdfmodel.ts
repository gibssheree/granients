import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * A solid modelled the SDF way, with its construction on show. A rounded cube is intersected with
 * a sphere, three cylinders are cut through it and a ring is melted on with a smooth union; each
 * ingredient keeps its own colour. A section plane sweeps through the part: the cut face shows the
 * distance field inside, and the glass plane around it shows the distance contours outside.
 */
export const generators = [
  defineShader({
    id: 'futuristic.sdf-model',
    name: 'SDF model',
    palette: { mode: 'discrete', min: 4, max: 4, default: ['#ff7a59', '#4c6ef5', '#ffc93c', '#20c997'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#e8eaef' },
      hole: { type: 'float', label: 'Cut-out size', group: 'shape', hint: 'Radius of the three cylinders cut through the block.', default: 0.42, min: 0.15, max: 0.65, rand: [0.3, 0.55] },
      roundness: { type: 'float', label: 'Sphere cut', group: 'shape', hint: 'How much of the cube the sphere trims away.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      blend: { type: 'float', label: 'Ring blend', group: 'shape', hint: 'How smoothly the ring melts into the block.', default: 0.18, min: 0.01, max: 0.45, rand: [0.08, 0.3] },
      section: { type: 'bool', label: 'Section plane', group: 'shape', default: true, rand: 0.8 },
      contours: { type: 'float', label: 'Contour spacing', group: 'texture', default: 0.1, min: 0.04, max: 0.25, rand: [0.07, 0.14] },
      grid: { type: 'bool', label: 'Floor grid', group: 'texture', default: true, rand: 0.7 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
mat3 objRot() { return rotY(loopAngle(0.03 * u_speed) + 0.65) * rotX(0.38); }
vec3 sectionN() { return normalize(vec3(0.3, 0.12, 1.0)); }
float sectionH() { return u_section ? mix(-0.45, 0.95, 0.5 + 0.5 * sin(loopAngle(0.05 * u_speed))) : 9.0; }

// Ingredients, in object space: x box, y sphere, z cylinders, w ring.
vec4 parts(vec3 p) {
  vec3 q = objRot() * p;
  float box = sdRoundBox(q, vec3(0.85), 0.05);
  float sph = length(q) - mix(1.45, 1.05, u_roundness);
  float cyl = min(min(length(q.xy), length(q.yz)), length(q.xz)) - u_hole;
  float ring = sdTorus(q, vec2(1.02, 0.09));
  return vec4(box, sph, cyl, ring);
}
float objD(vec3 p) {
  vec4 k = parts(p);
  float d = max(max(k.x, k.y), -k.z);
  return opSmoothUnion(d, k.w, u_blend);
}
float map(vec3 p) { return max(objD(p), dot(p, sectionN()) - sectionH()); }
${RAYMARCH}
${MARCH_LITE}

vec3 partColour(vec3 p) {
  vec4 k = parts(p);
  float base = max(k.x, k.y);
  vec3 c = base > -k.z ? (k.x > k.y ? colLin(0) : colLin(1)) : colLin(2);
  float d = max(base, -k.z);
  float h = clamp(0.5 + 0.5 * (k.w - d) / u_blend, 0.0, 1.0);
  return mix(colLin(3), c, h);
}

// Distance-field colouring: warm inside, cool outside, with iso bands.
vec3 fieldColour(float d, float fp) {
  vec3 c = d < 0.0 ? vec3(0.95, 0.62, 0.32) : vec3(0.45, 0.68, 0.95);
  c *= 1.0 - exp(-7.0 * abs(d)) * 0.55;
  float w = abs(fract(d / u_contours + 0.5) - 0.5) * u_contours;
  c *= 0.78 + 0.22 * smoothstep(0.0, 0.006 + fp, w);
  c = mix(c, vec3(1.0), smoothstep(0.012 + fp, 0.0, abs(d)));
  return c;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec3 ro = vec3(1.2, 1.55, 5.6);
  vec3 ta = vec3(0.0, -0.1, 0.0);
  float zoom = 1.75;
  vec3 rd = cameraRay(uv, ro, ta, zoom);
  float pix = 1.0 / (u_resolution.y * zoom);
  vec3 bg = toLinear(u_background);
  vec3 col = bg * (1.05 - 0.2 * uv.y);
  vec3 L = normalize(vec3(-0.5, 0.85, 0.55));
  const float FLOOR = -1.5;

  vec2 bs = iSphere(ro, rd, vec3(0.0), 1.75);
  float t = bs.y > 0.0 ? marchLite(ro, rd, max(bs.x, 0.0), bs.y, marchSteps()) : -1.0;
  float tf = rd.y < 0.0 ? (FLOOR - ro.y) / rd.y : -1.0;

  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 nc = sectionN();
    float od = objD(p);
    bool cut = abs(dot(p, nc) - sectionH()) < 0.003 && od < -0.0015;
    vec3 n = cut ? nc : calcNormal(p);
    vec3 alb = cut ? fieldColour(od, t * pix) : partColour(p);
    float dif = max(dot(n, L), 0.0);
    float sh = shadowLite(p + n * 0.01, L, 0.02, 4.0, 10.0, 32);
    float ao = calcAO(p, n);
    vec3 amb = mix(vec3(0.45, 0.48, 0.55), vec3(0.75), 0.5 + 0.5 * n.y);
    col = cut ? alb * (0.55 + 0.45 * dif * sh) : alb * (vec3(1.05, 1.0, 0.95) * dif * sh * 0.85 + amb * 0.45 * ao);
    if (!cut) col += vec3(0.35) * pow(max(dot(reflect(rd, n), L), 0.0), 30.0) * sh;
    // crisp dark edges where the ingredients meet
    if (!cut) {
      vec4 k = parts(p);
      float base = max(k.x, k.y);
      float seam = min(abs(k.x - k.y), abs(base + k.z));
      col *= 0.55 + 0.45 * smoothstep(0.0, 0.012 + t * pix * 1.5, seam);
    }
  } else if (tf > 0.0) {
    vec3 p = ro + rd * tf;
    float sh = shadowLite(p + vec3(0.0, 0.01, 0.0), L, 0.05, 6.0, 8.0, 32);
    vec3 fl = bg * (0.62 + 0.38 * sh);
    if (u_grid) {
      float fp = tf * pix;
      vec2 g = abs(fract(p.xz + 0.5) - 0.5);
      vec2 g4 = abs(fract(p.xz * 4.0 + 0.5) - 0.5) / 4.0;
      float major = smoothstep(0.006 + fp, 0.0, min(g.x, g.y));
      float minor = smoothstep(0.003 + fp, 0.0, min(g4.x, g4.y)) * smoothstep(0.08, 0.02, fp);
      fl *= 1.0 - 0.22 * major - 0.08 * minor;
    }
    col = mix(fl, col, smoothstep(8.0, 16.0, tf));
  }

  // The section plane: translucent glass carrying the distance contours outside the part.
  if (u_section) {
    vec3 nc = sectionN();
    float tp = iPlane(ro, rd, nc, sectionH());
    if (tp > 0.0 && (t < 0.0 || tp < t - 0.002) && (tf < 0.0 || tp < tf)) {
      vec3 pp = ro + rd * tp;
      vec3 pu = normalize(cross(vec3(0.0, 1.0, 0.0), nc));
      vec3 pv = cross(nc, pu);
      vec2 q = vec2(dot(pp, pu), dot(pp, pv) + 0.05);
      float fp = tp * pix;
      float panel = max(abs(q.x), abs(q.y)) - 1.45;
      float inside = smoothstep(fp, -fp, panel);
      if (inside > 0.0) {
        float d = objD(pp);
        vec3 fc = fieldColour(d, fp);
        float w = abs(fract(d / u_contours + 0.5) - 0.5) * u_contours;
        float line = smoothstep(0.004 + fp, 0.0, w) * exp(-d * 1.2);
        vec3 glass = mix(col, fc, 0.12) + vec3(0.2, 0.35, 0.7) * line * 0.6;
        glass = mix(glass, vec3(1.0), smoothstep(0.012 + fp, 0.0, abs(d)) * 0.8);
        float border = smoothstep(0.01 + fp, 0.0, abs(panel));
        glass = mix(glass, vec3(1.0), border * 0.8);
        col = mix(col, glass, inside);
      }
    }
  }
  return finish(col, fragCoord);
}
`,
  }),
];
