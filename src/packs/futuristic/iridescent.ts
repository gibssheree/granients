import { RAYMARCH, SDF } from '@/engine/glsl/raymarch';
import { defineShader } from '@/engine/shader';
import { FX, MARCH_LITE } from './glsl';

/**
 * A spiral-ridged metal form, like a shell or a twisted dome, finished in anodised metal: a thin
 * oxide film on the surface shifts its colour with viewing angle (thin-film interference), and it
 * reflects a room of big soft colour fields taken from the palette.
 */
export const generators = [
  defineShader({
    id: 'futuristic.iridescent-metal',
    name: 'Iridescent metal',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#1a1446', '#ff3d9a', '#ffb86b', '#2de2e6', '#5b2bff'], moods: ['vivid', 'cool', 'warm', 'dark'] },
    params: {
      ridges: { type: 'int', label: 'Ridges', group: 'shape', default: 7, min: 0, max: 16, rand: [4, 10] },
      twist: { type: 'float', label: 'Twist', group: 'shape', default: 1, min: -2, max: 2, rand: [0.5, 1.5] },
      depth: { type: 'float', label: 'Ridge depth', group: 'shape', default: 0.45, min: 0, max: 1, rand: [0.3, 0.7] },
      stretch: { type: 'float', label: 'Height', group: 'shape', default: 1.1, min: 0.7, max: 1.5, rand: [0.9, 1.3] },
      film: { type: 'float', label: 'Film thickness', group: 'texture', hint: 'Shifts the iridescent colours.', default: 380, min: 200, max: 700, unit: 'nm', rand: [260, 560] },
      shimmer: { type: 'float', label: 'Iridescence', group: 'color', default: 0.55, min: 0, max: 1, rand: [0.4, 0.85] },
      surround: { type: 'float', label: 'Room brightness', group: 'light', default: 1, min: 0.4, max: 1.6, rand: [0.8, 1.25] },
      speed: { type: 'float', label: 'Spin', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${SDF}
${FX}
mat3 objFrame() { return rotY(loopAngle(0.04 * u_speed)) * rotZ(0.2); }

float map(vec3 p) {
  vec3 q = objFrame() * p;
  q.y /= u_stretch;
  float r = length(q.xz);
  float ang = atan(q.z, q.x);
  float ridge = sin(float(u_ridges) * ang + u_twist * 4.0 * q.y + loopAngle(0.05 * u_speed));
  float d = length(q) - 1.15;
  // Rounded ridges, fading out at the poles.
  d -= 0.09 * u_depth * (1.0 - abs(ridge)) * (1.0 - abs(ridge)) * smoothstep(0.0, 0.6, r);
  d += 0.03 * u_depth * smoothstep(0.0, 0.6, r);
  return d * min(u_stretch, 1.0) * 0.7;
}
${RAYMARCH}
${MARCH_LITE}

// A room of big soft colour fields: a palette gradient overhead, a darker floor, a white softbox,
// one coloured side panel and a light line at the horizon.
vec3 room(vec3 d) {
  float az = atan(d.x, d.z);
  vec3 sky = mix(palLin(0.35), palLin(0.8), smoothstep(0.0, 0.8, d.y + 0.2 * sin(az)));
  vec3 col = mix(mix(palLin(0.05), palLin(0.4), 0.5) * 0.5, sky * 0.9, smoothstep(-0.15, 0.15, d.y));
  col += glowCol(palLin(0.7)) * 0.35 * smoothstep(-0.6, -0.95, d.y);
  col += vec3(2.0) * smoothstep(0.82, 0.95, d.y);
  col += vec3(1.0) * exp(-abs(d.y - 0.04) * 40.0);
  col += glowCol(palLin(1.0)) * 1.4 * smoothstep(0.9, 0.97, dot(d, normalize(vec3(-0.9, 0.2, 0.35))));
  col += glowCol(palLin(0.6)) * 0.9 * smoothstep(0.9, 0.97, dot(d, normalize(vec3(0.85, 0.1, -0.2))));
  return col * u_surround;
}

vec3 render(vec2 uv) {
  vec3 ro = vec3(0.0, 0.35, 6.2);
  vec3 rd = cameraRay(uv, ro, vec3(0.0, 0.0, 0.0), 1.85);
  // Behind the object: the same room, dimmed and out of focus.
  vec3 dd = normalize(rd * vec3(0.5, 0.5, 1.0));
  float az = atan(dd.x, dd.z);
  vec3 col = mix(palLin(0.5 + 0.5 * sin(az + 1.3)) * 0.5, palLin(0.5 + 0.5 * cos(az * 2.0 - 0.4)) * 0.9, smoothstep(-0.6, 0.7, dd.y)) * 0.28 * u_surround;
  vec2 c = (uv - 0.5) * aspect();
  col *= 1.0 - 0.35 * dot(c, c);

  vec2 bs = iSphere(ro, rd, vec3(0.0), 1.55 * max(u_stretch, 1.0));
  float t = bs.y > 0.0 ? marchLite(ro, rd, max(bs.x, 0.0), bs.y, marchSteps()) : -1.0;
  if (t > 0.0) {
    vec3 p = ro + rd * t;
    vec3 n = calcNormal(p);
    vec3 r = reflect(rd, n);
    float cosT = clamp(dot(n, -rd), 0.0, 1.0);
    vec3 lp = objFrame() * p;
    // Film thickness varies a little over the form, so the colours flow along it.
    float nm = u_film * (1.0 + 0.25 * sin(lp.y * 2.5 + atan(lp.z, lp.x)) + 0.1 * gnoise(lp * 2.0));
    vec3 film = thinFilm(nm, cosT);
    vec3 metal = vec3(0.92, 0.9, 0.95);
    vec3 f0 = mix(metal, film * 1.1, u_shimmer);
    vec3 fr = f0 + (1.0 - f0) * pow(1.0 - cosT, 5.0);
    float ao = calcAO(p, n);
    col = room(r) * fr * (0.35 + 0.65 * ao);
    col += vec3(1.0) * pow(max(dot(r, normalize(vec3(-0.4, 0.85, 0.35))), 0.0), 120.0) * ao;
  }
  return col;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  // Two samples per pixel (four at high quality) keep the ridged silhouette smooth.
  int n = u_quality > 1.5 ? 4 : 2;
  vec3 col = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (i >= n) break;
    vec2 o = n == 4 ? vec2(float(i % 2), float(i / 2)) * 0.5 - 0.25 : vec2(float(i) * 0.5 - 0.25, float(i) * 0.5 - 0.25);
    col += render(uv + o / u_resolution);
  }
  return finish(col / float(n), fragCoord);
}
`,
  }),
];
