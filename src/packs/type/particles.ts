import { FlowGrid, defineParticles, type ParticleCtx } from '@/engine/particles';
import { createRng, hashString } from '@/engine/rng';
import { textPoints } from '@/engine/text';
import { cleanText, fract } from './shared';

/**
 * A swarm of glowing particles that holds the shape of the word, bursts apart, drifts on swirling
 * currents, and streams back to re-form the letters, once or more per loop. Each particle has its
 * own home inside the letters and its own small delay, so the word rebuilds in a ripple.
 */

const FORMED = 0.3;
const SCATTER_END = 0.62;
const BACK = 0.88;

interface State {
  key: string;
  homes: Float32Array;
  cx: number;
  cy: number;
  grid: FlowGrid;
  prev: number;
  filled: boolean;
}

function homes(ctx: ParticleCtx): State {
  const st = ctx.state as unknown as Partial<State>;
  const text = cleanText(ctx.params.text, 'SPARK');
  const weight = Number(ctx.params.weight);
  const key = `${text}|${weight}|${ctx.aspect.toFixed(4)}|${ctx.p.count}`;
  if (st.key !== key || !st.homes) {
    const pts = textPoints({ text, size: 0.4, weight, fitWidth: 0.84 }, ctx.aspect, ctx.p.count, createRng(hashString(key)));
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < ctx.p.count; i++) {
      cx += pts[i * 2];
      cy += pts[i * 2 + 1];
    }
    st.key = key;
    st.homes = pts;
    st.cx = cx / ctx.p.count;
    st.cy = cy / ctx.p.count;
    st.grid ??= new FlowGrid(ctx.aspect, 30);
    st.prev ??= 0;
    st.filled ??= false;
    // Particles that already exist take their new homes from here on.
    for (let i = 0; i < ctx.p.count; i++) {
      ctx.p.a[i] = pts[i * 2];
      ctx.p.b[i] = pts[i * 2 + 1];
    }
  }
  return st as State;
}

export const generators = [
  defineParticles({
    id: 'type.particles',
    name: 'Particle lettering',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#3df2ff', '#7b61ff', '#ff4fd8', '#ffd27a'], moods: ['vivid', 'cool', 'warm', 'soft'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'SPARK', maxLength: 16, rand: ['SPARK', 'DUST', 'SWARM', 'STARS', 'GATHER', 'PIXEL', 'GLOW', 'FLOCK'] },
      count: { type: 'int', label: 'Particles', group: 'render', default: 7000, min: 1000, max: 16000, rand: [5000, 9000], animatable: false },
      size: { type: 'float', label: 'Particle size', group: 'shape', default: 1, min: 0.3, max: 3, rand: [0.7, 1.5] },
      burst: { type: 'float', label: 'Burst', group: 'motion', hint: 'How hard the word blows apart.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85] },
      swirl: { type: 'float', label: 'Swirl', group: 'motion', hint: 'Currents that carry the loose particles.', default: 0.55, min: 0, max: 1, rand: [0.3, 0.8] },
      rounds: { type: 'int', label: 'Rounds per loop', group: 'motion', hint: '0 keeps the word formed.', default: 1, min: 0, max: 3, rand: [1, 2] },
      trail: { type: 'float', label: 'Trail', group: 'texture', default: 0.55, min: 0, max: 1, rand: [0.35, 0.75] },
      weight: { type: 'int', label: 'Letter weight', group: 'shape', default: 800, min: 400, max: 900, rand: [700, 900], animatable: false },
      background: { type: 'color', label: 'Background', group: 'color', default: '#05050b' },
    },
    count: (p) => Number(p.count),
    warmup: 20,
    look: (p) => {
      const t = Number(p.trail);
      return { trail: t <= 0 ? 0 : 0.7 + 0.25 * t, blend: 'add', sprite: 'glow', streak: 0.025, background: String(p.background) };
    },
    init(ctx, i) {
      const st = homes(ctx);
      const { p, rng, aspect } = ctx;
      p.a[i] = st.homes[i * 2];
      p.b[i] = st.homes[i * 2 + 1];
      p.x[i] = p.a[i] + rng.range(-0.004, 0.004);
      p.y[i] = p.b[i] + rng.range(-0.004, 0.004);
      p.vx[i] = 0;
      p.vy[i] = 0;
      p.size[i] = 0.0034 * Number(ctx.params.size) * rng.range(0.6, 1.4);
      p.tone[i] = Math.min(1, Math.max(0, p.a[i] / aspect + rng.range(-0.06, 0.06)));
      p.c[i] = rng.next();
      p.d[i] = rng.next();
      p.alpha[i] = 0.6;
      p.life[i] = Infinity;
    },
    update(ctx) {
      const st = homes(ctx);
      const { p, dt, noise } = ctx;
      const rounds = Math.max(0, Math.round(Number(ctx.params.rounds)));
      const local = rounds > 0 ? fract(ctx.phase * rounds) : 0.1;
      const prev = st.prev;
      st.prev = local;
      const burst = Number(ctx.params.burst);
      const swirl = Number(ctx.params.swirl);

      // The burst: one kick outward from the middle of the word as the loop passes the mark.
      if (rounds > 0 && prev < FORMED && local >= FORMED) {
        const rng = ctx.rng;
        for (let i = 0; i < p.count; i++) {
          const dx = p.x[i] - st.cx;
          const dy = p.y[i] - st.cy;
          const len = Math.hypot(dx, dy) + 0.02;
          const k = burst * rng.range(0.35, 1.2) * 0.8;
          const a = rng.range(0, Math.PI * 2);
          p.vx[i] += (dx / len) * k + Math.cos(a) * k * 0.4;
          p.vy[i] += (dy / len) * k * 0.8 + Math.sin(a) * k * 0.4 - 0.15 * k;
        }
      }

      const loose = local >= FORMED && local < BACK;
      if (loose && (ctx.step % 2 === 0 || !st.filled)) {
        const z = ctx.time * 0.25;
        st.grid.fill((x, y, out) => noise.curl(x * 2.2, y * 2.2, z, out));
        st.filled = true;
      }
      const v: [number, number] = [0, 0];
      const t = ctx.time;
      for (let i = 0; i < p.count; i++) {
        // How strongly this particle is pulled home: full while formed, none while scattered,
        // rising with a personal delay on the way back.
        let pull: number;
        if (local < FORMED || local >= BACK) pull = 1;
        else if (local < SCATTER_END) pull = 0;
        else {
          const s = (local - SCATTER_END - p.d[i] * 0.12) / (BACK - SCATTER_END - 0.14);
          pull = Math.min(1, Math.max(0, s));
          pull = pull * pull;
        }
        // A small orbit around home keeps the formed word alive.
        const jx = 0.0025 * Math.sin(t * 2.1 + p.c[i] * 40);
        const jy = 0.0025 * Math.cos(t * 1.7 + p.c[i] * 31);
        const tx = p.a[i] + jx - p.x[i];
        const ty = p.b[i] + jy - p.y[i];
        const w = 14 * pull + 0.001;
        let ax = w * w * tx - 2 * 0.85 * w * p.vx[i];
        let ay = w * w * ty - 2 * 0.85 * w * p.vy[i];
        if (pull < 1) {
          st.grid.sample(p.x[i], p.y[i], v);
          const free = 1 - pull;
          // Currents carry the loose particles; a faint pull toward the middle keeps the cloud on the canvas.
          ax += (v[0] * 0.3 * swirl - p.vx[i] * 1.8 + (st.cx - p.x[i]) * 0.35) * free;
          ay += (v[1] * 0.3 * swirl - p.vy[i] * 1.8 + (st.cy - p.y[i]) * 0.5) * free;
        }
        p.vx[i] += ax * dt;
        p.vy[i] += ay * dt;
        p.x[i] += p.vx[i] * dt;
        p.y[i] += p.vy[i] * dt;
        const tw = 0.55 + 0.45 * Math.sin(t * 3 + p.c[i] * 50);
        p.alpha[i] = (0.45 + 0.45 * tw) * (0.7 + 0.3 * pull);
      }
    },
  }),
];
