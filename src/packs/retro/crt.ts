import { defineShader } from '@/engine/shader';
import type { ParamValues } from '@/engine/types';
import { RETRO_GLSL } from './shared';

/**
 * CRT aesthetic: an old beige computer monitor glowing in a dark room. Your text prints line by
 * line in phosphor green on the curved glass, with scanlines, an aperture grille, a soft phosphor
 * glow, a refresh band rolling down, a blinking cursor and the light spilling onto the desk.
 */

const ROWS = 8;
const COLS = 30;

/** The text as exactly ROWS lines of COLS characters, so the shader knows where every line sits. */
function terminal(p: ParamValues): string[] {
  const lines = String(p.text ?? '')
    .replace(/\t/g, '  ')
    .split('\n')
    .slice(0, ROWS)
    .map((l) => l.slice(0, COLS));
  while (lines.length < ROWS) lines.push('');
  return lines;
}

const spec = (lines: string[]) => ({ text: lines.map((l) => l.padEnd(COLS, ' ')).join('\n'), font: 'mono' as const, weight: 600, size: 0.04, lineHeight: 1.3, align: 'center' as const, x: 0.5, y: 0.5 });

export const generators = [
  defineShader({
    id: 'retro.crt',
    name: 'CRT monitor',
    palette: { mode: 'discrete', min: 1, max: 3, default: ['#41ff7a'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Screen text', group: 'shape', multiline: true, maxLength: 240, default: 'READY.\n> LOAD "STARFIELD",8\nSEARCHING FOR STARFIELD\nLOADING\n> RUN\n\nHELLO, OPERATOR.', rand: ['READY.\n> LOAD "STARFIELD",8\nSEARCHING FOR STARFIELD\nLOADING\n> RUN\n\nHELLO, OPERATOR.', 'C:\\> DIR\n\nAUTOEXEC BAT     512\nCONFIG   SYS     256\nGAMES        <DIR>\n\nC:\\> CD GAMES', 'WELCOME TO THE GRID\n\n> CONNECT 555-0199\nDIALING...\nCARRIER 2400\nCONNECTED.', 'SYSTEM CHECK\nMEMORY  640K  OK\nDISK    A:    OK\nCLOCK   SET   OK\n\nALL SYSTEMS GO'] },
      curve: { type: 'float', label: 'Glass curve', group: 'distort', default: 1, min: 0, max: 2, rand: [0.7, 1.4] },
      scanlines: { type: 'float', label: 'Scanlines', group: 'texture', default: 0.6, min: 0, max: 1, rand: [0.4, 0.8] },
      glow: { type: 'float', label: 'Phosphor glow', group: 'light', default: 1, min: 0, max: 2, rand: [0.7, 1.3] },
      flicker: { type: 'float', label: 'Flicker', group: 'light', default: 0.4, min: 0, max: 1, rand: [0.2, 0.6] },
      speed: { type: 'float', label: 'Typing speed', group: 'motion', hint: 'How quickly the lines print. 0 shows all the text.', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      body: { type: 'color', label: 'Case colour', group: 'color', default: '#d6cdb6' },
      room: { type: 'bool', label: 'Room', group: 'color', hint: 'Turn off to keep only the monitor, on a transparent ground.', default: true },
    },
    texts: {
      screen: (p) => spec(terminal(p)),
      cursor: (p) => {
        const lines = terminal(p);
        let row = 0;
        lines.forEach((l, i) => {
          if (l.trim()) row = i;
        });
        let col = lines[row].trimEnd().length + (lines[row].trim() ? 1 : 0);
        if (col >= COLS && row < ROWS - 1) {
          row += 1;
          col = 0;
        }
        col = Math.min(col, COLS - 1);
        const blank = lines.map(() => ''.padEnd(COLS, ' '));
        blank[row] = `${''.padEnd(col, ' ')}█`;
        return spec(blank);
      },
    },
    frag: /* glsl */ `
${RETRO_GLSL}

float ar, px;

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  sortPalette();
  ar = u_resolution.x / u_resolution.y;
  px = 1.0 / u_resolution.y;
  vec2 p = (uv - 0.5) * vec2(ar, 1.0);
  vec3 phos = sp_cols[sp_n - 1];
  float k = min(1.0, ar / 1.22);
  vec2 sc = vec2(0.0, -0.035 * k);
  vec2 sh = vec2(0.4133, 0.31) * k;
  vec2 cc = sc + vec2(0.0, 0.035 * k);
  vec2 ch = sh + vec2(0.085, 0.115) * k;
  float lp = u_speed > 0.0 ? fract(u_phase * cyc(0.1 * u_speed)) : 0.8;

  // The room: dark, lit by the screen, with a desk under the monitor.
  vec4 acc = vec4(0.0);
  float deskY = cc.y + ch.y;
  if (u_room) {
    vec3 room = vec3(0.05, 0.055, 0.065) * (1.0 - 0.4 * uv.y);
    room += phos * 0.16 * exp(-length((p - sc) * vec2(0.7, 1.0)) / 0.35);
    if (p.y > deskY) {
      float dd = p.y - deskY;
      room = vec3(0.11, 0.095, 0.08) * (0.7 + 0.3 * exp(-dd * 6.0));
      room += phos * 0.12 * exp(-abs(p.x) / (0.4 * k)) * exp(-dd * 5.0);
      room *= 1.0 - 0.55 * exp(-dd / 0.03) * (1.0 - smoothstep(ch.x - 0.05, ch.x + 0.05, abs(p.x)));
    }
    acc = vec4(room, 1.0);
  }

  // The case: rounded, bevelled beige plastic.
  float dCase = sdRoundRect(p - cc, ch, 0.045 * k);
  if (dCase < 3.0 * px) {
    float e = 0.002;
    vec2 g = vec2(sdRoundRect(p - cc + vec2(e, 0.0), ch, 0.045 * k) - sdRoundRect(p - cc - vec2(e, 0.0), ch, 0.045 * k),
                  sdRoundRect(p - cc + vec2(0.0, e), ch, 0.045 * k) - sdRoundRect(p - cc - vec2(0.0, e), ch, 0.045 * k));
    g = normalize(g + 1e-6);
    float bevel = smoothstep(-0.02 * k, 0.0, dCase);
    vec3 caseCol = u_body * (1.02 - 0.22 * (p.y - cc.y + ch.y) / (2.0 * ch.y));
    caseCol *= 1.0 + bevel * 0.35 * dot(-g, normalize(vec2(-0.6, -0.8)));
    caseCol += phos * 0.05;
    // Vents and a power light on the chin.
    vec2 chin = p - vec2(cc.x, cc.y + ch.y - 0.055 * k);
    for (int i = 0; i < 4; i++) {
      float dv = sdRoundRect(chin - vec2(-ch.x * 0.62 + float(i) * 0.03 * k, 0.0), vec2(0.008 * k, 0.022 * k), 0.006 * k);
      caseCol *= 1.0 - 0.35 * fillAA(dv, px);
    }
    vec2 led = chin - vec2(ch.x * 0.72, 0.0);
    float blinkLed = 0.75 + 0.25 * step(0.5, fract(lp * 6.0));
    caseCol = mix(caseCol, phos * 1.2 * blinkLed, fillAA(length(led) - 0.008 * k, px));
    caseCol += phos * 0.5 * exp(-length(led) / (0.012 * k)) * blinkLed;
    acc = mix(acc, vec4(caseCol, 1.0), fillAA(dCase, px));
  }

  // The recess around the glass.
  float dBez = sdRoundRect(p - sc, sh + 0.022 * k, 0.04 * k);
  acc.rgb = mix(acc.rgb, mix(u_body * 0.35, u_body * 0.75, smoothstep(-0.022 * k, 0.0, dBez)), fillAA(dBez, px));

  // The glass: curved, with the picture on it.
  vec2 s = (p - sc) / sh;
  vec2 s2 = s * (1.0 + 0.055 * u_curve * dot(s, s));
  float dGlass = sdRoundRect(s2, vec2(1.0), 0.14) * sh.y;
  if (dGlass < 2.0 * px) {
    vec2 st = s2 * 0.5 + 0.5;
    vec2 tuv = 0.5 + (st - 0.5) * vec2(0.8267 / ar, 0.62);
    vec2 axs = vec2(1.0 / ar, 1.0);
    // Lines print one after another, hold, then the screen clears.
    float lh = 0.04 * 1.3;
    float row = floor((tuv.y - (0.5 - 4.0 * lh)) / lh);
    float shown = lp < 0.6 ? floor(lp / 0.6 * 9.0) : 9.0;
    float vis = step(row, shown - 1.0) * (1.0 - smoothstep(0.93, 0.97, lp));
    float txt = textAt(u_screen, tuv) * vis;
    float cur = textAt(u_cursor, tuv) * step(0.6, lp) * step(fract(lp * 14.0), 0.5) * (1.0 - smoothstep(0.93, 0.97, lp));
    float glow = 0.0;
    for (int i = 0; i < 10; i++) {
      float t = float(i) * TAU / 10.0;
      vec2 o = vec2(cos(t), sin(t)) * axs;
      glow += textAt(u_screen, tuv + o * 0.0035) + 0.6 * textAt(u_screen, tuv + o * 0.009);
    }
    glow *= vis / 16.0;
    float lit = max(txt, cur);
    vec3 scr = phos * 0.025 + phos * (lit * 1.05 + glow * 0.7 * u_glow);
    // Rolling refresh band and a little flicker.
    float band = exp(-pow((fract(st.y - fract(u_phase * cyc(0.2 * u_speed))) - 0.5) * 7.0, 2.0));
    scr *= 1.0 + 0.12 * band;
    float flick = hash11(floor(fract(u_phase * cyc(12.0 * sign(u_speed))) * 120.0) + seedInt());
    scr *= 1.0 - 0.05 * u_flicker * flick;
    // Scanlines and an aperture grille, faded out where they would be finer than a pixel.
    float hpx = 2.0 * sh.y * u_resolution.y;
    float spacing = 3.2 * u_unit;
    float sl = 0.5 + 0.5 * cos(TAU * st.y * hpx / spacing);
    scr *= 1.0 - u_scanlines * 0.55 * sl * smoothstep(2.0, 3.5, spacing);
    float gx = st.x * hpx * (4.0 / 3.0) / (spacing * 0.9);
    vec3 grille = 0.75 + 0.25 * cos(TAU * (gx + vec3(0.0, 0.333, 0.667)));
    scr *= mix(vec3(1.0), grille, 0.6 * smoothstep(2.0, 3.5, spacing));
    // Vignette, glass reflections and a dark rim.
    scr *= 1.0 - 0.45 * pow(dot(s2, s2) * 0.5, 2.0);
    scr += vec3(0.85, 0.9, 1.0) * 0.06 * exp(-length((s2 - vec2(-0.55, -0.6)) * vec2(1.0, 1.8)) * 2.2);
    scr += vec3(1.0) * 0.025 * (1.0 - smoothstep(-0.6, 0.2, s2.y + s2.x * 0.3));
    scr *= smoothstep(0.0, 0.012, -dGlass) * 0.6 + 0.4;
    acc = mix(acc, vec4(scr, 1.0), fillAA(dGlass, px));
  }
  vec3 col = rolloff(acc.rgb);
  return vec4(clamp(col, 0.0, 1.0), clamp(acc.a, 0.0, 1.0));
}
`,
  }),
];
