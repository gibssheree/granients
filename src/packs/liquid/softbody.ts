import { defineParticles, type ParticleCtx } from '@/engine/particles';

/**
 * Jelly bodies made of point masses. Each body is a ring of nodes joined by springs, kept plump
 * by internal pressure (the smaller its area, the harder it pushes out) and gently pulled back
 * toward its round rest shape. Gravity drops them on the floor, where they squash, wobble and
 * bounce; they also push each other apart. Once a body has settled it hops again.
 */

/** Nodes around each body. */
const NODES = 26;
/** Height of the floor in the world (0 is the top, 1 the bottom). */
const FLOOR = 0.9;
/** Physics steps inside each 1/60 s step: springs this stiff need the smaller time step. */
const SUBSTEPS = 6;

interface Body {
  /** Index of its first node. */
  start: number;
  /** Rest radius before the Size setting is applied. */
  unit: number;
  tone: number;
  /** Seconds it has been lying still, and how long it waits before hopping. */
  calm: number;
  wait: number;
  /** Centre and rest radius, refreshed on every physics step. */
  cx: number;
  cy: number;
  radius: number;
}

const bodiesOf = (ctx: ParticleCtx) => ctx.state.bodies as Body[] | undefined;

/** Is the point inside the ring of nodes that starts at `o`? */
function inside(x: Float32Array, y: Float32Array, o: number, px: number, py: number): boolean {
  let hit = false;
  for (let k = 0, j = NODES - 1; k < NODES; j = k++) {
    const yk = y[o + k];
    const yj = y[o + j];
    if (yk > py !== yj > py && px < ((x[o + j] - x[o + k]) * (py - yk)) / (yj - yk) + x[o + k]) hit = !hit;
  }
  return hit;
}

export const generators = [
  defineParticles({
    id: 'liquid.softbody',
    name: 'Soft bodies',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#ff4d6d', '#ff9f1c', '#3ddc97', '#3aa0ff', '#9b6bff'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      background: { type: 'color', label: 'Background', group: 'color', default: '#0c0f1e' },
      bodies: { type: 'int', label: 'Bodies', group: 'shape', default: 4, min: 1, max: 6, rand: [3, 5], animatable: false },
      size: { type: 'float', label: 'Size', group: 'shape', default: 1, min: 0.5, max: 1.6, rand: [0.85, 1.2] },
      firmness: { type: 'float', label: 'Firmness', group: 'shape', hint: 'Low is wobbly jelly, high is a firm rubber ball.', default: 0.45, min: 0, max: 1, rand: [0.25, 0.7] },
      filled: { type: 'bool', label: 'Filled bodies', group: 'render', hint: 'Off shows only the springs and nodes.', default: true },
      springs: { type: 'float', label: 'Show springs', group: 'texture', hint: 'The springs inside each body.', default: 0.5, min: 0, max: 1, rand: [0.3, 0.8] },
      gravity: { type: 'float', label: 'Gravity', group: 'motion', default: 1, min: 0.2, max: 2.5, rand: [0.7, 1.4] },
      bounce: { type: 'float', label: 'Bounce', group: 'motion', hint: 'How much speed is kept when a body hits the floor or a wall.', default: 0.5, min: 0, max: 0.95, rand: [0.35, 0.7] },
      hop: { type: 'float', label: 'Hopping', group: 'motion', hint: 'How hard a settled body jumps again. 0 lets them come to rest.', default: 1, min: 0, max: 2, rand: [0.7, 1.3] },
    },
    count: (p) => Math.round(Number(p.bodies)) * NODES,
    warmup: 24,
    look: (p) => ({ trail: 0, blend: 'normal', sprite: 'hard', background: String(p.background) }),
    init(ctx, i) {
      const { p, rng, params, aspect, state } = ctx;
      const total = Math.round(Number(params.bodies));
      // The first node sets up every body, so the random draws happen in a fixed order.
      if (i === 0) {
        const list: Body[] = [];
        for (let b = 0; b < total; b++) {
          list.push({
            start: b * NODES,
            unit: 0.155 * rng.range(0.7, 1.12) * Math.min(1, 1.3 * Math.sqrt(aspect / Math.max(total, 1))),
            tone: total > 1 ? 0.08 + (0.84 * b) / (total - 1) : 0.45,
            calm: 0,
            wait: rng.range(0.1, 0.7),
            cx: 0,
            cy: 0,
            radius: 0,
          });
        }
        // Drop positions: spread across the width, at staggered heights, each with a shove sideways.
        state.bodies = list;
        state.drops = list.map((_, b) => ({
          x: aspect * ((b + 0.5) / total) + rng.range(-0.04, 0.04),
          y: rng.range(0.22, 0.5),
          vx: rng.range(-0.6, 0.6),
          vy: rng.range(-0.3, 0.5),
          spin: rng.range(-3, 3),
        }));
      }
      const b = Math.floor(i / NODES);
      const body = (state.bodies as Body[])[b];
      const drop = (state.drops as { x: number; y: number; vx: number; vy: number; spin: number }[])[b];
      const a = ((i % NODES) / NODES) * Math.PI * 2;
      const r = body.unit * Number(params.size);
      p.x[i] = drop.x + Math.cos(a) * r;
      p.y[i] = drop.y + Math.sin(a) * r;
      p.vx[i] = drop.vx - Math.sin(a) * r * drop.spin;
      p.vy[i] = drop.vy + Math.cos(a) * r * drop.spin;
      p.life[i] = Infinity;
      p.size[i] = 0.0058;
      p.tone[i] = Math.min(1, body.tone + 0.1);
      p.alpha[i] = 1;
    },
    update(ctx) {
      const { p, params, aspect, dt, rng } = ctx;
      const bodies = bodiesOf(ctx);
      if (!bodies) return;
      const { x, y, vx, vy } = p;
      // The two spare channels hold this step's acceleration.
      const ax = p.c;
      const ay = p.d;
      const N = NODES;
      const h = dt / SUBSTEPS;
      const firm = Number(params.firmness);
      const gravity = 2.6 * Number(params.gravity);
      // The pull back to the rest shape does most of the holding up; the edge springs keep the
      // nodes evenly spaced and the pressure stops the body being crushed flat.
      const kEdge = 2500 + 5000 * firm;
      const kPressure = 5000 + 14000 * firm;
      const kShape = 140 + 900 * firm;
      // Resistance to bending: without it the skin would fold into sharp corners.
      const kBend = 2200 + 5000 * firm;
      const edgeDamping = 9;
      const bounce = Number(params.bounce);
      const sizeK = Number(params.size);
      const keep = Math.exp(-0.7 * h);
      const edge = 0.006;

      for (let sub = 0; sub < SUBSTEPS; sub++) {
        for (const body of bodies) {
          const o = body.start;
          const R = body.unit * sizeK;
          const restEdge = 2 * R * Math.sin(Math.PI / N);
          const restArea = 0.5 * N * R * R * Math.sin((Math.PI * 2) / N);
          const sag = R * (1 - Math.cos((Math.PI * 2) / N));

          let cx = 0;
          let cy = 0;
          let area = 0;
          for (let k = 0; k < N; k++) {
            const j = o + ((k + 1) % N);
            cx += x[o + k];
            cy += y[o + k];
            area += x[o + k] * y[j] - x[j] * y[o + k];
            ax[o + k] = 0;
            ay[o + k] = gravity;
          }
          cx /= N;
          cy /= N;
          area *= 0.5;
          body.cx = cx;
          body.cy = cy;
          body.radius = R;
          // Pressure: the more the body is squeezed below its rest area, the harder it pushes out.
          const pressure = kPressure * (restArea / Math.max(area, restArea * 0.25) - 1);

          // The rest shape, turned to match how the body is lying right now.
          let sin = 0;
          let cos = 0;
          for (let k = 0; k < N; k++) {
            const a = (k / N) * Math.PI * 2;
            const dx = x[o + k] - cx;
            const dy = y[o + k] - cy;
            cos += Math.cos(a) * dx + Math.sin(a) * dy;
            sin += Math.cos(a) * dy - Math.sin(a) * dx;
          }
          const turn = Math.atan2(sin, cos);

          for (let k = 0; k < N; k++) {
            const i = o + k;
            const j = o + ((k + 1) % N);
            const ex = x[j] - x[i];
            const ey = y[j] - y[i];
            const len = Math.hypot(ex, ey) || 1e-6;
            // Spring along the edge, with a damper so it does not ring for ever.
            const f = (kEdge * (len - restEdge) + (edgeDamping * ((vx[j] - vx[i]) * ex + (vy[j] - vy[i]) * ey)) / len) / len;
            // Pressure acts on the edge, at right angles to it, shared by its two ends.
            const px = 0.5 * pressure * ey;
            const py = -0.5 * pressure * ex;
            ax[i] += f * ex + px;
            ay[i] += f * ey + py;
            ax[j] += -f * ex + px;
            ay[j] += -f * ey + py;
            const a = (k / N) * Math.PI * 2 + turn;
            ax[i] += kShape * (cx + Math.cos(a) * R - x[i]);
            ay[i] += kShape * (cy + Math.sin(a) * R - y[i]);
            // Bending: each node is pulled toward where its two neighbours say it should be,
            // which on the round rest shape is 'sag' outward from the point midway between them.
            const prev = o + ((k + N - 1) % N);
            const bx = 0.5 * (x[prev] + x[j]) + Math.cos(a) * sag - x[i];
            const by = 0.5 * (y[prev] + y[j]) + Math.sin(a) * sag - y[i];
            ax[i] += kBend * bx;
            ay[i] += kBend * by;
            ax[prev] -= 0.5 * kBend * bx;
            ay[prev] -= 0.5 * kBend * by;
            ax[j] -= 0.5 * kBend * bx;
            ay[j] -= 0.5 * kBend * by;
          }

          for (let k = 0; k < N; k++) {
            const i = o + k;
            vx[i] = (vx[i] + ax[i] * h) * keep;
            vy[i] = (vy[i] + ay[i] * h) * keep;
            x[i] += vx[i] * h;
            y[i] += vy[i] * h;
            // Floor (with friction), walls and ceiling.
            if (y[i] > FLOOR) {
              y[i] = FLOOR;
              if (vy[i] > 0) vy[i] = -vy[i] * bounce;
              vx[i] *= 0.9;
            } else if (y[i] < edge) {
              y[i] = edge;
              if (vy[i] < 0) vy[i] = -vy[i] * bounce;
            }
            if (x[i] < edge) {
              x[i] = edge;
              if (vx[i] < 0) vx[i] = -vx[i] * bounce;
            } else if (x[i] > aspect - edge) {
              x[i] = aspect - edge;
              if (vx[i] > 0) vx[i] = -vx[i] * bounce;
            }
          }
        }

        // Bodies cannot pass through each other. First, as whole shapes: two bodies whose centres
        // are closer than their sizes allow are pushed apart, harder the more they overlap.
        for (let ia = 0; ia < bodies.length; ia++) {
          for (let ib = ia + 1; ib < bodies.length; ib++) {
            const a = bodies[ia];
            const b = bodies[ib];
            const dx = b.cx - a.cx;
            const dy = b.cy - a.cy;
            const dist = Math.hypot(dx, dy) || 1e-6;
            const overlap = (a.radius + b.radius) * 0.9 - dist;
            if (overlap <= 0) continue;
            const push = (260 * overlap * h) / dist;
            for (let k = 0; k < N; k++) {
              vx[a.start + k] -= dx * push;
              vy[a.start + k] -= dy * push;
              vx[b.start + k] += dx * push;
              vy[b.start + k] += dy * push;
            }
          }
        }
        // Then node by node: a node that has entered another body is moved back to that body's
        // nearest edge, and the edge gives way by the same amount.
        for (const a of bodies) {
          for (const b of bodies) {
            if (a === b) continue;
            let bx = 0;
            let by = 0;
            let reach = 0;
            for (let k = 0; k < N; k++) {
              bx += x[b.start + k];
              by += y[b.start + k];
            }
            bx /= N;
            by /= N;
            for (let k = 0; k < N; k++) reach = Math.max(reach, Math.hypot(x[b.start + k] - bx, y[b.start + k] - by));
            for (let k = 0; k < N; k++) {
              const i = a.start + k;
              if (Math.hypot(x[i] - bx, y[i] - by) > reach || !inside(x, y, b.start, x[i], y[i])) continue;
              let best = Infinity;
              let bi = 0;
              let bt = 0;
              for (let e = 0; e < N; e++) {
                const i0 = b.start + e;
                const i1 = b.start + ((e + 1) % N);
                const ex = x[i1] - x[i0];
                const ey = y[i1] - y[i0];
                const t = Math.min(1, Math.max(0, ((x[i] - x[i0]) * ex + (y[i] - y[i0]) * ey) / (ex * ex + ey * ey || 1e-9)));
                const d = Math.hypot(x[i0] + ex * t - x[i], y[i0] + ey * t - y[i]);
                if (d < best) {
                  best = d;
                  bi = e;
                  bt = t;
                }
              }
              const i0 = b.start + bi;
              const i1 = b.start + ((bi + 1) % N);
              const qx = x[i0] + (x[i1] - x[i0]) * bt;
              const qy = y[i0] + (y[i1] - y[i0]) * bt;
              const mx = (qx - x[i]) * 0.5;
              const my = (qy - y[i]) * 0.5;
              x[i] += mx;
              y[i] += my;
              x[i0] -= mx * (1 - bt);
              y[i0] -= my * (1 - bt);
              x[i1] -= mx * bt;
              y[i1] -= my * bt;
              // Where they touch they end up moving together, which is what makes them shove.
              const evx = vx[i0] * (1 - bt) + vx[i1] * bt;
              const evy = vy[i0] * (1 - bt) + vy[i1] * bt;
              const dvx = (vx[i] - evx) * 0.5;
              const dvy = (vy[i] - evy) * 0.5;
              vx[i] -= dvx;
              vy[i] -= dvy;
              vx[i0] += dvx * (1 - bt);
              vy[i0] += dvy * (1 - bt);
              vx[i1] += dvx * bt;
              vy[i1] += dvy * bt;
            }
          }
        }
      }

      // A body that has been lying still for a while gathers itself and hops.
      const hop = Number(params.hop);
      for (const body of bodies) {
        const o = body.start;
        let mvx = 0;
        let mvy = 0;
        let cx = 0;
        let low = 0;
        for (let k = 0; k < N; k++) {
          mvx += vx[o + k];
          mvy += vy[o + k];
          cx += x[o + k];
          low = Math.max(low, y[o + k]);
        }
        mvx /= N;
        mvy /= N;
        cx /= N;
        const resting = low > FLOOR - 0.02 && Math.hypot(mvx, mvy) < 0.22;
        body.calm = resting ? body.calm + dt : 0;
        if (hop > 0 && body.calm > body.wait) {
          body.calm = 0;
          body.wait = rng.range(0.05, 0.6);
          const up = -Math.sqrt(gravity) * hop * rng.range(0.8, 1.25);
          // Hop toward the roomier side, with a little spin.
          const side = (cx < aspect / 2 ? 1 : -1) * rng.range(-0.25, 0.9) * hop;
          const spin = rng.range(-2.5, 2.5) * hop;
          let cy = 0;
          for (let k = 0; k < N; k++) cy += y[o + k];
          cy /= N;
          for (let k = 0; k < N; k++) {
            vx[o + k] += side - (y[o + k] - cy) * spin;
            vy[o + k] += up + (x[o + k] - cx) * spin;
          }
        }
      }
    },
    lines(ctx) {
      const { p, params, aspect } = ctx;
      const bodies = bodiesOf(ctx);
      if (!bodies) return;
      const { x, y } = p;
      const N = NODES;
      const springs = Number(params.springs);
      ctx.line(0, FLOOR + 0.012, aspect, FLOOR + 0.012, 0.004, 0.5, 0.4);

      const crossings: number[] = [];
      for (const body of bodies) {
        const o = body.start;
        let cx = 0;
        let cy = 0;
        let top = Infinity;
        let bottom = -Infinity;
        for (let k = 0; k < N; k++) {
          cx += x[o + k];
          cy += y[o + k];
          top = Math.min(top, y[o + k]);
          bottom = Math.max(bottom, y[o + k]);
        }
        cx /= N;
        cy /= N;

        // The body itself: thin horizontal strips between the points where each one crosses the
        // skin, overlapping into a solid shape that is a little lighter toward the top.
        if (params.filled) {
          const strips = Math.min(64, Math.max(8, Math.ceil((bottom - top) / 0.0045)));
          const thick = (bottom - top) / strips;
          for (let s = 0; s < strips; s++) {
            const ys = top + (s + 0.5) * thick;
            crossings.length = 0;
            for (let k = 0; k < N; k++) {
              const i = o + k;
              const j = o + ((k + 1) % N);
              if (y[i] > ys !== y[j] > ys) crossings.push(x[i] + ((ys - y[i]) * (x[j] - x[i])) / (y[j] - y[i]));
            }
            crossings.sort((a, b) => a - b);
            const tone = Math.min(1, Math.max(0, body.tone + 0.07 * ((s + 0.5) / strips - 0.5)));
            for (let c = 0; c + 1 < crossings.length; c += 2) ctx.line(crossings[c], ys, crossings[c + 1], ys, thick * 2, tone, 1);
          }
        }
        // The springs: spokes to the middle and cross-braces between nodes a third of the way round.
        if (springs > 0) {
          // Drawn in a colour from further along the palette, so they show against the body.
          const light = params.filled ? (body.tone + 0.3) % 1 : body.tone;
          const brace = Math.round(N / 3);
          for (let k = 0; k < N; k++) {
            const i = o + k;
            if (k % 2 === 0) ctx.line(cx, cy, x[i], y[i], 0.002, light, 0.75 * springs);
            const j = o + ((k + brace) % N);
            ctx.line(x[i], y[i], x[j], y[j], 0.0015, light, 0.5 * springs);
          }
        }
        // The skin: the springs that join neighbouring nodes.
        for (let k = 0; k < N; k++) {
          const i = o + k;
          const j = o + ((k + 1) % N);
          ctx.line(x[i], y[i], x[j], y[j], 0.0095, Math.min(1, body.tone + 0.1), 1);
        }
      }
    },
  }),
];
