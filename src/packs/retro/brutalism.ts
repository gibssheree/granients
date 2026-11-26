import { defineVector } from '@/engine/vector';
import { Local, at, inkOn, spin, byChroma, cleanText, cycles, disc, fitSize, ground, hash, lightness, polyPath, starPoints } from './shared';

/**
 * Brutalism and Neo-Brutalism: two kinds of raw graphic design.
 *  - Brutalism: an unstyled, grid-boxed page with a giant cropped word, monospaced lists, a
 *    default-blue link, an alarm-red block and a marquee crawling across the bottom.
 *  - Neo-Brutalism: friendly flat colour cards with thick black outlines and hard offset shadows:
 *    a headline card, a button that keeps getting pressed, a spinning sticker, a toggle and a chart.
 */

const INK = '#111111';

export const generators = [
  defineVector({
    id: 'retro.brutalism',
    name: 'Brutalist page',
    palette: { mode: 'discrete', min: 1, max: 3, default: ['#ff2a00', '#0000ee'], moods: ['vivid', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Word', group: 'shape', default: 'RAW', maxLength: 16, rand: ['RAW', 'CONCRETE', 'NO STYLE', 'INDEX', 'ERROR', 'MANIFESTO', 'BLOCK', 'SYSTEM'] },
      marquee: { type: 'text', label: 'Marquee', group: 'shape', default: 'FORM FOLLOWS NOTHING', maxLength: 40, rand: ['FORM FOLLOWS NOTHING', 'NO DESIGN IS DESIGN', 'UNDER CONSTRUCTION', 'READ THE SOURCE', 'BEST VIEWED IN ANY BROWSER'] },
      rule: { type: 'float', label: 'Line weight', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.7, 1.4] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      paper: { type: 'color', label: 'Background colour', group: 'color', default: '#e3e2dd', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      const u = s.unit;
      if (p.ground) ground(s, String(p.paper));
      const cols = byChroma(f.colors);
      const alarm = cols[0];
      const link = cols.length > 1 ? cols[1] : '#0000ee';
      const speed = Number(p.speed);
      const lw = 0.008 * m * Number(p.rule);
      const small = Math.max(6 * u, 0.024 * m);
      const mono = { font: 'mono' as const, weight: 500, size: small };

      const topH = 0.11 * H;
      const marqY = 0.76 * H;
      const marqH = 0.1 * H;
      const split = 0.64 * W;

      // Header: navigation in plain monospace and an underlined default-blue link.
      s.text('INDEX / WORK / ARCHIVE / INFO', lw * 2 + small * 0.5, topH / 2, { ...mono, baseline: 'middle', fill: INK });
      const linkText = 'enter site →';
      const lwid = s.measure(linkText, mono);
      s.text(linkText, W - small, topH / 2, { ...mono, baseline: 'middle', align: 'right', fill: link });
      s.rect(W - small - lwid, topH / 2 + small * 0.55, lwid, Math.max(1, 1.2 * u), { fill: link });

      // The giant word, cropped by its box and panning slowly.
      const word = cleanText(p.text, 'RAW').toUpperCase();
      const boxH = marqY - topH;
      const style = { font: 'sans' as const, weight: 900 };
      const size = (boxH * 0.98) / 0.727;
      const ww = s.measure(word, { ...style, size, letterSpacing: -0.05 * size });
      const pan = Math.max(0, ww - split * 0.9);
      const k = cycles(0.05 * speed, f.duration);
      const x = -pan * (0.5 - 0.5 * Math.cos(f.turn(k))) + split * 0.04;
      s.group({ clip: [0, topH, split, boxH] }, () => {
        s.text(word, x, marqY - boxH * 0.03, { ...style, size, letterSpacing: -0.05 * size, fill: INK });
      });

      // Right column: an alarm block and a raw file listing with a blinking cursor.
      const rx = split;
      const rw = W - split;
      const redH = boxH * 0.42;
      s.rect(rx, topH, rw, redH, { fill: alarm });
      const big = fitSize(s, 'ERROR 404', { font: 'mono', weight: 700 }, rw * 0.84, redH * 0.3);
      s.text('ERROR 404', rx + rw * 0.08, topH + redH * 0.42, { font: 'mono', weight: 700, size: big, fill: lightness(alarm) > 0.55 ? INK : '#ffffff' });
      s.text('page not found.', rx + rw * 0.08, topH + redH * 0.42 + big * 1.1, { ...mono, fill: lightness(alarm) > 0.55 ? INK : '#ffffff' });
      const lines = ['drwxr-x  index.html', 'drwxr-x  style.css   0 B', '-rw-r--  raw.txt   12 KB', '-rw-r--  grid.svg   3 KB', '>'];
      const ly = topH + redH + small * 1.8;
      lines.forEach((t, i) => s.text(t, rx + rw * 0.08, ly + i * small * 1.45, { ...mono, size: small * 0.9, fill: INK }));
      const blink = Math.floor(f.phase * cycles(1 * Math.max(speed, 0.0001), f.duration) * 2) % 2 === 0 || speed === 0;
      if (blink) s.rect(rx + rw * 0.08 + small * 0.9, ly + 4 * small * 1.45 - small * 0.8, small * 0.6, small * 0.95, { fill: INK });
      // A barcode.
      let bx = rx + rw * 0.08;
      const by = marqY - small * 3.4;
      for (let i = 0; i < 34 && bx < W - rw * 0.08; i++) {
        const w = (1 + Math.floor(hash(i, 7) * 3)) * 1.2 * u;
        if (hash(i, 3) > 0.35) s.rect(bx, by, w, small * 2.4, { fill: INK });
        bx += w + 1.4 * u;
      }

      // Marquee band crawling to the left.
      s.rect(0, marqY, W, marqH, { fill: INK });
      const mt = `${cleanText(p.marquee, 'FORM FOLLOWS NOTHING').toUpperCase()}  ✱  `;
      const ms = { font: 'mono' as const, weight: 700, size: marqH * 0.42 };
      const mw = s.measure(mt, ms);
      const km = cycles(0.1 * speed, f.duration);
      const off = ((f.phase * km) % 1) * mw;
      s.group({ clip: [0, marqY, W, marqH] }, () => {
        for (let xx = -off; xx < W; xx += mw) s.text(mt, xx, marqY + marqH / 2, { ...ms, baseline: 'middle', fill: '#ffffff' });
      });

      // Footer: small print and an arrow.
      const fy = marqY + marqH + (H - marqY - marqH) / 2;
      s.text('© NOBODY — ALL WRONGS RESERVED', small, fy, { ...mono, baseline: 'middle', fill: INK });
      s.text('[ SCROLL ]', split + small, fy, { ...mono, baseline: 'middle', fill: INK });
      const ax = W - small * 2.2;
      s.path(polyPath([ax - small, fy - small * 0.6, ax, fy - small * 0.6, ax, fy - small * 0.9, ax + small * 0.9, fy, ax, fy + small * 0.9, ax, fy + small * 0.6, ax - small, fy + small * 0.6]), { fill: INK });

      // Heavy grid lines between the boxes.
      s.rect(0, topH - lw / 2, W, lw, { fill: INK });
      s.rect(split - lw / 2, topH, lw, marqY - topH, { fill: INK });
      s.rect(split, topH + redH - lw / 2, rw, lw, { fill: INK });
      s.rect(0, H - lw, W, lw, { fill: INK });
      s.rect(0, 0, lw, H, { fill: INK });
      s.rect(W - lw, 0, lw, H, { fill: INK });
      s.rect(0, 0, W, lw, { fill: INK });
    },
  }),

  defineVector({
    id: 'retro.neobrutal',
    name: 'Neo-brutalist cards',
    palette: { mode: 'discrete', min: 3, max: 6, default: ['#ff6b6b', '#ffd23f', '#4ecdc4', '#a78bfa', '#7bf1a8'], moods: ['vivid', 'soft', 'warm', 'cool'] },
    params: {
      text: { type: 'text', label: 'Headline', group: 'shape', default: 'BOLD IDEAS', maxLength: 24, rand: ['BOLD IDEAS', 'SHIP IT', 'HELLO WORLD', 'MAKE STUFF', 'NEW DROP', 'GO LOUD', 'BIG NEWS'] },
      button: { type: 'text', label: 'Button', group: 'shape', default: 'GET STARTED', maxLength: 18, rand: ['GET STARTED', 'JOIN NOW', 'TRY IT', 'SIGN UP', 'LET’S GO'] },
      shadow: { type: 'float', label: 'Shadow offset', group: 'shape', default: 1, min: 0, max: 2, rand: [0.7, 1.3] },
      outline: { type: 'float', label: 'Outline', group: 'shape', default: 1, min: 0.4, max: 2, rand: [0.8, 1.3] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.5, 1.4] },
      ground: { type: 'bool', label: 'Background', group: 'color', hint: 'Turn off for a transparent ground.', default: true },
      background: { type: 'color', label: 'Background colour', group: 'color', default: '#fdf3d8', when: (p) => p.ground === true },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const m = Math.min(W, H);
      if (p.ground) {
        ground(s, String(p.background));
        // A faint dotted grid on the background.
        const g = 0.05 * m;
        let d = '';
        for (let y = g / 2; y < H; y += g) for (let x = g / 2; x < W; x += g) d += `M${(x - 1.4 * s.unit).toFixed(1)} ${y.toFixed(1)}h${(2.8 * s.unit).toFixed(1)}`;
        s.path(d, { stroke: INK, width: 1.4 * s.unit, opacity: 0.18 });
      }
      const c = f.colors;
      const ow = 0.0065 * m * Number(p.outline);
      const so = 0.014 * m * Number(p.shadow);
      const speed = Number(p.speed);
      const beat = cycles(0.4 * speed, f.duration);
      const press = (o: number) => {
        // A quick press and release once per beat.
        const t = (((f.phase * beat + o) % 1) + 1) % 1;
        return speed === 0 ? 0 : Math.max(0, 1 - Math.abs(t - 0.1) / 0.1);
      };
      const card = (x: number, y: number, w: number, h: number, fill: string, r = 0.02 * m, pr = 0) => {
        const d = so * pr;
        if (so > 0) s.rect(x + so, y + so, w, h, { fill: INK }, r);
        s.rect(x + d, y + d, w, h, { fill, stroke: INK, width: ow }, r);
        return d;
      };
      const mg = 0.06 * m;

      // Headline card.
      const words = cleanText(p.text, 'BOLD IDEAS').toUpperCase().split(' ');
      const half = Math.ceil(words.length / 2);
      const lines = words.length > 1 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : words;
      const hw = W * 0.56;
      const style = { font: 'sans' as const, weight: 900 };
      const size = Math.min(...lines.map((l) => fitSize(s, l, style, hw * 0.84, H * 0.17, -0.02)));
      const hh = size * (lines.length * 1.0 + 0.95);
      const hx = mg;
      const hy = Math.max(mg + 0.06 * m, H * 0.42 - hh / 2);
      card(hx, hy, hw, hh, '#ffffff');
      // Label pill on the card's edge.
      const label = 'NEW!';
      const ls = size * 0.24;
      const lw = s.measure(label, { font: 'sans', weight: 800, size: ls }) + ls * 1.6;
      card(hx + hw * 0.06, hy - ls * 1.1, lw, ls * 2, at(c, 3), ls);
      s.text(label, hx + hw * 0.06 + lw / 2, hy - ls * 0.1, { font: 'sans', weight: 800, size: ls, align: 'center', baseline: 'middle', fill: inkOn(at(c, 3), INK, '#ffffff') });
      lines.forEach((l, i) => s.text(l, hx + hw * 0.08, hy + size * (1.25 + i * 1.0), { ...style, size, letterSpacing: -0.02 * size, fill: INK }));
      s.rect(hx + hw * 0.08, hy + hh - size * 0.3, hw * 0.3, ow * 1.4, { fill: at(c, 0) });

      // The button below, pressed on the beat.
      const bt = `${cleanText(p.button, 'GET STARTED').toUpperCase()}  →`;
      const bs = size * 0.3;
      const bw = s.measure(bt, { font: 'sans', weight: 800, size: bs }) + bs * 2.4;
      const bx = hx;
      const byy = hy + hh + 0.06 * m;
      const d = card(bx, byy, bw, bs * 2.6, at(c, 0), bs * 0.5, press(0));
      s.text(bt, bx + bw / 2 + d, byy + bs * 1.3 + d, { font: 'sans', weight: 800, size: bs, align: 'center', baseline: 'middle', fill: inkOn(at(c, 0), INK, '#ffffff') });

      // Right column: a chart card and a toggle card.
      const rx = hx + hw + 0.06 * m;
      const rw = W - rx - mg;
      if (rw > 0.12 * m) {
        const ch = H * 0.34;
        const cy = H * 0.36;
        card(rx, cy, rw, ch, at(c, 2));
        s.text('GROWTH', rx + rw * 0.1, cy + ch * 0.16, { font: 'sans', weight: 800, size: ch * 0.09, fill: inkOn(at(c, 2), INK, '#ffffff') });
        const nb = 5;
        const k = cycles(0.1 * speed, f.duration);
        for (let i = 0; i < nb; i++) {
          const v = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(f.turn(k, i * 1.2))) * ((i + 2) / (nb + 1));
          const bwid = (rw * 0.8) / nb;
          const bh = ch * 0.6 * v;
          s.rect(rx + rw * 0.1 + i * bwid + bwid * 0.15, cy + ch * 0.9 - bh, bwid * 0.7, bh, { fill: i === nb - 1 ? at(c, 1) : '#ffffff', stroke: INK, width: ow * 0.8 });
        }
        const ty = cy + ch + 0.06 * m;
        const th = Math.min(H * 0.14, H - mg - ty);
        if (th > 0.05 * m) {
          card(rx, ty, rw, th, '#ffffff');
          const on = Math.floor(f.phase * beat * 2) % 2 === 0;
          const pw = Math.min(rw * 0.42, th * 1.3);
          const ph = pw * 0.5;
          const px = rx + rw - pw - rw * 0.1;
          const py = ty + th / 2 - ph / 2;
          s.rect(px, py, pw, ph, { fill: on ? at(c, 4) : '#dddddd', stroke: INK, width: ow * 0.8 }, ph / 2);
          disc(s, on ? px + pw - ph / 2 : px + ph / 2, py + ph / 2, ph * 0.36, { fill: '#ffffff', stroke: INK, width: ow * 0.8 });
          s.text(on ? 'ON' : 'OFF', rx + rw * 0.1, ty + th / 2, { font: 'sans', weight: 800, size: th * 0.28, baseline: 'middle', fill: INK });
        }
      }

      // A sticker: a starburst that turns, with a word on it.
      const sk = cycles(0.05 * speed, f.duration);
      const sx = Math.min(W - mg - 0.1 * m, hx + hw - 0.02 * m);
      const sy = hy - 0.02 * m;
      const sr = 0.1 * m;
      const pts = starPoints(0, 0, sr, sr * 0.78, 14);
      const L = new Local(s, sx + so * 0.6, sy + so * 0.6, spin(f.phase, sk) / 14);
      L.poly(pts, { fill: INK });
      const L2 = new Local(s, sx, sy, spin(f.phase, sk) / 14);
      L2.poly(pts, { fill: at(c, 1), stroke: INK, width: ow * 0.8 });
      s.text('WOW', sx, sy, { font: 'sans', weight: 900, size: sr * 0.42, align: 'center', baseline: 'middle', fill: inkOn(at(c, 1), INK, '#ffffff') });

      // A smiley in the corner.
      const fx = W - mg - 0.07 * m;
      const fy = H - mg - 0.07 * m;
      const fr = 0.065 * m;
      if (so > 0) disc(s, fx + so * 0.6, fy + so * 0.6, fr, { fill: INK });
      disc(s, fx, fy, fr, { fill: at(c, 3), stroke: INK, width: ow * 0.8 });
      disc(s, fx - fr * 0.32, fy - fr * 0.2, fr * 0.1, { fill: INK });
      disc(s, fx + fr * 0.32, fy - fr * 0.2, fr * 0.1, { fill: INK });
      s.path(`M${fx - fr * 0.45} ${fy + fr * 0.15}Q${fx} ${fy + fr * 0.65} ${fx + fr * 0.45} ${fy + fr * 0.15}`, { stroke: INK, width: ow * 0.9, cap: 'round' });
    },
  }),
];
