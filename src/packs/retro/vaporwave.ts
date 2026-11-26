import { defineVector, type Surface } from '@/engine/vector';
import { byLightness, cleanText, cycles, disc, fitSize, ground, lerp, lightness, mix, polyPath, shade, taperPath } from './shared';

/**
 * Vaporwave: a pastel dream of a shopping-mall screensaver. A banded sunset sky over a checkerboard
 * floor that glides towards the viewer, marble columns, a palm, and a floating desktop window with
 * your word in full-width letters and a loading bar that never finishes.
 */

/** ASCII to full-width forms, the classic vaporwave lettering. */
function fullWidth(text: string): string {
  return [...text]
    .map((ch) => {
      const c = ch.charCodeAt(0);
      if (c === 32) return '　';
      if (c > 32 && c < 127) return String.fromCharCode(c + 0xfee0);
      return ch;
    })
    .join('');
}

function column(s: Surface, x: number, base: number, h: number, w: number, marble: string, shadow: string, broken: number) {
  const u = s.unit;
  const plinth = w * 0.16;
  // Base steps.
  s.rect(x - w * 0.72, base - plinth, w * 1.44, plinth, { fill: shadow });
  s.rect(x - w * 0.64, base - plinth * 2, w * 1.28, plinth, { fill: marble });
  const top = base - h;
  const shaftTop = top + w * 0.42;
  const shaftBase = base - plinth * 2;
  // Shaft with flutes, slightly narrower at the top.
  const flutes = 7;
  for (let i = 0; i < flutes; i++) {
    const a = i / flutes;
    const b = (i + 1) / flutes;
    const xb0 = x - w / 2 + a * w;
    const xb1 = x - w / 2 + b * w;
    const xt0 = x - w * 0.44 + a * w * 0.88;
    const xt1 = x - w * 0.44 + b * w * 0.88;
    const k = Math.abs(a + 0.5 / flutes - 0.38);
    const tone = mix(marble, shadow, Math.min(1, k * 1.6));
    let yTop = shaftTop;
    // A broken column ends in a slanted, chipped edge.
    if (broken > 0) yTop = shaftTop + broken * h * (0.32 + 0.22 * (i / flutes) + 0.035 * Math.sin(i * 2.9 + 1));
    s.path(polyPath([xb0, shaftBase, xb1, shaftBase, xt1, yTop, xt0, yTop]), { fill: tone });
    if (i > 0) s.line(xb0, shaftBase, xt0, yTop, { stroke: shade(shadow, -0.15), width: 0.9 * u, opacity: 0.6 });
  }
  if (broken > 0) return;
  // Capital: a rounded cushion and a square slab.
  s.path(polyPath([x - w * 0.46, shaftTop, x + w * 0.46, shaftTop, x + w * 0.66, top + w * 0.2, x - w * 0.66, top + w * 0.2]), { fill: marble });
  s.rect(x - w * 0.74, top, w * 1.48, w * 0.2, { fill: shade(marble, -0.04) });
  s.rect(x - w * 0.74, top + w * 0.16, w * 1.48, w * 0.04, { fill: shadow, opacity: 0.6 });
}

function palmTree(s: Surface, x: number, base: number, h: number, color: string, sway: number) {
  const pts: number[] = [];
  const lean = h * 0.16;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(x + lean * t * t + sway * t * t * h * 0.02, base - h * t);
  }
  s.path(taperPath(pts, (t) => h * lerp(0.055, 0.03, t)), { fill: color });
  const tx = pts[32];
  const ty = pts[33];
  const L = h * 0.42;
  for (let k = 0; k < 8; k++) {
    const a = lerp(-Math.PI * 0.97, -Math.PI * 0.03, k / 7) + 0.08 * Math.sin(k * 2.1) + sway * 0.04;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const flat = Math.abs(dx);
    const frond: number[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      frond.push(tx + dx * L * t, ty + dy * L * t * (1 - 0.3 * flat) + flat * flat * L * 0.55 * t * t - 0.1 * L * flat * t);
    }
    s.path(taperPath(frond, (t) => L * 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.02))), { fill: color });
  }
}

export const generators = [
  defineVector({
    id: 'retro.vaporwave',
    name: 'Vaporwave',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#ff71ce', '#b967ff', '#01cdfe', '#05ffa1', '#fffb96'], moods: ['soft', 'vivid'] },
    params: {
      text: { type: 'text', label: 'Text', group: 'shape', default: 'AESTHETIC', maxLength: 14, rand: ['AESTHETIC', 'VAPORWAVE', 'DREAM', 'PLAZA', 'PARADISE', 'LUXURY', 'MALL', 'ECCO'] },
      horizon: { type: 'float', label: 'Horizon', group: 'shape', default: 0.6, min: 0.45, max: 0.72, rand: [0.56, 0.64] },
      tiles: { type: 'float', label: 'Tile size', group: 'shape', default: 1, min: 0.5, max: 2, rand: [0.8, 1.3] },
      floor: {
        type: 'select',
        label: 'Floor',
        group: 'color',
        default: 'mono',
        options: [
          { value: 'mono', label: 'Black and white' },
          { value: 'palette', label: 'Palette colours' },
        ],
        rand: ['mono', 'mono', 'palette'],
      },
      sunSize: { type: 'float', label: 'Sun size', group: 'shape', hint: '0 hides the sun.', default: 1, min: 0, max: 1.5, rand: [0.8, 1.2] },
      columns: { type: 'bool', label: 'Columns', group: 'shape', default: true, rand: 0.8 },
      palm: { type: 'bool', label: 'Palm tree', group: 'shape', default: true, rand: 0.7 },
      window: { type: 'bool', label: 'Desktop window', group: 'shape', default: true, rand: 0.85 },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      sky: { type: 'bool', label: 'Sky', group: 'color', hint: 'Turn off to leave the sky transparent, for stacking over another picture.', default: true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const u = s.unit;
      const m = Math.min(W, H);
      const pal = byLightness(f.colors);
      const dark = pal[0];
      const light = pal[pal.length - 1];
      const mid = pal[Math.floor(pal.length / 2)];
      const accent = [...f.colors].sort((a, b) => Math.abs(lightness(a) - 0.55) - Math.abs(lightness(b) - 0.55))[0];
      const hy = Number(p.horizon) * H;
      const speed = Number(p.speed);
      const ph = f.phase;

      // Sky: soft bands from the deepest colour to a pale glow at the horizon.
      if (p.sky) {
        ground(s, mix(dark, '#ffffff', 0.15));
        const bands = 14;
        for (let i = 0; i < bands; i++) {
          const t = i / (bands - 1);
          const c = t < 0.5 ? mix(mix(dark, '#ffffff', 0.15), mid, t * 2) : mix(mid, mix(light, '#ffffff', 0.35), (t - 0.5) * 2);
          const y0 = (hy * i) / bands;
          s.rect(-2, y0, W + 4, hy / bands + 1, { fill: c });
        }
      }

      // Sun: a disc of horizontal colour bands, rising and setting gently.
      const R = 0.24 * m * Number(p.sunSize);
      if (R > 0) {
        const cy = hy - R * 0.35 - Math.sin(f.turn(cycles(0.05 * speed, f.duration))) * R * 0.06;
        const cx = W * 0.6;
        const strips = 10;
        for (let i = 0; i < strips; i++) {
          const y0 = cy - R + (2 * R * i) / strips;
          s.group({ clip: [cx - R - 2, y0, 2 * R + 4, (2 * R) / strips + 0.6] }, () => disc(s, cx, cy, R, { fill: mix(mix(light, '#ffffff', 0.2), accent, i / (strips - 1)) }));
        }
      }

      // Checkerboard floor in perspective, gliding towards the viewer.
      const fh = H - hy;
      const tile = 0.32 * Number(p.tiles);
      const mono = p.floor === 'mono';
      const ca = mono ? '#f4f1f6' : mix(light, '#ffffff', 0.3);
      const cb = mono ? '#17131f' : shade(dark, -0.35);
      s.path(polyPath([-2, hy, W + 2, hy, W + 2, H + 2, -2, H + 2]), { fill: ca });
      const k = cycles(0.18 * speed, f.duration);
      const off = ((ph * k) % 1) * 2 * tile;
      const zFar = 7;
      const sx = (X: number, z: number) => W / 2 + (X / z) * fh;
      const sy = (z: number) => hy + fh / z;
      for (let j = -2; j < zFar / tile + 2; j++) {
        const z0 = Math.max(0.6, 1 + j * tile - off);
        const z1 = 1 + (j + 1) * tile - off;
        if (z1 <= 0.6 || z0 > zFar) continue;
        const y0 = sy(z0);
        const y1 = sy(z1);
        const half = ((W / 2) * z0) / fh;
        const n = Math.ceil(half / tile) + 1;
        let d = '';
        for (let i = -n; i < n; i++) {
          if ((((i + j) % 2) + 2) % 2 === 0) continue;
          const X0 = i * tile;
          const X1 = (i + 1) * tile;
          d += polyPath([sx(X0, z0), y0, sx(X1, z0), y0, sx(X1, z1), y1, sx(X0, z1), y1]);
        }
        if (d) s.path(d, { fill: cb });
      }
      // Haze over the far floor.
      const hazeC = mix(light, '#ffffff', 0.3);
      for (let i = 0; i < 6; i++) {
        const y1 = hy + fh * 0.16 * Math.pow(1 - i / 6, 1.6);
        s.rect(-2, hy - 0.5, W + 4, y1 - hy + 0.5, { fill: hazeC, opacity: 0.22 });
      }
      s.rect(-2, hy - 1.2 * u, W + 4, 2.4 * u, { fill: '#ffffff', opacity: 0.7 });

      // Palm and columns.
      const sway = Math.sin(f.turn(cycles(0.2 * speed, f.duration)));
      if (p.palm) palmTree(s, W * 0.8, hy + fh * 0.18, 0.5 * H, shade(accent, -0.2), sway);
      if (p.columns) {
        const marble = '#f6f3fa';
        const shadowC = mix(mid, '#c9c2d6', 0.6);
        const cw = 0.085 * m;
        column(s, W * 0.12, H - fh * 0.12, 0.66 * H, cw, marble, shadowC, 0);
        column(s, W * 0.9, H - fh * 0.06, 0.62 * H, cw * 0.9, marble, shadowC, 0.6);
      }

      // A floating desktop window with the word in full-width letters.
      if (p.window) {
        const word = fullWidth(cleanText(p.text, 'AESTHETIC').toUpperCase());
        const ww = Math.min(W * 0.52, 0.85 * m);
        const wh = ww * 0.44;
        const bob = Math.sin(f.turn(cycles(0.1 * speed, f.duration))) * 0.012 * H;
        const wx = W * 0.4 - ww / 2;
        const wy = Math.max(0.06 * H, hy * 0.52 - wh / 2) + bob;
        const b = 2.2 * u;
        s.rect(wx + 7 * u, wy + 7 * u, ww, wh, { fill: shade(dark, -0.5), opacity: 0.35 });
        s.rect(wx, wy, ww, wh, { fill: '#c3c3c3' });
        s.path(polyPath([wx, wy + wh, wx, wy, wx + ww, wy], false), { stroke: '#ffffff', width: b });
        s.path(polyPath([wx, wy + wh, wx + ww, wy + wh, wx + ww, wy], false), { stroke: '#404040', width: b });
        const tb = wh * 0.15;
        const tx = wx + 3 * b;
        const tw = ww - 6 * b;
        const steps = 12;
        for (let i = 0; i < steps; i++) s.rect(tx + (tw * i) / steps, wy + 3 * b, tw / steps + 0.6, tb, { fill: mix('#000080', accent, i / (steps - 1)) });
        const ts = tb * 0.62;
        s.text('aesthetic.exe', tx + tb * 0.35, wy + 3 * b + tb / 2, { size: ts, font: 'sans', weight: 700, fill: '#ffffff', baseline: 'middle' });
        for (let i = 0; i < 3; i++) {
          const bx = tx + tw - (i + 1) * tb * 1.1;
          const by = wy + 3 * b + tb * 0.12;
          const bs = tb * 0.76;
          s.rect(bx, by, bs, bs, { fill: '#c3c3c3' });
          s.path(polyPath([bx, by + bs, bx, by, bx + bs, by], false), { stroke: '#ffffff', width: b * 0.6 });
          s.path(polyPath([bx, by + bs, bx + bs, by + bs, bx + bs, by], false), { stroke: '#404040', width: b * 0.6 });
          const g = bs * 0.28;
          if (i === 0) {
            s.line(bx + g, by + g, bx + bs - g, by + bs - g, { stroke: '#111111', width: b * 0.7 });
            s.line(bx + bs - g, by + g, bx + g, by + bs - g, { stroke: '#111111', width: b * 0.7 });
          } else if (i === 1) s.rect(bx + g, by + g, bs - 2 * g, bs - 2 * g, { stroke: '#111111', width: b * 0.6 });
          else s.line(bx + g, by + bs - g * 1.2, bx + bs - g, by + bs - g * 1.2, { stroke: '#111111', width: b * 0.8 });
        }
        // The word, with a hard pastel shadow.
        const style = { font: 'sans' as const, weight: 800 };
        const size = fitSize(s, word, style, tw * 0.9, wh * 0.3);
        const cy = wy + 3 * b + tb + (wh - tb - 3 * b) * 0.4;
        s.text(word, wx + ww / 2 + size * 0.06, cy + size * 0.06, { ...style, size, align: 'center', baseline: 'middle', fill: accent });
        s.text(word, wx + ww / 2, cy, { ...style, size, align: 'center', baseline: 'middle', fill: shade(dark, -0.2) });
        // A loading bar that fills and starts over.
        const by = wy + wh - 3 * b - wh * 0.14;
        const bh = wh * 0.11;
        s.rect(tx, by, tw, bh, { fill: '#ffffff' });
        s.path(polyPath([tx, by + bh, tx, by, tx + tw, by], false), { stroke: '#808080', width: b * 0.7 });
        const blocks = 18;
        const fill = speed > 0 ? Math.floor(((ph * cycles(0.12 * speed, f.duration)) % 1) * (blocks + 4)) : blocks * 0.6;
        for (let i = 0; i < Math.min(blocks, fill); i++) s.rect(tx + 2 * b + ((tw - 4 * b) * i) / blocks, by + 2 * b, (tw - 4 * b) / blocks - 1.6 * b, bh - 4 * b, { fill: '#000080' });
        s.text(`${Math.round(Math.min(100, (Math.min(blocks, fill) / blocks) * 100))}%`, tx + tw, by - bh * 0.35, { size: ts * 0.9, font: 'mono', weight: 500, align: 'right', fill: '#222222' });
      }
    },
  }),
];
