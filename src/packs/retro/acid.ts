import { defineVector, type Surface, type Style } from '@/engine/vector';
import { TAU, byChroma, cleanText, cycles, disc, fitSize, fmt, ground, hash, lightness, mix, polyPath, spin, starPoints } from './shared';

/**
 * Acid graphics: a rave-flyer technical sheet. A spinning wireframe globe with a satellite on a
 * dashed orbit, a stretched acid-green word, thorn stars, crosshairs, rulers, a barcode and tiny
 * monospaced read-outs, all in thin white lines on black.
 */

/** Draw a 3D polyline split into the parts in front of and behind the globe. */
function globeLine(s: Surface, pts: number[][], front: Style, back: Style) {
  let run: number[] = [];
  let side: boolean | null = null;
  const flush = () => {
    if (run.length >= 4) s.poly(run, side ? front : back);
    run = [];
  };
  for (const [x, y, z] of pts) {
    const f = z >= 0;
    if (side !== null && f !== side) {
      run.push(x, y);
      flush();
    }
    side = f;
    run.push(x, y);
  }
  flush();
}

export const generators = [
  defineVector({
    id: 'retro.acid',
    name: 'Acid graphics',
    palette: { mode: 'discrete', min: 1, max: 4, default: ['#c6ff00', '#ff3df2'], moods: ['vivid', 'cool', 'warm'] },
    params: {
      text: { type: 'text', label: 'Word', group: 'shape', default: 'ACID', maxLength: 12, rand: ['ACID', 'RAVE', 'VOID', 'SYSTEM', 'PHASE', 'TECHNO', 'SIGNAL', 'HYPER'] },
      stretch: { type: 'float', label: 'Stretch', group: 'shape', hint: 'How tall the word is pulled.', default: 2.2, min: 1, max: 3.5, rand: [1.7, 2.8] },
      globe: { type: 'float', label: 'Globe size', group: 'shape', default: 1, min: 0.5, max: 1.4, rand: [0.8, 1.15] },
      detail: { type: 'float', label: 'Overlays', group: 'shape', hint: 'Crosshairs, rulers, read-outs and stars.', default: 1, min: 0, max: 1, rand: [0.6, 1] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      background: { type: 'color', label: 'Background colour', group: 'color', default: '#060606', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      const bg = String(p.background);
      if (p.ground) ground(s, bg);
      const line = lightness(bg) < 0.5 ? '#f2f2f2' : '#111111';
      // The acid colour must glow on the ground: the most colourful one that is bright enough.
      const bright = byChroma(f.colors.filter((c) => Math.abs(lightness(c) - lightness(bg)) > 0.3));
      const acid = bright[0] ?? mix(byChroma(f.colors)[0], line, 0.5);
      const second = bright[1] ?? line;
      const speed = Number(p.speed);
      const k = cycles(0.08 * speed, f.duration);
      const detail = Number(p.detail);
      const rng = f.rng;

      // Wireframe globe.
      const R = 0.3 * m * Number(p.globe);
      const gx = W * 0.64;
      const gy = H * 0.46;
      const turn = spin(f.phase, k);
      const tilt = 0.42;
      const project = (lat: number, lon: number): number[] => {
        const x = Math.cos(lat) * Math.cos(lon + turn);
        const z0 = Math.cos(lat) * Math.sin(lon + turn);
        const y0 = Math.sin(lat);
        const y = y0 * Math.cos(tilt) - z0 * Math.sin(tilt);
        const z = y0 * Math.sin(tilt) + z0 * Math.cos(tilt);
        return [gx + x * R, gy - y * R, z];
      };
      const front: Style = { stroke: line, width: 1.3 * u };
      const back: Style = { stroke: line, width: 1 * u, opacity: 0.25 };
      for (let i = 1; i < 10; i++) {
        const lat = -Math.PI / 2 + (i * Math.PI) / 10;
        const pts: number[][] = [];
        for (let j = 0; j <= 72; j++) pts.push(project(lat, (j / 72) * TAU));
        globeLine(s, pts, i === 5 ? { stroke: acid, width: 2.2 * u } : front, back);
      }
      for (let j = 0; j < 12; j++) {
        const lon = (j / 12) * TAU;
        const pts: number[][] = [];
        for (let i = 0; i <= 48; i++) pts.push(project(-Math.PI / 2 + (i / 48) * Math.PI, lon));
        globeLine(s, pts, front, back);
      }
      disc(s, gx, gy, R, { stroke: line, width: 1.6 * u });
      // A satellite on a dashed orbit.
      const orbitA = R * 1.45;
      const orbitB = R * 0.42;
      const rotO = -0.35;
      let od = '';
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * TAU;
        const x = Math.cos(a) * orbitA;
        const y = Math.sin(a) * orbitB;
        od += `${i ? 'L' : 'M'}${fmt(gx + x * Math.cos(rotO) - y * Math.sin(rotO))} ${fmt(gy + x * Math.sin(rotO) + y * Math.cos(rotO))}`;
      }
      s.path(od, { stroke: line, width: 1.1 * u, dash: [6 * u, 5 * u], opacity: 0.8 });
      const sa = spin(f.phase, cycles(0.1 * speed, f.duration));
      const sx = Math.cos(sa) * orbitA;
      const sy = Math.sin(sa) * orbitB;
      const satX = gx + sx * Math.cos(rotO) - sy * Math.sin(rotO);
      const satY = gy + sx * Math.sin(rotO) + sy * Math.cos(rotO);
      disc(s, satX, satY, 0.012 * m, { fill: acid });
      disc(s, satX, satY, 0.024 * m, { stroke: acid, width: 1.2 * u });
      s.text(`SAT-0${1 + (Math.floor(f.seed) % 8)}`, satX + 0.03 * m, satY - 0.02 * m, { size: 0.02 * m, font: 'mono', weight: 500, fill: line });

      // The stretched word, lower left, with an outlined echo above it.
      const word = cleanText(p.text, 'ACID').toUpperCase();
      const st = Number(p.stretch);
      const style = { font: 'sans' as const, weight: 900 };
      const size = fitSize(s, word, style, W * 0.5, (H * 0.28) / st / 0.727, -0.04);
      const wx = 0.06 * m;
      const wy = H - 0.08 * m;
      s.group({ translate: [wx, wy], scale: [1, st] }, () => {
        s.text(word, 0, 0, { ...style, size, letterSpacing: -0.04 * size, fill: acid });
        s.text(word, 0, -size * 0.82, { ...style, size, letterSpacing: -0.04 * size, stroke: line, width: (1.2 * u) / st, fill: null });
      });

      if (detail > 0) {
        // Thorn stars.
        for (let i = 0; i < 3; i++) {
          const x = rng.range(0.08, 0.5) * W;
          const y = rng.range(0.1, 0.45) * H;
          const r = rng.range(0.04, 0.08) * m * detail;
          const pulse = 0.85 + 0.15 * Math.sin(f.turn(cycles(0.3 * speed, f.duration), i * 2));
          s.path(polyPath(starPoints(x, y, r * pulse, r * 0.12, i === 0 ? 8 : 4, 0)), { fill: i === 0 ? second : line });
        }
        // Crosshairs.
        for (let i = 0; i < 4; i++) {
          const x = rng.range(0.05, 0.95) * W;
          const y = rng.range(0.05, 0.95) * H;
          const r = 0.022 * m;
          disc(s, x, y, r, { stroke: line, width: 1 * u });
          s.line(x - r * 1.6, y, x + r * 1.6, y, { stroke: line, width: 1 * u });
          s.line(x, y - r * 1.6, x, y + r * 1.6, { stroke: line, width: 1 * u });
        }
        // Rulers along two edges.
        const tick = 0.012 * m;
        let d = '';
        for (let x = 0.04 * m, i = 0; x < W - 0.04 * m; x += 0.02 * m, i++) d += `M${fmt(x)} ${fmt(0.035 * m)}v${fmt(i % 5 === 0 ? tick * 1.8 : tick)}`;
        for (let y = 0.08 * m, i = 0; y < H - 0.04 * m; y += 0.02 * m, i++) d += `M${fmt(W - 0.035 * m)} ${fmt(y)}h${fmt(-(i % 5 === 0 ? tick * 1.8 : tick))}`;
        s.path(d, { stroke: line, width: 1 * u, opacity: 0.8 });
        // Read-outs that tick over through the loop.
        const frames = cycles(2 * speed, f.duration);
        const n = frames > 0 ? Math.floor(f.phase * frames) % frames : 0;
        const ms = 0.019 * m;
        const tx = 0.05 * m;
        const ty = 0.1 * m;
        const rows = [`SYS.${String(Math.floor(f.seed % 97)).padStart(2, '0')} // ${word}`, `FRAME ${String(n).padStart(4, '0')} / ${String(frames).padStart(4, '0')}`, `LAT ${(47 + hash(n, 1) * 0.9).toFixed(4)}°N`, `FREQ ${(120 + Math.floor(hash(n, 2) * 40))} BPM`];
        rows.forEach((t, i) => s.text(t, tx, ty + i * ms * 1.5, { size: ms, font: 'mono', weight: 500, fill: i === 0 ? acid : line }));
        // Barcode.
        let bx = W * 0.72;
        for (let i = 0; i < 40 && bx < W - 0.06 * m; i++) {
          const w = (1 + Math.floor(hash(i, 11) * 3)) * 1.3 * u;
          if (hash(i, 5) > 0.3) s.rect(bx, H - 0.1 * m, w, 0.045 * m, { fill: line });
          bx += w + 1.6 * u;
        }
      }
    },
  }),
];
