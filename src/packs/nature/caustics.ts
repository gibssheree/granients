import { defineShader } from '@/engine/shader';
import { NATURE } from './common';

/**
 * Underwater, over a sandy sea floor. The sea surface is a sum of travelling waves; sunlight
 * bent by it is focused into the bright, wobbling net of caustics on the sand. The brightness is
 * computed from how much the curved surface squeezes each patch of light (the Jacobian of the
 * refraction), separately for red, green and blue, so the lines fringe with colour. The same
 * focusing, sampled along each view ray, shows as shafts of light slanting down through the water.
 */
export const generators = [
  defineShader({
    id: 'nature.caustics',
    name: 'Ocean caustics',
    palette: { mode: 'ramp', min: 3, max: 6, default: ['#02121f', '#06405e', '#1b8a9a', '#a8ecd9'], moods: ['cool', 'soft', 'vivid'] },
    params: {
      sand: { type: 'color', label: 'Sand', group: 'color', default: '#d9c29a' },
      depth: { type: 'float', label: 'Depth', group: 'shape', hint: 'How far below the surface the sea floor lies.', default: 1, min: 0.4, max: 2, rand: [0.7, 1.4] },
      waves: { type: 'float', label: 'Wave size', group: 'shape', hint: 'Larger waves make a wider net of light.', default: 1, min: 0.4, max: 2, rand: [0.7, 1.4] },
      sharpness: { type: 'float', label: 'Sharpness', group: 'texture', hint: 'How finely the light is focused into lines.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      rays: { type: 'float', label: 'Light shafts', group: 'light', default: 0.6, min: 0, max: 1, rand: [0.35, 0.85] },
      clarity: { type: 'float', label: 'Clarity', group: 'light', hint: 'How far you can see through the water.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.75] },
      specks: { type: 'float', label: 'Drifting specks', group: 'texture', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
    },
    frag: /* glsl */ `
${NATURE}
const int NW = 12;
vec2 g_k[NW];
float g_amp[NW];
float g_ph[NW];
float g_D;          // depth of the floor below the surface
vec3 g_L;           // direction of the light under water (pointing down)
vec3 g_e1, g_e2;    // two directions across the light

void setupWaves() {
  float s = seedInt();
  for (int i = 0; i < NW; i++) {
    float f = float(i);
    // Directions spread round the compass by a golden-angle walk, so no two trains line up.
    float ang = (f * 2.39996 + hash11(f * 3.1 + s) * 0.9) + s;
    float lam = mix(1.1, 0.22, pow(f / float(NW - 1), 0.8)) * u_waves * (0.85 + 0.3 * hash11(f * 7.7 + s));
    float k = TAU / lam;
    g_k[i] = k * vec2(cos(ang), sin(ang));
    g_amp[i] = 0.016 * lam * (0.7 + 0.6 * hash11(f * 5.3 + 2.0 + s));
    // Deep-water waves: speed grows with wavelength. Whole cycles per loop.
    float rate = 0.55 * u_speed / sqrt(lam);
    g_ph[i] = hash11(f * 9.1 + s) * TAU - TAU * cyc(rate) * u_phase;
  }
}

// Brightness of the light reaching depth 'c' below the surface at xz, for one colour.
// The surface slope bends each ray sideways by c * grad(h); where neighbouring rays converge
// the light is concentrated by 1 / |det(I + c * Hessian)|.
float focusN(vec2 xz, float c, int count, float blur) {
  vec3 hes = vec3(0.0);   // xx, xy, yy
  for (int i = 0; i < NW; i++) {
    if (i >= count) break;
    vec2 k = g_k[i];
    float s = sin(dot(k, xz) + g_ph[i]) * g_amp[i];
    hes -= s * vec3(k.x * k.x, k.x * k.y, k.y * k.y);
  }
  float a = 1.0 + c * hes.x, b = c * hes.y, d = 1.0 + c * hes.z;
  float det = abs(a * d - b * b);
  float soft = mix(0.25, 0.05, u_sharpness) + blur;
  return 1.0 / (det + soft) * (1.0 + soft);
}
float g_blur;
float focus(vec2 xz, float c) { return focusN(xz, c, NW, g_blur); }

float sandHeight(vec2 xz) {
  float s = seedInt();
  vec2 w = xz + 0.25 * vec2(fbm(vec3(xz * 0.6, s), 3), fbm(vec3(xz * 0.6 + 5.0, s), 3));
  float ripple = sin(dot(w, vec2(0.6, 0.8)) * 9.0) * 0.5 + 0.5;
  return ripple * ripple * 0.04 + fbm(vec3(xz * 1.7, s + 3.0), 4) * 0.05;
}

vec3 pal(float t) { return toLinear(ramp(t)); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  setupWaves();
  g_blur = 0.0;
  g_D = 2.2 + 3.0 * u_depth;
  g_L = normalize(vec3(0.25, -1.0, 0.15));
  g_e1 = normalize(cross(g_L, vec3(0.0, 0.0, 1.0)));
  g_e2 = cross(g_L, g_e1);
  float ar = u_resolution.x / u_resolution.y;

  // Camera a little above the sand, looking ahead and down.
  vec3 ro = vec3(0.0, 1.1, 0.0);
  float pitch = -0.32;
  vec3 fw = vec3(0.0, sin(pitch), cos(pitch));
  vec3 up = vec3(0.0, cos(pitch), -sin(pitch));
  vec2 s = vec2((uv.x - 0.5) * ar, 0.5 - uv.y);
  vec3 rd = normalize(fw * 1.4 + s.x * vec3(1.0, 0.0, 0.0) + s.y * up);

  float sigma = mix(0.32, 0.07, u_clarity);       // how quickly the water hides things
  vec3 deep = pal(0.15);
  vec3 lightCol = mix(vec3(1.0, 0.97, 0.9), pal(1.0), 0.35);
  // Colour of the water itself, lighter looking up toward the surface.
  vec3 waterCol = mix(pal(0.05), pal(0.45), smoothstep(-0.6, 0.5, rd.y));

  float tFloor = rd.y < 0.0 ? ro.y / -rd.y : 1e9;
  float tSurf = rd.y > 0.0 ? (g_D - ro.y) / rd.y : 1e9;
  float tEnd = min(min(tFloor, tSurf), 40.0);
  vec3 col;
  float c0 = 0.95 * (g_D) ;

  if (tFloor < tSurf && tFloor < 40.0) {
    vec3 p = ro + rd * tFloor;
    vec2 e = vec2(0.01, 0.0);
    float h0 = sandHeight(p.xz);
    vec3 n = normalize(vec3(h0 - sandHeight(p.xz + e.xy), e.x, h0 - sandHeight(p.xz + e.yx)));
    // Where the light reaching this point left the surface.
    vec2 src = p.xz - g_L.xz / -g_L.y * g_D;
    // Far away the lines are finer than a pixel: soften them so they do not sparkle.
    g_blur = tFloor * tFloor * 0.012 * 400.0 / u_resolution.y;
    vec3 caus = vec3(focus(src, c0 * 0.965), focus(src, c0), focus(src, c0 * 1.035));
    caus = mix(caus, vec3(1.0), smoothstep(6.0, 22.0, tFloor));
    float diff = max(dot(n, -g_L), 0.0);
    vec3 sandCol = toLinear(u_sand) * (0.85 + 0.3 * vnoise(p.xz * 40.0));
    vec3 lit = sandCol * lightCol * (0.25 + 0.95 * caus * diff) * exp(-sigma * 0.5 * g_D);
    lit += sandCol * deep * 0.3;
    col = mix(lit, waterCol, 1.0 - exp(-sigma * tFloor));
  } else if (tSurf < 40.0) {
    // The underside of the surface: bright inside Snell's window, a mirror of the deep outside it.
    vec3 p = ro + rd * tSurf;
    vec2 grad = vec2(0.0);
    for (int i = 0; i < NW; i++) grad += cos(dot(g_k[i], p.xz) + g_ph[i]) * g_amp[i] * g_k[i];
    vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y) * vec3(3.0, 1.0, 3.0));
    float cosI = dot(rd, n);
    float window = smoothstep(0.62, 0.72, cosI);
    vec3 surf = mix(deep * 0.6, lightCol * 1.6, window) * (0.8 + 0.5 * focus(p.xz, 0.4));
    col = mix(surf, waterCol, 1.0 - exp(-sigma * tSurf));
  } else {
    col = waterCol;
  }

  // Shafts of light: the focusing at each depth along the view ray, glowing through the water.
  if (u_rays > 0.0) {
    int steps = int(clamp(22.0 * sqrt(u_quality), 16.0, 28.0));
    float dt = 18.0 / float(steps);
    float t = dt * 0.5;
    vec3 shaft = vec3(0.0);
    for (int i = 0; i < 28; i++) {
      if (i >= steps || t > tEnd) break;
      vec3 q = ro + rd * t;
      float below = g_D - q.y;
      // Beams run along the light: soft spots in the plane across it, swaying with the waves.
      vec2 across = vec2(dot(q, g_e1), dot(q, g_e2));
      float n = loopNoise(across * 2.0 + seedInt(), 0.15 * u_speed * u_duration);
      float beam = pow(max(n, 0.0), 3.0);
      float grow = smoothstep(0.0, 0.7, below / g_D);
      shaft += vec3(beam) * grow * exp(-sigma * (t + below * 0.6)) * dt * (1.0 - smoothstep(8.0, 17.0, t));
      t += dt;
    }
    col += lightCol * shaft * 1.3 * u_rays;
  }

  // Specks drifting in the water, swaying with the swell in whole cycles per loop.
  if (u_specks > 0.0) {
    for (int l = 0; l < 3; l++) {
      float fl = float(l);
      float cell = (26.0 + fl * 18.0) * u_unit;
      float sway = TAU * cyc(0.1 * u_speed) * u_phase;
      vec2 g = fragCoord / cell + vec2(0.35 * sin(sway + fl * 2.1), 0.25 * sin(2.0 * sway + fl));
      vec2 id = floor(g);
      vec2 h = hash22(id + fl * 31.0 + seedInt());
      float keep = step(1.0 - u_specks * 0.35, hash21(id + fl * 7.0));
      float d = length(fract(g) - 0.2 - 0.6 * h) * cell / u_unit;
      col += lightCol * keep * exp(-d * d * (0.4 - 0.1 * fl)) * (0.06 + 0.06 * fl);
    }
  }

  col = softClip(col, 0.82);
  return vec4(toSrgb(col), 1.0);
}
`,
  }),
];
