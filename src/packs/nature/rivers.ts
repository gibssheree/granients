import { Delaunay } from 'd3-delaunay';
import { contourLines } from '@/engine/contours';
import { createNoise } from '@/engine/noise';
import { createRng } from '@/engine/rng';
import { defineVector, type Surface, type VectorFrame } from '@/engine/vector';

/**
 * A river network draining a landscape, as on a map. Scattered points cover a noisy terrain that
 * tilts toward the coast at the bottom. Flooding the terrain outward from the coast in order of
 * height (the "priority flood") gives every point the neighbour its water runs to, filling any
 * hollows on the way. Adding up how much land drains through each point tells where streams form
 * and how big they are: tiny creeks join into tributaries and tributaries into a few great rivers.
 * Pulses of light run down the channels toward the sea.
 */

interface Stream {
  pts: number[];
  flow: number;
  /** Distance from the stream's end to the sea, in pixels. */
  toSea: number;
}
interface Network {
  streams: Stream[];
  contours: { pts: number[]; level: number }[];
  maxFlow: number;
}

const cache = new Map<string, Network>();

function buildNetwork(W: number, H: number, seed: number, density: number, roughness: number, minFlow: number): Network {
  const rng = createRng(seed);
  const noise = createNoise(seed);
  const rows = Math.round(40 + 50 * density);
  const step = H / rows;
  const cols = Math.ceil(W / step);
  const n = (rows + 1) * (cols + 1);
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const height = (x: number, y: number) => {
    const u = x / H;
    const v = y / H;
    const tilt = (1 - y / H) * 1.4;
    const ridges = noise.fbm2(u * 2.2 + 3.1, v * 2.2 + 7.7, 5) * roughness;
    const valleys = Math.abs(noise.fbm2(u * 1.1 - 4.0, v * 1.1 + 2.0, 3)) * 0.5 * roughness;
    return tilt + ridges + valleys;
  };
  const coords = new Float64Array(n * 2);
  for (let j = 0, k = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++, k++) {
      const jitter = i > 0 && i < cols && j > 0 && j < rows ? 0.42 : 0;
      xs[k] = Math.min(W, Math.max(0, (i + (rng.next() - 0.5) * 2 * jitter) * step));
      ys[k] = Math.min(H, Math.max(0, (j + (rng.next() - 0.5) * 2 * jitter) * step));
      coords[k * 2] = xs[k];
      coords[k * 2 + 1] = ys[k];
    }
  }
  const del = new Delaunay(coords);
  const h = new Float64Array(n);
  for (let k = 0; k < n; k++) h[k] = height(xs[k], ys[k]);

  // Priority flood from the coast: a binary heap of (filled height, node).
  const filled = new Float64Array(n);
  const down = new Int32Array(n).fill(-1);
  const seen = new Uint8Array(n);
  const order: number[] = [];
  const heap: number[] = [];
  const less = (a: number, b: number) => filled[a] < filled[b];
  const pushH = (v: number) => {
    heap.push(v);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(heap[i], heap[p])) break;
      [heap[i], heap[p]] = [heap[p], heap[i]];
      i = p;
    }
  };
  const popH = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]];
        i = m;
      }
    }
    return top;
  };
  for (let i = 0; i <= cols; i++) {
    const k = rows * (cols + 1) + i;
    filled[k] = h[k];
    seen[k] = 1;
    pushH(k);
  }
  while (heap.length) {
    const k = popH();
    order.push(k);
    for (const m of del.neighbors(k)) {
      if (seen[m]) continue;
      seen[m] = 1;
      filled[m] = Math.max(h[m], filled[k] + 1e-6);
      down[m] = k;
      pushH(m);
    }
  }
  // Drainage area: each point passes its own share plus everything upstream to its receiver.
  const acc = new Float64Array(n).fill(1);
  for (let i = order.length - 1; i >= 0; i--) {
    const k = order[i];
    if (down[k] >= 0) acc[down[k]] += acc[k];
  }
  // Distance along the river to the sea.
  const toSea = new Float64Array(n);
  for (const k of order) if (down[k] >= 0) toSea[k] = toSea[down[k]] + Math.hypot(xs[k] - xs[down[k]], ys[k] - ys[down[k]]);

  // Count streams entering each point, to find confluences.
  const threshold = minFlow;
  const inflow = new Int32Array(n);
  for (let k = 0; k < n; k++) if (acc[k] >= threshold && down[k] >= 0) inflow[down[k]]++;
  const streams: Stream[] = [];
  let maxFlow = 1;
  for (let k = 0; k < n; k++) {
    if (acc[k] < threshold) continue;
    // A stream starts at a source or just below a confluence.
    if (inflow[k] === 1) continue;
    const pts = [xs[k], ys[k]];
    let c = k;
    let flow = acc[k];
    while (down[c] >= 0) {
      const d = down[c];
      pts.push(xs[d], ys[d]);
      flow = acc[c];
      c = d;
      if (inflow[c] !== 1) break;
    }
    if (pts.length >= 4) {
      streams.push({ pts, flow, toSea: toSea[c] });
      maxFlow = Math.max(maxFlow, flow);
    }
  }
  // Faint contour lines of the terrain for the map.
  const gc = Math.round(W / H * 60);
  const gr = 60;
  const values = new Float32Array((gc + 1) * (gr + 1));
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j <= gr; j++)
    for (let i = 0; i <= gc; i++) {
      const v = height((i / gc) * W, (j / gr) * H);
      values[j * (gc + 1) + i] = v;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  const contours: { pts: number[]; level: number }[] = [];
  for (let l = 1; l < 12; l++) {
    const level = lo + ((hi - lo) * l) / 12;
    for (const line of contourLines(values, gc, gr, level)) {
      const pts = line.points;
      for (let i = 0; i < pts.length; i += 2) {
        pts[i] *= W / gc;
        pts[i + 1] *= H / gr;
      }
      contours.push({ pts, level: l / 12 });
    }
  }
  streams.sort((a, b) => a.flow - b.flow);
  return { streams, contours, maxFlow };
}

function draw(s: Surface, f: VectorFrame) {
  const p = f.params;
  const W = s.width;
  const H = s.height;
  const u = s.unit;
  s.background(String(p.background));
  const density = Number(p.density);
  const roughness = Number(p.roughness);
  const minFlow = Math.round(6 + 30 * (1 - Number(p.creeks)));
  const key = `${W}x${H}|${f.seed}|${density}|${roughness}|${minFlow}`;
  let net = cache.get(key);
  if (!net) {
    net = buildNetwork(W, H, f.seed || 1, density, roughness, minFlow);
    if (cache.size > 12) cache.clear();
    cache.set(key, net);
  }
  if (Number(p.contours) > 0) {
    for (const c of net.contours) s.curve(c.pts, { stroke: f.ramp(0.2 + 0.35 * c.level), width: 0.9 * u, opacity: 0.55 * Number(p.contours) }, false, 0.5);
  }
  const width = Number(p.width);
  const pulse = Number(p.pulse);
  const cycles = Math.max(1, Math.round(Number(p.speed) * f.duration * 0.15));
  for (const st of net.streams) {
    const t = Math.sqrt(st.flow / net.maxFlow);
    const w = (0.6 + 9 * t * t + 2 * t) * width * u;
    // A pulse runs toward the sea: brightness depends on distance to the sea minus time.
    const wave = 0.5 + 0.5 * Math.sin(f.turn(cycles, (st.toSea / H) * 9));
    const glow = 1 - pulse + pulse * wave;
    s.curve(st.pts, { stroke: f.ramp(0.45 + 0.55 * t), width: w, cap: 'round', join: 'round', opacity: 0.5 + 0.5 * glow }, false, 0.5);
  }
}

export const generators = [
  defineVector({
    id: 'nature.rivers',
    name: 'River network',
    palette: { mode: 'ramp', min: 2, max: 8, default: ['#16324a', '#1f6f8b', '#4fb3c9', '#bdf0f2'], moods: ['cool', 'vivid', 'warm', 'soft'] },
    params: {
      background: { type: 'color', label: 'Land', group: 'color', default: '#0c1414' },
      density: { type: 'float', label: 'Detail', group: 'shape', hint: 'How finely the land is divided into catchments.', default: 0.55, min: 0, max: 1, rand: [0.4, 0.75], animatable: false },
      roughness: { type: 'float', label: 'Hills', group: 'shape', hint: 'How hilly the land is; flat land gives long parallel rivers.', default: 0.6, min: 0.1, max: 1.2, rand: [0.4, 0.9], animatable: false },
      creeks: { type: 'float', label: 'Creeks', group: 'shape', hint: 'Show smaller and smaller streams.', default: 0.6, min: 0, max: 1, rand: [0.4, 0.85], animatable: false },
      width: { type: 'float', label: 'River width', group: 'shape', default: 1, min: 0.3, max: 2.5, rand: [0.7, 1.4] },
      contours: { type: 'float', label: 'Contours', group: 'texture', default: 0.5, min: 0, max: 1, rand: [0.2, 0.8] },
      pulse: { type: 'float', label: 'Flow pulses', group: 'motion', default: 0.5, min: 0, max: 1, rand: [0.3, 0.7] },
      speed: { type: 'float', label: 'Flow speed', group: 'motion', default: 1, min: 0.2, max: 3, rand: [0.6, 1.5] },
    },
    draw,
  }),
];
