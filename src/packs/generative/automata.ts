import { defineSim } from '@/engine/sim';

/**
 * Cellular automata on a crisp pixel grid, started from seeded random soup.
 * Cyclic: each cell advances to the next of N states when enough neighbours are already there,
 * and spirals grow out of the noise. Life: Conway's rules, with fading trails of where cells died.
 * Brian's Brain: cells fire, rest and recover, sending gliders streaming across the grid.
 */
export const generators = [
  defineSim({
    id: 'generative.automata',
    name: 'Cellular automaton',
    grid: (p) => Number(p.cells),
    // Generations only advance every few steps (see "Generations per second"), so warm up long enough
    // for the spirals to organise themselves.
    warmup: 1200,
    palette: { mode: 'ramp', min: 2, max: 10, default: ['#0b132b', '#1c2541', '#3a506b', '#5bc0be', '#c9f2c7', '#ffd166', '#ef476f'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#07080d' },
      rule: {
        type: 'select',
        label: 'Rule',
        group: 'shape',
        hint: 'The first three are cyclic rules: every cell steps through a ring of colours when enough neighbours are one step ahead.',
        default: 'spirals',
        options: [
          { value: 'spirals', label: 'Diamond spirals (14 colours)' },
          { value: 'swirls', label: 'Swirls (3 colours)' },
          { value: 'turbulent', label: 'Turbulence (12 colours)' },
          { value: 'life', label: 'Game of Life' },
          { value: 'brain', label: "Brian's Brain" },
        ],
        rand: ['spirals', 'spirals', 'swirls', 'turbulent', 'life', 'brain'],
        animatable: false,
      },
      density: { type: 'float', label: 'Starting density', group: 'shape', default: 0.35, min: 0.05, max: 0.7, rand: [0.2, 0.45], when: (p) => p.rule === 'life' || p.rule === 'brain' },
      sparks: { type: 'float', label: 'Sparks', group: 'shape', hint: 'Cells that switch on by chance now and then, so the pattern never dies out.', default: 1, min: 0, max: 5, rand: [0.5, 2], when: (p) => p.rule === 'life' || p.rule === 'brain' },
      trail: { type: 'float', label: 'Trails', group: 'texture', hint: 'How long dead cells keep a fading mark.', default: 0.6, min: 0, max: 1, rand: [0.3, 0.85], when: (p) => p.rule === 'life' || p.rule === 'brain' },
      gap: { type: 'float', label: 'Cell gap', group: 'texture', hint: 'Space between cells, visible when cells are large.', default: 0.14, min: 0, max: 0.4, rand: [0, 0.2] },
      rate: {
        type: 'select',
        label: 'Generations per second',
        group: 'motion',
        default: '20',
        options: [
          { value: '6', label: '6' },
          { value: '12', label: '12' },
          { value: '20', label: '20' },
          { value: '30', label: '30' },
          { value: '60', label: '60' },
        ],
        rand: ['12', '20', '30'],
      },
      cells: {
        type: 'select',
        label: 'Cells',
        group: 'render',
        hint: 'Cells along the short side. Changing it restarts the run.',
        default: '160',
        animatable: false,
        options: [
          { value: '64', label: 'Large (64)' },
          { value: '100', label: '100' },
          { value: '160', label: '160' },
          { value: '240', label: '240' },
          { value: '360', label: 'Fine (360)' },
        ],
        rand: ['100', '160', '240'],
      },
    },
    buffers: { state: { filter: 'nearest', wrap: 'repeat' } },
    common: /* glsl */ `
int every() { return u_rate == 0 ? 10 : u_rate == 1 ? 5 : u_rate == 2 ? 3 : u_rate == 3 ? 2 : 1; }
// Cyclic rules: number of colours, neighbours needed, and whether only the four edge neighbours count.
bool cyclic() { return u_rule < 3; }
float states() { return u_rule == 0 ? 14.0 : u_rule == 1 ? 3.0 : 12.0; }
int needed() { return u_rule == 1 ? 3 : 1; }
bool diamond() { return u_rule == 0; }
vec4 cellAt(vec2 uv, vec2 d) { return S(u_state, fract(uv + d * u_texel)); }
`,
    init: {
      state: /* glsl */ `
vec4 init(vec2 uv) {
  vec2 c = floor(uv * u_simSize);
  float s = floor(u_seed);
  float h = hash21(c + vec2(s * 17.0, s * 3.0));
  if (cyclic()) {
    float n = states();
    return vec4(floor(h * n) / n, 0.0, 0.0, 1.0);
  }
  // Soup inside a few seeded blobs, so the first frames have structure.
  float blob = 0.0;
  for (int i = 0; i < 5; i++) {
    float f = float(i);
    vec2 at = vec2(hash11(f * 3.0 + s), hash11(f * 5.0 + s + 1.0));
    vec2 d = (uv - at) * vec2(u_simSize.x / u_simSize.y, 1.0);
    blob = max(blob, 1.0 - smoothstep(0.12, 0.3, length(d)));
  }
  float alive = step(h, u_density * mix(0.35, 1.6, blob));
  return vec4(alive, alive, 0.0, 1.0);
}`,
    },
    passes: [
      {
        to: 'state',
        frag: /* glsl */ `
vec4 simulate(vec2 uv) {
  vec4 me = cellAt(uv, vec2(0.0));
  if (u_stepIndex % every() != 0) return me;
  if (cyclic()) {
    float n = states();
    float s = floor(me.r * n + 0.5);
    float next = mod(s + 1.0, n);
    int count = 0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      if (i == 0 && j == 0) continue;
      if (diamond() && i != 0 && j != 0) continue;
      float o = floor(cellAt(uv, vec2(float(i), float(j))).r * n + 0.5);
      if (o == next) count++;
    }
    bool step_ = count >= needed();
    float v = step_ ? next : s;
    // g remembers how recently the cell advanced, for a soft glow at the spiral fronts.
    float fresh = step_ ? 1.0 : me.g * 0.7;
    return vec4(v / n, fresh, 0.0, 1.0);
  }
  int on = 0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) continue;
    if (cellAt(uv, vec2(float(i), float(j))).r > 0.75) on++;
  }
  float decay = mix(0.5, 0.97, u_trail);
  // A few seeded sparks keep Life and Brian's Brain from burning out into still ash.
  vec2 cell = floor(uv * u_simSize);
  bool spark = hash21(cell * 1.7 + vec2(float(u_stepIndex % 4096) * 13.1, floor(u_seed))) < 0.0004 * u_sparks;
  if (u_rule == 3) {
    bool alive = me.r > 0.5;
    bool live = alive ? (on == 2 || on == 3) : (on == 3 || spark);
    float age = live ? (alive ? min(me.b + 0.02, 1.0) : 0.0) : 0.0;
    return vec4(live ? 1.0 : 0.0, live ? 1.0 : me.g * decay, age, 1.0);
  }
  // Brian's Brain: r = 1 firing, 0.5 resting, 0 ready.
  float st = me.r;
  float nx = st > 0.75 ? 0.5 : st > 0.25 ? 0.0 : (on == 2 || spark ? 1.0 : 0.0);
  return vec4(nx, nx > 0.75 ? 1.0 : me.g * decay, 0.0, 1.0);
}`,
      },
    ],
    display: /* glsl */ `
vec4 mainImage(vec2 uv, vec2 fragCoord) {
  vec2 g = uv * u_simSize;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  vec4 c = S(u_state, (cell + 0.5) / u_simSize);
  vec3 bg = u_background;
  vec3 col;
  float lit;
  if (cyclic()) {
    float n = states();
    float k = floor(c.r * n + 0.5);
    col = ramp(k / max(n - 1.0, 1.0));
    col = mix(col, vec3(1.0), 0.18 * c.g);
    lit = 1.0;
  } else if (u_rule == 3) {
    vec3 alive = mix(ramp(1.0), ramp(0.8), c.b);
    vec3 trail = mix(bg, ramp(0.15 + 0.5 * c.g), smoothstep(0.02, 0.6, c.g));
    col = c.r > 0.5 ? alive : trail;
    lit = 1.0;
  } else {
    col = c.r > 0.75 ? ramp(1.0) : c.r > 0.25 ? ramp(0.6) : mix(bg, ramp(0.2), smoothstep(0.02, 0.7, c.g));
    lit = 1.0;
  }
  // Rounded cells with a gap, faded out when the cells are too small to show it.
  float cellPx = u_resolution.y / u_simSize.y;
  float gap = u_gap * smoothstep(3.0, 7.0, cellPx);
  vec2 q = abs(f - 0.5);
  float half_ = 0.5 - gap * 0.5;
  float rr = 0.3 * half_;
  float d = length(max(q - (half_ - rr), 0.0)) - rr;
  float aa = 1.0 / max(cellPx, 1.0);
  float inside = gap > 0.0 ? 1.0 - smoothstep(-aa, aa, d) : 1.0;
  col = mix(bg, col * lit, inside);
  return vec4(col, 1.0);
}`,
  }),
];
