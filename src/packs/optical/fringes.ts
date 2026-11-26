import { defineShader } from '@/engine/shader';
import { OPTICS } from './common';

/**
 * Thin-film interference. A film (the air gap under a lens, or a draining soap film) reflects light
 * from its two faces; the two reflections cancel or reinforce depending on thickness and wavelength.
 * The colour of each pixel is worked out by adding up the visible spectrum, which gives the real
 * Newton colour series: black, white, straw, magenta, blue, green, then paler pinks and greens.
 */
const thinFilm = defineShader({
  id: 'optical.thinFilm',
  name: 'Thin-film fringes',
  params: {
    shape: {
      type: 'select',
      label: 'Film',
      group: 'shape',
      default: 'lens',
      animatable: false,
      options: [
        { value: 'lens', label: "Lens on glass (Newton's rings)" },
        { value: 'soap', label: 'Soap film' },
      ],
      rand: ['lens', 'soap'],
    },
    center: { type: 'point', label: 'Point of contact', group: 'shape', default: [0.5, 0.5], rand: { x: [0.35, 0.65], y: [0.35, 0.65] }, when: (p) => p.shape === 'lens' },
    rings: { type: 'float', label: 'Fringes', group: 'shape', hint: 'How quickly the film thickens, and so how many colour bands appear.', default: 4, min: 1, max: 14, rand: [3, 5.5] },
    uneven: { type: 'float', label: 'Unevenness', group: 'distort', hint: 'Bumps in the surface bend the rings out of shape.', default: 0.45, min: 0, max: 1.5, rand: [0.25, 0.8] },
    scale: { type: 'float', label: 'Bump size', group: 'distort', default: 1.6, min: 0.5, max: 5, rand: [1.1, 2.4] },
    light: {
      type: 'select',
      label: 'Light',
      group: 'light',
      default: 'white',
      options: [
        { value: 'white', label: 'White light (rainbow fringes)' },
        { value: 'single', label: 'One colour (sharp fringes)' },
      ],
    },
    tone: { type: 'color', label: 'Light colour', group: 'light', default: '#ffb347', when: (p) => p.light === 'single' },
    vivid: { type: 'float', label: 'Colour strength', group: 'color', hint: 'Daylight washes the outer fringes pale. Higher values act like a three-colour lamp, which keeps them vivid.', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75], when: (p) => p.light === 'white' },
    brightness: { type: 'float', label: 'Brightness', group: 'light', default: 1.15, min: 0.5, max: 2, rand: [1, 1.3] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  float travel = 0.045 * u_speed * u_duration;
  float breathe = sin(TAU * cyc(0.05 * u_speed) * u_phase);
  vec2 np = uv * asp * u_scale + u_seed * 0.37;
  float bumps = loopFbm(np, travel, 3);

  // Path difference between the two reflections, in nanometres.
  float opd;
  if (u_shape == 0) {
    vec2 p = (uv - u_center) * asp;
    opd = 2200.0 * u_rings * dot(p, p) * (1.0 + 0.1 * breathe) + 700.0 * u_uneven * u_rings * 0.3 * (bumps - 0.25);
  } else {
    // A soap film hangs thin at the top and thick at the bottom, and swirls as it drains.
    float swirl = loopFbm(np * 0.6 + 7.3, travel * 0.7, 2);
    float h = uv.y + 0.22 * u_uneven * bumps + 0.1 * u_uneven * swirl * sin(uv.x * asp.x * 5.0 + u_seed);
    opd = 550.0 * u_rings * 1.3 * (h - 0.06 + 0.03 * breathe);
  }
  opd = max(opd, 0.0);
  float fw = fwidth(opd);

  vec3 col;
  if (u_light == 0) {
    // Daylight, blended with a lamp that shines in three narrow colours.
    vec3 dp3 = TAU * fw / vec3(612.0, 549.0, 464.0);
    vec3 lamp = 0.5 - 0.5 * cos(TAU * opd / vec3(612.0, 549.0, 464.0)) * exp(-0.14 * dp3 * dp3) * exp(-opd * opd / (9000.0 * 9000.0));
    col = mix(fringeColor(opd, fw), lamp, 0.8 * u_vivid);
    col = max(vibrance(col, 1.0 + 0.5 * u_vivid), 0.0);
  } else {
    float dp = TAU * fw / 580.0;
    col = toLinear(u_tone) * (0.5 - 0.5 * cos(TAU * opd / 580.0) * exp(-0.14 * dp * dp));
  }
  // Reflected light on a dark ground, with a faint sheen so the glass never goes fully black.
  col = col * u_brightness + vec3(0.012, 0.014, 0.02);
  col *= 1.0 - 0.28 * dot(uv - 0.5, uv - 0.5) * 2.0;
  return vec4(toSrgb(softLight(col, 1.6)), 1.0);
}
`,
});

/**
 * Light from several point sources that keep in step with each other, as in Young's experiment.
 * The waves are added with their phases for ten wavelengths across the spectrum, and the picture is
 * what a screen would record. Where the paths from two sources are equal every colour agrees and
 * the light is white; one or two fringes out the colours fall out of step and the fringes turn
 * spectral; further still they blur into an even glow.
 */
const spectralWaves = defineShader({
  id: 'optical.spectralWaves',
  name: 'Spectral interference',
  params: {
    sources: {
      type: 'points',
      label: 'Light sources',
      group: 'shape',
      hint: 'Drag the sources on the canvas. A white band runs midway between each pair.',
      default: [
        [0.2, 0.26],
        [0.8, 0.3],
        [0.47, 0.9],
      ],
      min: 2,
      max: 5,
      animatable: false,
    },
    wavelength: { type: 'float', label: 'Wavelength', group: 'shape', hint: 'Longer waves give broader fringes.', default: 100, min: 16, max: 240, rand: [72, 130] },
    colours: { type: 'float', label: 'Colour range', group: 'color', hint: '1 is the whole rainbow, which gives a few vivid fringes. Lower values use a narrower range of colours and give more, paler fringes.', default: 1, min: 0.1, max: 1.4, rand: [0.7, 1.15] },
    coherence: { type: 'float', label: 'Coherence', group: 'light', hint: 'How many fringes stay visible either side of each white band.', default: 5, min: 1, max: 40, rand: [3.5, 8] },
    contrast: { type: 'float', label: 'Contrast', group: 'light', hint: 'Higher values leave only the brightest fringes standing out of the dark.', default: 0.55, min: 0, max: 1, rand: [0.4, 0.75] },
    reach: { type: 'float', label: 'Reach', group: 'light', hint: 'How far each source shines before it fades.', default: 0.8, min: 0.15, max: 2, rand: [0.6, 1.1] },
    brightness: { type: 'float', label: 'Brightness', group: 'light', default: 1.2, min: 0.4, max: 2.5, rand: [1, 1.4] },
    sway: { type: 'float', label: 'Sway', group: 'motion', hint: 'How far the fringes swing from side to side, in fringe widths.', default: 1.2, min: 0, max: 4, rand: [0.7, 1.8] },
    speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = uv * asp;
  float px = 1.0 / u_resolution.y;
  float lam = u_wavelength * u_unit / u_resolution.y;
  float tau = TAU * cyc(0.05 * u_speed) * u_phase;
  int n = min(u_sourcesCount, 5);

  float dist[5];
  float amp[5];
  vec2 dir[5];
  float ampSum = 0.0, plain = 0.0, glow = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= n) break;
    vec2 d = p - u_sources[i] * asp;
    float r = length(d);
    dir[i] = d / max(r, 1e-4);
    // Each source is delayed a little, now more, now less: that is what makes the fringes swing.
    dist[i] = r + u_sway * lam * 0.5 * sin(tau + 2.1 * float(i));
    amp[i] = inversesqrt(1.0 + r / u_reach);
    ampSum += amp[i];
    plain += amp[i] * amp[i];
    glow += exp(-r * r / (0.011 * 0.011)) + 0.2 * exp(-r / 0.03);
  }

  vec3 sum = vec3(0.0), norm = vec3(0.0);
  for (int c = 0; c < 10; c++) {
    float t = (float(c) + 0.5) / 10.0;
    float k = TAU / (lam * (1.0 + 0.56 * u_colours * (t - 0.5)));
    // Lowering the even glow that does not take part in the interference deepens the dark fringes.
    float bright = plain * (1.0 - 0.75 * u_contrast);
    for (int i = 1; i < 5; i++) {
      if (i >= n) break;
      for (int j = 0; j < 4; j++) {
        if (j >= i) break;
        float dr = dist[i] - dist[j];
        // Fringes finer than a pixel fade to their average, and so do those too far from equal paths.
        float w = k * length(dir[i] - dir[j]) * px;
        float far = dr / (u_coherence * lam);
        bright += 2.0 * amp[i] * amp[j] * cos(k * dr) * exp(-0.14 * w * w - far * far);
      }
    }
    vec3 tone = spectrum(t);
    sum += tone * max(bright, 0.0);
    norm += tone;
  }
  vec3 light = sum / (norm * ampSum * ampSum);

  // Fade toward the far field, so the sources read as lamps in the dark.
  float fall = ampSum / float(max(n, 1));
  light = max(vibrance(light, 1.0 + 0.5 * u_contrast), 0.0);
  vec3 col = pow(light, vec3(0.9 + 0.5 * u_contrast)) * u_brightness * (0.3 + 0.7 * fall * fall) * (1.5 + 2.6 * u_contrast);
  col += vec3(1.0, 0.97, 0.9) * glow * 0.9;
  col += vec3(0.006, 0.008, 0.016);
  return vec4(toSrgb(softLight(col, 1.3)), 1.0);
}
`,
});

/**
 * Photoelasticity: a clear plastic sheet between crossed polarising filters, squeezed at a few points.
 * Stress makes the plastic split light into two rays that travel at different speeds; the delay
 * between them gives the rainbow bands (isochromatics), and wherever the stress lines up with the
 * filters the light is blocked, giving the dark brushes (isoclinics) that turn with the filters.
 * The optics are computed properly; the stress is a simplified version of the textbook field of a
 * point load (strongest along the push, fading with distance), added up over all the loads.
 */
const photoelastic = defineShader({
  id: 'optical.photoelastic',
  name: 'Photoelastic stress',
  params: {
    loads: {
      type: 'points',
      label: 'Pressure points',
      group: 'shape',
      hint: 'Drag the points where the sheet is squeezed.',
      default: [
        [0.2, 0.3],
        [0.8, 0.26],
        [0.5, 0.86],
        [0.48, 0.44],
      ],
      min: 2,
      max: 6,
      animatable: false,
    },
    stress: { type: 'float', label: 'Pressure', group: 'shape', hint: 'More pressure gives more colour bands.', default: 1, min: 0.2, max: 3, rand: [0.7, 1.5] },
    brushes: { type: 'float', label: 'Dark brushes', group: 'light', hint: 'How strongly the dark crosses show. 0 is the view through circular filters, which hides them.', default: 0.85, min: 0, max: 1, rand: [0.6, 1] },
    filterAngle: { type: 'angle', label: 'Filter angle', group: 'light', default: 0, rand: [0, 90] },
    brightness: { type: 'float', label: 'Brightness', group: 'light', default: 1.25, min: 0.5, max: 2.5, rand: [1.1, 1.5] },
    speed: { type: 'float', label: 'Filter turning speed', group: 'motion', hint: 'Turning the filters sweeps the dark brushes round while the colours stay put.', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
  },
  frag: /* glsl */ `
${OPTICS}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 asp = aspect();
  vec2 p = uv * asp;
  vec2 mid = 0.5 * asp;
  float pulse = 1.0 + 0.08 * sin(TAU * cyc(0.05 * u_speed) * u_phase);

  // Add up the stress of every load. Only two numbers are needed for the optics:
  // (sxx - syy) and 2 * sxy, which together give the size and direction of the shear.
  vec2 shear = vec2(0.0);
  float nearest = 1e9;
  for (int i = 0; i < 6; i++) {
    if (i >= u_loadsCount) break;
    vec2 c = u_loads[i] * asp;
    vec2 d = p - c;
    float r = length(d);
    nearest = min(nearest, r);
    vec2 rh = d / max(r, 1e-4);
    // Each point presses toward the middle of the sheet.
    vec2 push = normalize(mid - c + vec2(1e-4, 0.0));
    float s = (0.35 + 0.65 * dot(push, rh)) / (r + 0.03);
    shear += s * vec2(rh.x * rh.x - rh.y * rh.y, 2.0 * rh.x * rh.y);
  }
  float diff = length(shear);
  float opd = 170.0 * u_stress * pulse * diff;
  vec3 col = fringeColor(opd, fwidth(opd));

  // Crossed filters block the light wherever the stress direction matches theirs.
  vec2 axis = shear / max(diff, 1e-5);
  float turn = u_filterAngle + 0.25 * TAU * cyc(0.05 * u_speed) * u_phase;
  float c4 = axis.x * axis.x - axis.y * axis.y, s4 = 2.0 * axis.x * axis.y;
  float iso = 0.5 - 0.5 * (c4 * cos(4.0 * turn) + s4 * sin(4.0 * turn));
  col *= mix(1.0, smoothstep(0.0, 0.5, iso), u_brushes);

  col = col * u_brightness + vec3(0.01, 0.012, 0.018);
  // The metal pins that do the squeezing.
  col = mix(col, vec3(0.02), edgeAA(nearest - 0.011, 1.0 / u_resolution.y));
  return vec4(toSrgb(softLight(col, 1.6)), 1.0);
}
`,
});

export const generators = [thinFilm, spectralWaves, photoelastic];
