import { defineShader } from '@/engine/shader';
import { GLITCH } from './common';

/**
 * Glitches that break the picture beneath into blocks and slices. All of them read the picture
 * away from their own pixel, so none can be rendered in separate tiles.
 */

/**
 * A broken digital stream: mostly a few slipped slices, then bursts where whole slices slide and
 * wrap, smear one column into long streaks, lose colour channels or invert, solid error bars
 * appear and the frame jumps up or down.
 */
const digital = defineShader({
  id: 'glitch.digital',
  name: 'Digital glitch',
  effect: true,
  caps: { tile: 'none' },
  params: {
    amount: { type: 'float', label: 'Damage', group: 'distort', default: 0.65, min: 0, max: 1, rand: [0.5, 0.85] },
    bursts: {
      type: 'float',
      label: 'Bad moments',
      group: 'motion',
      hint: 'How often the stream breaks badly instead of just slipping.',
      default: 0.35,
      min: 0,
      max: 1,
      rand: [0.25, 0.5],
    },
    slices: { type: 'float', label: 'Broken slices', group: 'distort', hint: 'How many slices of the picture go wrong.', default: 0.6, min: 0, max: 1, rand: [0.45, 0.8] },
    smear: {
      type: 'float',
      label: 'Pixel streaks',
      group: 'distort',
      hint: 'Broken slices that drag one column of pixels into long streaks.',
      default: 0.6,
      min: 0,
      max: 1,
      rand: [0.35, 0.8],
    },
    bars: { type: 'float', label: 'Error bars', group: 'color', hint: 'Solid bars of pure colour in bad moments.', default: 0.35, min: 0, max: 1, rand: [0.15, 0.5] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', hint: '0 freezes one broken frame.', default: 8, min: 0, max: 24, step: 1, rand: [5, 12] },
  },
  frag: /* glsl */ `
${GLITCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  float burst = burstAt(k, u_bursts);
  float power = u_amount * mix(0.35, 1.0, burst);

  vec2 st = uv;
  // In a bad moment the whole frame may jump up or down, wrapping round with a hard seam.
  if (burst > 0.5 && rnd(k, 3.0) < 0.45) st.y = fract(st.y + (rnd(k, 4.0) - 0.5) * 0.6 * u_amount);

  // Slices of uneven height: a few wide bands, each cut into a random number of thin ones.
  float coarseN = 3.0 + floor(5.0 * rnd(k, 5.0));
  float cy = st.y * coarseN + rnd(k, 6.0);
  float coarse = floor(cy);
  float fineN = 1.0 + floor(12.0 * cellRnd(vec2(coarse, 0.0), k, 7.0));
  float slice = coarse * 16.0 + floor(fract(cy) * fineN);
  vec2 r1 = cellRnd2(vec2(slice, 1.0), k, 8.0);
  vec2 r2 = cellRnd2(vec2(slice, 2.0), k, 8.0);
  vec2 r3 = cellRnd2(vec2(slice, 3.0), k, 8.0);

  bool broken = r1.x < u_slices * (0.1 + 0.55 * power);
  float colW = 6.0 * u_unit / u_resolution.x;
  if (broken) {
    // Slide sideways by whole 6-pixel columns, wrapping round.
    float shift = (r1.y - 0.5) * 0.7 * power;
    st.x = fract(st.x + floor(shift / colW + 0.5) * colW);
  }
  // Streaks: past a point the slice repeats one column, dragged across the rest of the slice.
  float pS = 0.55 * u_smear;
  bool smeared = broken && r2.x < pS;
  if (smeared) st.x = r3.x > 0.4 ? min(st.x, r2.y) : max(st.x, r2.y);

  // Colour channels slip apart a little, more in bad moments.
  float split = (1.5 + 9.0 * power * burst) * u_unit / u_resolution.x;
  vec4 mid = underWrap(st);
  vec3 col = vec3(underWrap(st + vec2(split, 0.0)).r, mid.g, underWrap(st - vec2(split, 0.0)).b);

  if (broken && !smeared) {
    float m = (r2.x - pS) / max(1.0 - pS, 1e-3);
    if (m < 0.35) {
      // Only one channel arrives.
      float c = floor(r3.y * 3.0);
      col = c < 0.5 ? vec3(col.r * 1.1, 0.0, 0.05) : c < 1.5 ? vec3(0.0, col.g, col.b) : vec3(col.r, 0.0, col.b);
    } else if (m < 0.55) {
      col = 1.0 - col;
    } else if (m < 0.75) {
      col = floor(col * 3.0 + 0.5) / 3.0;
    }
  }

  // Error bars: solid blocks of pure colour where the decoder lost the data.
  if (broken && burst > 0.5 && r3.y < u_bars) {
    vec2 rb = cellRnd2(vec2(slice, 9.0), k, 8.0);
    if (fract(uv.x - rb.x) < 0.05 + 0.35 * rb.y) {
      float pick = floor(cellRnd(vec2(slice, 11.0), k, 8.0) * 5.0);
      col = pick < 0.5 ? vec3(1.0, 0.0, 1.0) : pick < 1.5 ? vec3(0.0, 1.0, 0.3) : pick < 2.5 ? vec3(0.0, 0.9, 1.0) : pick < 3.5 ? vec3(1.0) : vec3(0.0);
    }
  }
  return vec4(col, mid.a);
}
`,
});

/**
 * Pixelation: the picture as big square pixels. The pixel size jumps between steps, or only
 * random patches are pixelated, like a censor block gone wrong; dark gaps turn it into an LED wall.
 */
const pixelate = defineShader({
  id: 'glitch.pixelate',
  name: 'Pixelation',
  effect: true,
  caps: { tile: 'none' },
  params: {
    size: { type: 'float', label: 'Pixel size', group: 'shape', hint: 'Relative to the artwork, so exports match the preview.', default: 26, min: 3, max: 200, rand: [16, 44] },
    area: {
      type: 'select',
      label: 'Where',
      group: 'shape',
      default: 'all',
      options: [
        { value: 'all', label: 'Whole picture' },
        { value: 'patches', label: 'Random patches' },
        { value: 'bands', label: 'Bands across' },
      ],
      rand: ['all', 'patches', 'bands'],
    },
    jumps: {
      type: 'float',
      label: 'Size jumps',
      group: 'motion',
      hint: 'How much the pixel size jumps from one step to the next. 0 keeps one size.',
      default: 0.6,
      min: 0,
      max: 1,
      rand: [0.35, 0.8],
    },
    smooth: { type: 'bool', label: 'Average each pixel', group: 'texture', hint: 'Off takes one point from each pixel, which shimmers more.', default: true },
    gap: { type: 'float', label: 'Gaps', group: 'texture', hint: 'Dark lines between the pixels, like an LED wall.', default: 0.12, min: 0, max: 0.6, rand: [0, 0.25] },
    levels: { type: 'int', label: 'Colour levels', group: 'color', hint: 'Shades per colour channel. 0 keeps every shade.', default: 0, min: 0, max: 16, rand: [0, 8] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', default: 3, min: 0, max: 16, step: 1, rand: [2, 6] },
  },
  frag: /* glsl */ `
${GLITCH}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  vec4 src = backdrop(uv);
  float px = u_size * u_unit;

  if (u_area == 1) {
    // Patches: random rectangles on a coarse grid, each with its own pixel size.
    vec2 patchPx = vec2(5.0, 3.5) * max(u_size, 12.0) * u_unit;
    vec2 pc = floor((fragCoord + rnd2(k, 21.0) * patchPx) / patchPx);
    if (cellRnd(pc, k, 22.0) > 0.38) return src;
    px *= exp2(1.6 * u_jumps * (cellRnd(pc, k, 23.0) * 2.0 - 1.0));
  } else if (u_area == 2) {
    float bandH = 2.5 * max(u_size, 12.0) * u_unit;
    float band = floor((fragCoord.y + rnd(k, 24.0) * bandH) / bandH);
    if (cellRnd(vec2(band, 0.0), k, 25.0) > 0.45) return src;
    px *= exp2(1.6 * u_jumps * (cellRnd(vec2(band, 1.0), k, 26.0) * 2.0 - 1.0));
  } else {
    px *= exp2(1.6 * u_jumps * (rnd(k, 1.0) * 2.0 - 1.0));
  }
  px = max(px, 1.0);

  // The grid itself also slips a little each step.
  vec2 origin = (rnd2(k, 2.0) - 0.5) * px * min(u_jumps * 2.0, 1.0);
  vec2 g = (fragCoord - origin) / px;
  vec2 cell = floor(g);
  vec4 c;
  if (u_smooth) {
    vec4 acc = vec4(0.0);
    for (int y = 0; y < 4; y++) {
      for (int x = 0; x < 4; x++) {
        vec2 at = (cell + (vec2(float(x), float(y)) + 0.5) / 4.0) * px + origin;
        vec4 s = under(at / u_resolution);
        acc += vec4(s.rgb * s.a, s.a);
      }
    }
    acc /= 16.0;
    c = acc.a > 0.0 ? vec4(acc.rgb / acc.a, acc.a) : vec4(0.0);
  } else {
    c = under(((cell + 0.5) * px + origin) / u_resolution);
  }
  if (u_levels > 1) {
    float n = float(u_levels - 1);
    c.rgb = floor(c.rgb * n + 0.5) / n;
  }
  // Dark gaps between pixels, with a soft edge one artwork pixel wide.
  vec2 f = fract(g);
  float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * px;
  float g0 = u_gap * 0.5 * px;
  float inside = u_gap > 0.0 ? smoothstep(g0 - 0.75, g0 + 0.75, edge) : 1.0;
  c.rgb *= mix(0.12, 1.0, inside);
  return c;
}
`,
});

/**
 * A corrupted JPEG. The picture is coded as a stream of 8×8 blocks; a damaged byte shifts every
 * later block out of place and adds a colour cast that carries on to the end, some blocks lose
 * their detail and show the raw wave patterns of the code, and a cut-off file ends in grey.
 */
const corrupt = defineShader({
  id: 'glitch.corrupt',
  name: 'Digital corruption',
  effect: true,
  caps: { tile: 'none' },
  params: {
    block: { type: 'float', label: 'Block size', group: 'shape', hint: 'Size of the coded blocks, relative to the artwork.', default: 16, min: 4, max: 60, rand: [12, 24] },
    errors: { type: 'int', label: 'Damaged spots', group: 'distort', hint: 'Points in the file where the data goes wrong.', default: 3, min: 1, max: 8, rand: [2, 5] },
    shift: {
      type: 'float',
      label: 'Slip',
      group: 'distort',
      hint: 'How far the picture slips sideways after each damaged spot.',
      default: 0.35,
      min: 0,
      max: 1,
      rand: [0.2, 0.5],
    },
    cast: { type: 'float', label: 'Colour cast', group: 'color', hint: 'How strongly the colours go wrong after each damaged spot.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.7] },
    patterns: { type: 'float', label: 'Block patterns', group: 'texture', hint: 'Blocks that lose their detail and show stripes or checks instead.', default: 0.1, min: 0, max: 1, rand: [0.05, 0.18] },
    grey: { type: 'float', label: 'Cut off', group: 'distort', hint: 'How often the file ends early and the rest of the picture is grey.', default: 0.25, min: 0, max: 1, rand: [0.1, 0.35] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', hint: '0 freezes one damaged frame.', default: 3, min: 0, max: 16, step: 1, rand: [2, 6] },
  },
  frag: /* glsl */ `
${GLITCH}

vec3 toYcc(vec3 c) { return vec3(dot(c, vec3(0.299, 0.587, 0.114)), dot(c, vec3(-0.1687, -0.3313, 0.5)), dot(c, vec3(0.5, -0.4187, -0.0813))); }
vec3 fromYcc(vec3 y) { return vec3(y.x + 1.402 * y.z, y.x - 0.34414 * y.y - 0.71414 * y.z, y.x + 1.772 * y.y); }

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  float bpx = max(u_block * u_unit, 2.0);
  vec2 gridN = ceil(u_resolution / bpx);
  vec2 cell = floor(fragCoord / bpx);
  vec2 inBlock = fragCoord - cell * bpx;
  float total = gridN.x * gridN.y;
  float idx = cell.y * gridN.x + cell.x;          // position in the stream, row after row

  // Each damaged spot slips every later block and shifts the colours, and the errors add up.
  float slip = 0.0, hits = 0.0;
  vec3 drift = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= u_errors) break;
    float fi = float(i);
    float at = floor((0.06 + 0.84 * rnd(k, 10.0 + fi)) * total);
    if (idx >= at) {
      hits += 1.0;
      slip += floor((rnd(k, 20.0 + fi) - 0.5) * 2.0 * u_shift * gridN.x + 0.5);
      vec2 cc = rnd2(k, 30.0 + fi) - 0.5;
      drift += vec3((rnd(k, 40.0 + fi) - 0.5) * 0.25, cc * 0.42) * u_cast;
    }
  }
  float src = mod(idx - slip, total);
  vec2 scell = vec2(mod(src, gridN.x), floor(src / gridN.x));
  vec4 pic = under((scell * bpx + inBlock) / u_resolution);
  vec3 ycc = toYcc(pic.rgb) + drift;

  // Blocks that lost their detail: one flat tone plus a single wave pattern from the code.
  float pChance = u_patterns * (hits > 0.0 ? 1.0 : 0.0);
  if (cellRnd(cell, k, 60.0) < pChance) {
    vec2 fq = floor(cellRnd2(cell, k, 61.0) * 4.0);
    if (fq.x + fq.y < 0.5) fq.x = 1.0;
    vec2 t = (inBlock / bpx) * 8.0;
    float wave = cos(PI * fq.x * (floor(t.x) + 0.5) / 8.0) * cos(PI * fq.y * (floor(t.y) + 0.5) / 8.0);
    vec3 dc = toYcc(under((scell * bpx + 0.5 * bpx) / u_resolution).rgb) + drift;
    ycc = vec3(dc.x + wave * 0.28 * (0.5 + cellRnd(cell, k, 62.0)), dc.yz);
  }
  vec3 col = fromYcc(ycc);

  // A file cut short: past a late point in the stream there is no data, and decoders paint grey.
  if (rnd(k, 50.0) < u_grey && idx >= floor((0.62 + 0.33 * rnd(k, 51.0)) * total)) col = vec3(0.5);
  return vec4(clamp(col, 0.0, 1.0), pic.a);
}
`,
});

/**
 * The picture as a broken mirror: shards (or rectangular tiles) that each show their own part
 * of it a little shifted, turned and scaled, separated by dark cracks with a glint along one side.
 * The pieces jolt into new positions in steps, sometimes nearly whole, sometimes badly scattered.
 */
const fragment = defineShader({
  id: 'glitch.fragment',
  name: 'Image fragmentation',
  effect: true,
  caps: { tile: 'none' },
  params: {
    pieces: {
      type: 'select',
      label: 'Pieces',
      group: 'shape',
      default: 'shards',
      options: [
        { value: 'shards', label: 'Shards' },
        { value: 'tiles', label: 'Rectangles' },
      ],
      rand: ['shards', 'tiles'],
    },
    size: { type: 'float', label: 'Piece size', group: 'shape', hint: 'As a share of the artwork height.', default: 0.22, min: 0.04, max: 0.6, rand: [0.16, 0.3] },
    scatter: { type: 'float', label: 'Scatter', group: 'distort', hint: 'How far the pieces move out of place.', default: 0.5, min: 0, max: 1, rand: [0.35, 0.7] },
    turn: { type: 'float', label: 'Turn', group: 'distort', hint: 'How much each piece is turned.', default: 0.35, min: 0, max: 1, rand: [0.2, 0.55] },
    cracks: { type: 'float', label: 'Cracks', group: 'texture', hint: 'Width of the dark gaps between pieces.', default: 4.5, min: 0, max: 14, rand: [3, 6] },
    glint: { type: 'float', label: 'Glint', group: 'light', hint: 'A bright edge along one side of each piece.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
    rate: { type: 'float', label: 'Changes per second', group: 'motion', hint: '0 holds one arrangement.', default: 2, min: 0, max: 12, step: 1, rand: [1, 4] },
  },
  frag: /* glsl */ `
${GLITCH}

// Voronoi cells: x = distance to the nearest edge, yz = offset from the cell's own point; id out.
vec3 shardCell(vec2 x, out vec2 id) {
  vec2 n = floor(x), f = fract(x);
  vec2 mg = vec2(0.0), mr = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + 0.1 + 0.8 * cellRnd2(n + g, 0.0, 70.0) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 r = g + 0.1 + 0.8 * cellRnd2(n + g, 0.0, 70.0) - f;
      vec2 dr = r - mr;
      if (dot(dr, dr) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(dr)));
    }
  }
  id = n + mg;
  return vec3(md, -mr);
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float k = stepAt(u_rate);
  vec2 asp = aspect();
  vec2 p = uv * asp / u_size;
  vec2 id;
  float edge;                 // distance to the nearest crack, in piece units
  vec2 local;                 // position inside the piece relative to its middle
  vec2 lightDir = normalize(vec2(-0.6, -0.8));
  float side;
  if (u_pieces == 1) {
    // Rectangles: rows of uneven bricks.
    float row = floor(p.y * 1.5);
    float wide = 0.6 + 1.2 * cellRnd(vec2(row, 3.0), 0.0, 71.0);
    float x = p.x / wide + cellRnd(vec2(row, 4.0), 0.0, 71.0);
    id = vec2(floor(x), row);
    vec2 f = vec2(fract(x) * wide, fract(p.y * 1.5) / 1.5);
    vec2 half_ = vec2(wide, 1.0 / 1.5) * 0.5;
    local = f - half_;
    edge = min(half_.x - abs(local.x), half_.y - abs(local.y));
    side = abs(local.x) / half_.x > abs(local.y) / half_.y ? -sign(local.x) * lightDir.x : -sign(local.y) * lightDir.y;
  } else {
    vec3 v = shardCell(p, id);
    edge = v.x;
    local = v.yz;
    side = dot(normalize(local + 1e-5), -lightDir);
  }

  // How scattered this step is: mostly a little, sometimes a lot.
  float strength = u_scatter * mix(0.35, 1.0, smoothstep(0.3, 0.85, rnd(k, 1.0)));
  vec2 jr = cellRnd2(id, k, 72.0) - 0.5;
  float tr = cellRnd(id, k, 73.0) - 0.5;
  float sc = 1.0 + (cellRnd(id, k, 74.0) - 0.5) * 0.25 * strength;
  vec2 centre = p - local;
  vec2 q = centre + rot(tr * 1.8 * u_turn * strength) * local / sc + jr * 1.3 * strength;
  vec4 c = underMirror(q * u_size / asp);

  // Cracks and a glint along the lit side of each piece.
  float pxUnit = u_unit / (u_resolution.y * u_size);   // one artwork unit in piece units
  float crack = u_cracks * 0.5 * pxUnit;
  float aa = 1.0 / (u_resolution.y * u_size);
  float open = smoothstep(crack - aa, crack + aa, edge);
  float shine = u_glint * (1.0 - smoothstep(crack, crack + 7.0 * pxUnit, edge)) * smoothstep(0.1, 0.8, side);
  vec3 col = mix(vec3(0.03), c.rgb, open);
  col += shine * 0.9 * open * (1.0 - 0.5 * col);
  return vec4(col, max(c.a, 1.0 - open));
}
`,
});

/**
 * Datamoshing, imitated. A video codec stores most frames as motion: "move this 16×16 block
 * from there". Remove the key frames and keep the motion, and the old picture is dragged around
 * in blocks. Here one blocky motion field is applied to the picture over and over (like a
 * duplicated P-frame), so colours smear and swirl, some blocks refresh, and a key frame cleans
 * everything up at regular intervals.
 */
const datamosh = defineShader({
  id: 'glitch.datamosh',
  name: 'Datamosh',
  effect: true,
  caps: { tile: 'none' },
  params: {
    block: { type: 'float', label: 'Block size', group: 'shape', hint: 'Size of the moving blocks, relative to the artwork.', default: 26, min: 8, max: 80, rand: [18, 36] },
    flow: { type: 'float', label: 'Motion', group: 'distort', hint: 'How far blocks move in each frame.', default: 0.45, min: 0, max: 1, rand: [0.3, 0.65] },
    chaos: { type: 'float', label: 'Chaos', group: 'distort', hint: 'Blocks that wander off in their own direction.', default: 0.3, min: 0, max: 1, rand: [0.15, 0.5] },
    refresh: { type: 'float', label: 'Refresh', group: 'distort', hint: 'Blocks that are redrawn clean now and then, leaving patches of the real picture.', default: 0.03, min: 0, max: 0.2, rand: [0.01, 0.06] },
    keyEvery: { type: 'float', label: 'Clean frame every', group: 'motion', unit: 's', hint: 'A key frame restores the picture this often.', default: 2.5, min: 0.5, max: 10, rand: [2, 3.5] },
    fps: { type: 'float', label: 'Frame rate', group: 'motion', unit: 'fps', default: 15, min: 0, max: 30, step: 1, rand: [12, 20] },
  },
  frag: /* glsl */ `
${GLITCH}

// Motion of one block in one stretch between key frames, in blocks per frame.
vec2 motion(vec2 b, float gop) {
  float s = seedInt() * 0.37 + gop * 5.3;
  // Most blocks follow a few large movements, as objects and a panning camera would.
  float ang = TAU * 1.6 * vnoise(b * 0.11 + vec2(s, 2.0 * s));
  float mag = 0.25 + 0.75 * vnoise(b * 0.17 + vec2(7.0 + s, 3.0));
  vec2 v = vec2(cos(ang), sin(ang)) * mag;
  // Some go their own way.
  vec2 r = cellRnd2(b, gop, 80.0);
  if (r.x < u_chaos * 0.35) v = (cellRnd2(b, gop, 81.0) - 0.5) * 2.4;
  // Codecs store motion in quarter pixels of their blocks.
  return floor(v * u_flow * 0.9 * 16.0 + 0.5) / 16.0;
}

vec4 mainImage(vec2 uv, vec2 fragCoord) {
  float bpx = max(u_block * u_unit, 2.0);
  // Key frames divide the loop evenly; frames tick at the frame rate in between.
  float gops = max(1.0, floor(u_duration / max(u_keyEvery, 0.1) + 0.5));
  float ph = fract(u_phase) * gops;
  float gop = floor(ph);
  float framesPer = max(1.0, floor(u_duration / gops * u_fps + 0.5));
  float n = u_fps > 0.0 ? floor(fract(ph) * framesPer + 1e-4) : 0.0;

  // Follow this pixel back through every repeated frame to where its colour started.
  // Past 48 frames each step stands for several.
  float iters = min(n, 48.0);
  float per = n / max(iters, 1.0);
  vec2 p = fragCoord / bpx;
  float age = 0.0;
  for (int i = 0; i < 48; i++) {
    if (float(i) >= iters) break;
    vec2 b = floor(p);
    // A refreshed block was drawn fresh at that frame: the trail ends there.
    if (cellRnd(b, gop * 97.0 + n - float(i), 82.0) < u_refresh) break;
    p -= motion(b, gop) * per;
    age += 1.0;
  }
  vec2 at = p * bpx / u_resolution;
  vec4 c = underMirror(at);
  // Moshed colour grows a little richer and blockier the longer it has been dragged.
  float worn = clamp(age / 24.0, 0.0, 1.0);
  c.rgb = mix(c.rgb, vibrance(c.rgb, 1.35), worn);
  return c;
}
`,
});

export const generators = [digital, pixelate, corrupt, fragment, datamosh];
