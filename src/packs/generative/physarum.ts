import { defineParticles, type ParticleCtx } from '@/engine/particles';

/**
 * A slime-mould (Physarum) painting: thousands of agents each lay down a scent, sniff ahead,
 * left and right, and turn toward the strongest trail. The scent spreads and fades on a coarse
 * grid, and the agents gather into a branching network of veins. Their paths are painted and
 * never fade, so the picture is the history of the network. Up to three species avoid each other.
 */

interface Field {
  gw: number;
  gh: number;
  maps: Float32Array[];
  tmp: Float32Array;
}

function field(ctx: ParticleCtx, species: number): Field {
  let f = ctx.state.field as Field | undefined;
  if (!f) {
    const gh = 144;
    const gw = Math.max(8, Math.round(gh * ctx.aspect));
    f = { gw, gh, maps: Array.from({ length: species }, () => new Float32Array(gw * gh)), tmp: new Float32Array(gw * gh) };
    ctx.state.field = f;
  }
  return f;
}

/** 3×3 box blur with wrap-around, then fade. */
function diffuse(f: Field, map: Float32Array, keep: number) {
  const { gw, gh, tmp } = f;
  const k = keep / 9;
  for (let y = 0; y < gh; y++) {
    const row = y * gw;
    for (let x = 0; x < gw; x++) {
      const l = x === 0 ? gw - 1 : x - 1;
      const r = x === gw - 1 ? 0 : x + 1;
      tmp[row + x] = map[row + l] + map[row + x] + map[row + r];
    }
  }
  for (let y = 0; y < gh; y++) {
    const up = (y === 0 ? gh - 1 : y - 1) * gw;
    const dn = (y === gh - 1 ? 0 : y + 1) * gw;
    const row = y * gw;
    for (let x = 0; x < gw; x++) map[row + x] = (tmp[up + x] + tmp[row + x] + tmp[dn + x]) * k;
  }
}

export const generators = [
  defineParticles({
    id: 'generative.physarum',
    name: 'Slime mould',
    palette: { mode: 'discrete', min: 1, max: 6, default: ['#ffd166', '#ef476f', '#06d6a0', '#118ab2'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0b0a12' },
      species: { type: 'int', label: 'Species', group: 'shape', hint: 'Groups that follow only their own trails and avoid the others.', default: 2, min: 1, max: 3, rand: [1, 3], animatable: false },
      start: {
        type: 'select',
        label: 'Start',
        group: 'shape',
        default: 'ring',
        options: [
          { value: 'ring', label: 'Ring' },
          { value: 'scatter', label: 'Scattered' },
          { value: 'rings', label: 'Two rings' },
        ],
        rand: ['ring', 'scatter', 'rings'],
        animatable: false,
      },
      sensor: { type: 'float', label: 'Reach', group: 'shape', hint: 'How far ahead the agents sniff. Larger values give coarser networks.', default: 1, min: 0.4, max: 2.5, rand: [0.7, 1.5] },
      angle: { type: 'float', label: 'Sniff angle', group: 'shape', unit: '°', default: 25, min: 10, max: 80, rand: [20, 45] },
      turn: { type: 'float', label: 'Turning', group: 'motion', unit: '°', default: 45, min: 10, max: 90, rand: [30, 60] },
      fade: { type: 'float', label: 'Scent fade', group: 'texture', hint: 'How quickly the scent disappears.', default: 0.25, min: 0, max: 1, rand: [0.15, 0.5] },
      brightness: { type: 'float', label: 'Paint', group: 'light', hint: 'How strongly each pass of an agent paints.', default: 0.08, min: 0.02, max: 0.5, rand: [0.05, 0.14] },
      size: { type: 'float', label: 'Brush size', group: 'shape', default: 1, min: 0.4, max: 3, rand: [0.7, 1.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0.3, max: 2.5, rand: [0.7, 1.4] },
      agents: { type: 'int', label: 'Agents', group: 'render', default: 11000, min: 1000, max: 20000, rand: [8000, 13000], animatable: false },
    },
    count: (p) => Number(p.agents),
    warmup: 200,
    look: (p) => ({ trail: 1, blend: 'normal', sprite: 'soft', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params, aspect } = ctx;
      const species = Math.max(1, Math.min(3, Number(params.species)));
      const sp = i % species;
      const start = String(params.start);
      const cx = aspect / 2;
      const cy = 0.5;
      const a = rng.range(0, Math.PI * 2);
      if (start === 'ring') {
        const r = 0.36 + rng.range(-0.02, 0.02);
        p.x[i] = cx + Math.cos(a) * r;
        p.y[i] = cy + Math.sin(a) * r;
        p.a[i] = a + Math.PI + rng.range(-0.4, 0.4);
      } else if (start === 'rings') {
        // Two rings side by side, facing outward, that grow into each other.
        const side = i % 2 ? 1 : -1;
        const r = 0.2 + rng.range(-0.015, 0.015);
        p.x[i] = cx + side * aspect * 0.2 + Math.cos(a) * r;
        p.y[i] = cy + Math.sin(a) * r;
        p.a[i] = a + rng.range(-0.3, 0.3);
      } else {
        p.x[i] = rng.range(0, aspect);
        p.y[i] = rng.range(0, 1);
        p.a[i] = rng.range(0, Math.PI * 2);
      }
      p.b[i] = sp;
      p.c[i] = species === 1 ? rng.range(0.2, 0.8) : (sp + 0.5) / species;
      p.tone[i] = p.c[i];
      p.size[i] = 0.0014 * Number(params.size);
      p.alpha[i] = 0;
      p.life[i] = Infinity;
    },
    update(ctx) {
      const { p, params, aspect, rng } = ctx;
      const species = Math.max(1, Math.min(3, Number(params.species)));
      const f = field(ctx, species);
      const { gw, gh, maps } = f;
      const cell = 1 / gh;
      const sd = 9 * cell * Number(params.sensor);
      const sa = (Number(params.angle) * Math.PI) / 180;
      const ra = (Number(params.turn) * Math.PI) / 180;
      const cs = Math.cos(sa);
      const ss = Math.sin(sa);
      const step = cell * 1.1 * Number(params.speed);
      const bright = Number(params.brightness) * Math.min(1, Math.max(0, (ctx.step - 110) / 70));
      const sx = gw / aspect;
      const read = (map: Float32Array, others: Float32Array[], x: number, y: number) => {
        let gx = Math.floor(x * sx) % gw;
        let gy = Math.floor(y * gh) % gh;
        if (gx < 0) gx += gw;
        if (gy < 0) gy += gh;
        const k = gy * gw + gx;
        let v = map[k];
        for (const o of others) v -= o[k] * 0.8;
        return v;
      };
      const others = maps.map((_, s) => maps.filter((__, t) => t !== s));
      for (let i = 0; i < p.count; i++) {
        const sp = p.b[i] | 0;
        const own = maps[sp];
        const oth = others[sp];
        let h = p.a[i];
        const x = p.x[i];
        const y = p.y[i];
        // Sensor directions by rotating the heading, which saves two sine/cosine pairs.
        const ch = Math.cos(h) * sd;
        const sh = Math.sin(h) * sd;
        const F = read(own, oth, x + ch, y + sh);
        const L = read(own, oth, x + ch * cs + sh * ss, y + sh * cs - ch * ss);
        const R = read(own, oth, x + ch * cs - sh * ss, y + sh * cs + ch * ss);
        if (F > L && F > R) {
          // keep going
        } else if (F < L && F < R) h += rng.chance(0.5) ? ra : -ra;
        else if (L > R) h -= ra;
        else if (R > L) h += ra;
        let nx = x + Math.cos(h) * step;
        let ny = y + Math.sin(h) * step;
        if (nx < 0) nx += aspect;
        else if (nx >= aspect) nx -= aspect;
        if (ny < 0) ny += 1;
        else if (ny >= 1) ny -= 1;
        p.vx[i] = nx - x;
        p.vy[i] = ny - y;
        p.x[i] = nx;
        p.y[i] = ny;
        p.a[i] = h;
        const gx = Math.min(gw - 1, Math.floor(nx * sx));
        const gy = Math.min(gh - 1, Math.floor(ny * gh));
        own[gy * gw + gx] += 1;
        p.alpha[i] = bright;
        // Colour shifts a little with the heading, so crossing strands separate.
        p.tone[i] = p.c[i] + (0.22 / species) * Math.sin(h);
      }
      const keep = 1 - (0.04 + 0.2 * Number(params.fade));
      for (const m of maps) diffuse(f, m, keep);
    },
  }),
];
