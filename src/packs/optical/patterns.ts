import { defineVector } from '@/engine/vector';

/**
 * A seamless tiled pattern drawn as vector shapes. Every tile holds the same simple motif, turned
 * one of a few ways; the choice of turns is made once for a small block of tiles and that block is
 * repeated, so the result is a true repeating pattern rather than a random field.
 */
const tiling = defineVector({
  id: 'optical.tiling',
  name: 'Repeating pattern',
  animated: false,
  palette: { mode: 'discrete', min: 2, max: 5, default: ['#f4ecd8', '#1f3a5f', '#e07a3f', '#3c8d7d'] },
  params: {
    motif: {
      type: 'select',
      label: 'Motif',
      group: 'shape',
      default: 'arcs',
      animatable: false,
      options: [
        { value: 'arcs', label: 'Woven arcs (Truchet)' },
        { value: 'quarters', label: 'Quarter circles' },
        { value: 'triangles', label: 'Triangles' },
        { value: 'scales', label: 'Scales' },
      ],
      rand: ['arcs', 'quarters', 'triangles', 'scales'],
    },
    size: { type: 'float', label: 'Tile size', group: 'shape', default: 124, min: 48, max: 300, rand: [96, 150], animatable: false },
    block: { type: 'int', label: 'Repeats every', group: 'shape', hint: 'How many tiles across the unit that repeats. 1 makes every tile the same.', default: 4, min: 1, max: 8, rand: [2, 5], animatable: false, when: (p) => p.motif !== 'scales' },
    weight: { type: 'float', label: 'Line weight', group: 'shape', default: 0.42, min: 0.08, max: 0.6, rand: [0.3, 0.48], when: (p) => p.motif === 'arcs' || p.motif === 'scales' },
    angle: { type: 'angle', label: 'Angle', group: 'shape', default: 0 },
  },
  draw(s, f) {
    const p = f.params;
    const colors = f.colors.length >= 2 ? f.colors : [f.colors[0], '#111111'];
    const inks = colors.slice(1);
    const motif = String(p.motif);
    const T = Number(p.size) * s.unit;
    const block = Math.max(1, Math.round(Number(p.block)));
    const weight = Number(p.weight);
    const angle = (Number(p.angle) * Math.PI) / 180;
    const seed = f.seed | 0;
    const r2 = (v: number) => Math.round(v * 100) / 100;

    // The same number for the same tile of the repeating block, every time.
    const pick = (i: number, j: number, k: number) => {
      const a = ((i % block) + block) % block;
      const b = ((j % block) + block) % block;
      let x = Math.imul(a + 1, 0x27d4eb2d) ^ Math.imul(b + 1, 0x165667b1) ^ Math.imul(k + 1 + seed, 0x9e3779b1);
      x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
      x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
      return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
    };

    s.background(colors[0]);
    const cx = s.width / 2;
    const cy = s.height / 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const reach = Math.hypot(s.width, s.height) / 2;
    // A tile is drawn only if it can show inside the frame once the pattern is turned.
    const visible = (x: number, y: number, margin: number) => {
      const rx = x * cosA - y * sinA;
      const ry = x * sinA + y * cosA;
      return Math.abs(rx) < s.width / 2 + margin && Math.abs(ry) < s.height / 2 + margin;
    };

    s.group({ translate: [cx, cy], rotate: angle }, () => {
      if (motif === 'scales') {
        // Overlapping rows of ringed discs, each row half hidden by the next.
        const R = T * 0.75;
        const rowStep = R * 0.5;
        const rows = Math.ceil(reach / rowStep) + 3;
        const cols = Math.ceil(reach / (2 * R)) + 2;
        const lw = weight * R * 0.3;
        for (let j = -rows; j <= rows; j++) {
          const y = j * rowStep;
          const shift = ((j % 2) + 2) % 2 === 1 ? R : 0;
          for (let i = -cols; i <= cols; i++) {
            const x = i * 2 * R + shift;
            if (!visible(x, y, R * 1.2)) continue;
            s.circle(x, y, R, { fill: colors[0], stroke: inks[0], width: lw });
            const rings = [0.74, 0.48, 0.22];
            for (let k = 0; k < rings.length; k++) {
              s.circle(x, y, R * rings[k], { stroke: inks[(k + 1) % inks.length], width: lw });
            }
          }
        }
        return;
      }

      const n = Math.ceil(reach / T) + 1;
      const passes: string[] = inks.map(() => '');
      const inner: string[] = inks.map(() => '');
      for (let j = -n; j < n; j++) {
        for (let i = -n; i < n; i++) {
          const x0 = i * T;
          const y0 = j * T;
          if (!visible(x0 + T / 2, y0 + T / 2, T)) continue;
          const x1 = x0 + T;
          const y1 = y0 + T;
          const h = T / 2;
          const turn = Math.floor(pick(i, j, 0) * 4);
          const ink = Math.floor(pick(i, j, 1) * inks.length);

          if (motif === 'arcs') {
            // Two quarter circles joining the middles of the sides. Every pass strokes the same arcs.
            const d =
              turn % 2 === 0
                ? `M${r2(x0 + h)} ${r2(y0)}A${r2(h)} ${r2(h)} 0 0 1 ${r2(x0)} ${r2(y0 + h)}M${r2(x1 - h)} ${r2(y1)}A${r2(h)} ${r2(h)} 0 0 1 ${r2(x1)} ${r2(y1 - h)}`
                : `M${r2(x1)} ${r2(y0 + h)}A${r2(h)} ${r2(h)} 0 0 1 ${r2(x1 - h)} ${r2(y0)}M${r2(x0)} ${r2(y1 - h)}A${r2(h)} ${r2(h)} 0 0 1 ${r2(x0 + h)} ${r2(y1)}`;
            for (let k = 0; k < passes.length; k++) passes[k] += d;
          } else if (motif === 'quarters') {
            // A quarter disc in one corner, with a smaller one of another colour inside it.
            const corner = [
              [x0, y0, 1, 1],
              [x1, y0, -1, 1],
              [x1, y1, -1, -1],
              [x0, y1, 1, -1],
            ][turn];
            const [qx, qy, sx, sy] = corner;
            const sweep = sx * sy > 0 ? 0 : 1;
            const quarter = (rad: number) =>
              `M${r2(qx)} ${r2(qy)}L${r2(qx)} ${r2(qy + sy * rad)}A${r2(rad)} ${r2(rad)} 0 0 ${sweep} ${r2(qx + sx * rad)} ${r2(qy)}Z`;
            passes[ink] += quarter(T);
            if (inks.length > 1) inner[(ink + 1) % inks.length] += quarter(T * 0.5);
          } else {
            // Half the square, cut along a diagonal.
            const pts = [
              [x0, y0, x1, y0, x0, y1],
              [x0, y0, x1, y0, x1, y1],
              [x1, y0, x1, y1, x0, y1],
              [x0, y0, x1, y1, x0, y1],
            ][turn];
            passes[ink] += `M${r2(pts[0])} ${r2(pts[1])}L${r2(pts[2])} ${r2(pts[3])}L${r2(pts[4])} ${r2(pts[5])}Z`;
          }
        }
      }

      if (motif === 'arcs') {
        // Ribbons: the widest stroke first, then narrower ones down its middle.
        const widths = [1, 0.62, 0.24];
        const count = Math.min(passes.length, widths.length);
        for (let k = 0; k < count; k++) s.path(passes[k], { stroke: inks[k], width: weight * T * widths[k], cap: 'round' });
      } else if (motif === 'quarters') {
        // All the large quarters first, so the small ones sit on top.
        for (let k = 0; k < passes.length; k++) s.path(passes[k], { fill: inks[k] });
        for (let k = 0; k < inner.length; k++) s.path(inner[k], { fill: inks[k] });
      } else {
        for (let k = 0; k < passes.length; k++) s.path(passes[k], { fill: inks[k] });
      }
    });
  },
});

/**
 * Impossible figures in the manner of the Penrose triangle: a ring of square bars around a
 * polygon, each face shaded flat as if lit from one side. Every corner looks like a sound
 * right-angled joint, yet the bars could never meet like this in space. Three sides give the
 * Penrose triangle; four, five or six give its cousins.
 */
const impossible = defineVector({
  id: 'optical.impossible',
  name: 'Impossible object',
  palette: { mode: 'ramp', min: 2, max: 5, default: ['#6d1a36', '#e4572e', '#ffdca8'], moods: ['vivid', 'warm', 'cool', 'soft', 'mono'] },
  params: {
    background: { type: 'color', label: 'Background', group: 'color', default: '#11121a' },
    sides: { type: 'int', label: 'Sides', group: 'shape', hint: '3 is the Penrose triangle.', default: 3, min: 3, max: 6, rand: [3, 5], animatable: false },
    size: { type: 'float', label: 'Size', group: 'shape', default: 0.82, min: 0.3, max: 1.2, rand: [0.7, 0.9] },
    thickness: { type: 'float', label: 'Bar thickness', group: 'shape', default: 0.3, min: 0.14, max: 0.4, rand: [0.24, 0.34] },
    rotation: { type: 'angle', label: 'Rotation', group: 'shape', default: 0, rand: [0, 360] },
    light: { type: 'angle', label: 'Light direction', group: 'light', hint: 'Faces turned toward the light take the bright end of the palette.', default: 60, rand: [0, 360] },
    outline: { type: 'float', label: 'Gap between faces', group: 'shape', default: 4, min: 0, max: 14, rand: [2.5, 6] },
    spin: { type: 'float', label: 'Spin', group: 'motion', hint: 'Turns the figure; the shading follows the light.', default: 0.5, min: -3, max: 3, rand: [0.3, 1] },
  },
  draw(s, f) {
    const p = f.params;
    const bg = String(p.background);
    s.background(bg);
    const k = Math.min(6, Math.max(3, Math.round(Number(p.sides))));
    const t = Math.min(0.42, Math.max(0.05, Number(p.thickness)));
    const TAU = Math.PI * 2;
    // Turn by whole steps of the figure's own symmetry, so the loop closes exactly.
    const spin = Number(p.spin);
    const steps = spin === 0 ? 0 : Math.sign(spin) * Math.max(1, Math.round((Math.abs(spin) * f.duration * k) / 40));
    const rot = (Number(p.rotation) * Math.PI) / 180 + (TAU * steps * f.phase) / k;
    const light = (Number(p.light) * Math.PI) / 180;

    // Three nested polygons: the hole, the middle line and the outside. Each side is the line of
    // points whose distance from the centre, measured along that side's outward direction, is fixed.
    const dist = [1 - 2 * t, 1 - t, 1];
    const dirAngle = (i: number) => Math.PI / 2 + rot + (TAU * i) / k;
    const meet = (i: number, a: number, j: number, b: number): [number, number] => {
      const ai = dirAngle(i);
      const aj = dirAngle(j);
      const nix = Math.cos(ai);
      const niy = Math.sin(ai);
      const njx = Math.cos(aj);
      const njy = Math.sin(aj);
      const det = nix * njy - niy * njx;
      return [(dist[a] * njy - dist[b] * niy) / det, (nix * dist[b] - njx * dist[a]) / det];
    };

    // One flat face: the outer band of side i, running on round the corner into the inner band of side i + 1.
    const pieces: { order: number; tone: number; pts: [number, number][] }[] = [];
    let far = 0;
    for (let i = 0; i < k; i++) {
      const pts: [number, number][] = [
        meet(i - 1, 1, i, 1),
        meet(i - 1, 1, i, 2),
        meet(i, 2, i + 1, 1),
        meet(i, 1, i + 1, 2),
        meet(i, 1, i + 1, 1),
        meet(i + 2, 0, i + 1, 1),
        meet(i + 2, 0, i + 1, 0),
        meet(i, 1, i + 1, 0),
      ];
      for (const q of pts) far = Math.max(far, Math.hypot(q[0], q[1]));
      const facing = dirAngle(i);
      pieces.push({
        // Drawn in order of where they point, so the picture is identical after a whole step.
        order: (((facing + 0.1234) % TAU) + TAU) % TAU,
        tone: 0.5 + 0.5 * Math.cos(facing - light),
        pts,
      });
    }
    pieces.sort((a, b) => a.order - b.order);

    const scale = (Number(p.size) * 0.5 * Math.min(s.width, s.height)) / far;
    const cx = s.width / 2;
    const cy = s.height / 2;
    const flat = (pts: [number, number][]) => pts.flatMap((q) => [cx + q[0] * scale, cy + q[1] * scale]);
    for (const piece of pieces) s.poly(flat(piece.pts), { fill: f.ramp(0.06 + 0.88 * piece.tone) }, true);
    const gap = Number(p.outline) * s.unit;
    if (gap > 0) for (const piece of pieces) s.poly(flat(piece.pts), { stroke: bg, width: gap, join: 'round' }, true);
  },
});

export const generators = [tiling, impossible];
