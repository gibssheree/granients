import { defineVector, type Surface, type TextStyle } from '@/engine/vector';
import { circlePath, cleanText, cycles, fmt, lerp, readable, smoothstep } from './shared';

/**
 * Responsive type, shown working: a browser window is dragged narrower and wider, and the page
 * inside re-composes at every width. The headline re-wraps and re-sizes to fill the column; at
 * each breakpoint the layout changes (two lines and three cards wide, three lines and two cards
 * in the middle, a stacked headline, one column and a menu button on a phone). A ruler above
 * marks the breakpoints and the current width. The whole set-up also adapts to the canvas shape.
 */

/** Greedy line breaking; a word wider than the line is broken between letters. */
function wrap(s: Surface, words: string[], maxW: number, style: TextStyle): string[] {
  const lines: string[] = [];
  let cur = '';
  const fits = (t: string) => s.measure(t, style) <= maxW;
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (fits(next)) {
      cur = next;
      continue;
    }
    if (cur) lines.push(cur);
    cur = '';
    if (fits(word)) {
      cur = word;
      continue;
    }
    let piece = '';
    for (const ch of word) {
      if (piece && !fits(piece + ch)) {
        lines.push(piece);
        piece = '';
      }
      piece += ch;
    }
    cur = piece;
  }
  if (cur) lines.push(cur);
  return lines;
}

function pill(x: number, y: number, w: number, h: number): string {
  const r = Math.min(h, w) / 2;
  return `M${fmt(x + r)} ${fmt(y)}H${fmt(x + w - r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + w - r)} ${fmt(y + h)}H${fmt(x + r)}A${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + r)} ${fmt(y)}Z`;
}

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  return (
    `M${fmt(x + k)} ${fmt(y)}H${fmt(x + w - k)}A${fmt(k)} ${fmt(k)} 0 0 1 ${fmt(x + w)} ${fmt(y + k)}V${fmt(y + h - k)}` +
    `A${fmt(k)} ${fmt(k)} 0 0 1 ${fmt(x + w - k)} ${fmt(y + h)}H${fmt(x + k)}A${fmt(k)} ${fmt(k)} 0 0 1 ${fmt(x)} ${fmt(y + h - k)}V${fmt(y + k)}A${fmt(k)} ${fmt(k)} 0 0 1 ${fmt(x + k)} ${fmt(y)}Z`
  );
}

export const generators = [
  defineVector({
    id: 'type.responsive',
    name: 'Responsive layout',
    palette: { mode: 'discrete', min: 1, max: 5, default: ['#ff5c39', '#3d5afe', '#ffc93c'], moods: ['vivid', 'warm', 'cool', 'soft'] },
    params: {
      text: {
        type: 'text',
        label: 'Headline',
        group: 'shape',
        default: 'Type that fits every screen',
        maxLength: 60,
        rand: ['Type that fits every screen', 'Read me anywhere', 'Fluid type scales', 'Built to adapt', 'Big ideas on small screens', 'Hello, responsive world'],
      },
      range: { type: 'float', label: 'Resize range', group: 'motion', hint: 'How narrow the window gets.', default: 0.68, min: 0.2, max: 0.85, rand: [0.55, 0.8] },
      speed: { type: 'float', label: 'Speed', group: 'motion', default: 1, min: 0, max: 3, rand: [0.6, 1.4] },
      weight: { type: 'int', label: 'Headline weight', group: 'shape', default: 800, min: 400, max: 900, rand: [600, 900] },
      cards: { type: 'bool', label: 'Page content', group: 'shape', default: true, rand: 0.75 },
      ruler: { type: 'bool', label: 'Breakpoint ruler', group: 'shape', default: true, rand: 0.8 },
      background: { type: 'color', label: 'Desk', group: 'color', default: '#d9dae1' },
      page: { type: 'color', label: 'Page', group: 'color', default: '#fbfaf7' },
      ink: { type: 'color', label: 'Ink', group: 'color', default: '#16161a' },
    },
    draw(s, f) {
      const p = f.params;
      const W = s.width;
      const H = s.height;
      const bg = String(p.background);
      const page = String(p.page);
      const ink = String(p.ink);
      s.path(`M0 0H${fmt(W)}V${fmt(H)}H0Z`, { fill: bg });
      const words = cleanText(p.text, 'Type that fits every screen').split(' ');
      const colors = f.colors;
      const accent = readable(colors, page, 0.15)[0];
      const short = Math.min(W, H);
      const m = 0.05 * short;
      const rulerH = p.ruler ? 0.085 * H : 0;
      const maxW = W - 2 * m;
      const fh = H - 2 * m - rulerH;
      const minW = Math.min(maxW * 0.92, Math.max(maxW * (1 - Number(p.range)), fh * 0.48));
      const cyc = cycles(0.1 * Number(p.speed), f.duration);
      const ph = (f.phase * cyc) % 1;
      // The window's width in virtual pixels: 400 at its narrowest, 1440 at its widest.
      const toX = (v: number) => minW + ((v - 400) / 1040) * (maxW - minW);
      // Desktop, tablet, phone, tablet, and back: each width holds, then eases to the next.
      const keys = [1440, 820, 400, 820];
      const seg = ph * keys.length;
      const k0 = Math.floor(seg) % keys.length;
      const k1 = (k0 + 1) % keys.length;
      const move = smoothstep(0.45, 1, seg - Math.floor(seg));
      const vwExact = lerp(keys[k0], keys[k1], move);
      const fw = toX(vwExact);
      const vw = Math.round(vwExact);
      const bp = vw >= 1024 ? 2 : vw >= 640 ? 1 : 0;
      const x0 = m;
      const y0 = m + rulerH;

      // Ruler: the three ranges, the breakpoints and the current width.
      if (p.ruler) {
        const ry = m + rulerH * 0.45;
        const at = (v: number) => x0 + (v <= 0 ? 0 : v >= 1440 ? maxW : toX(v));
        const label: TextStyle = { size: Math.max(6 * s.unit, rulerH * 0.26), font: 'sans', weight: 600, align: 'center', fill: ink };
        const ranges: [number, number, string][] = [
          [0, 640, 'Phone'],
          [640, 1024, 'Tablet'],
          [1024, 1440, 'Desktop'],
        ];
        ranges.forEach(([a, b, name], i) => {
          const active = i === bp;
          s.path(pill(at(a) + 1.5 * s.unit, ry - rulerH * 0.09, at(b) - at(a) - 3 * s.unit, rulerH * 0.18), { fill: active ? accent : ink, opacity: active ? 1 : 0.14 });
          s.text(name, (at(a) + at(b)) / 2, ry - rulerH * 0.22, { ...label, opacity: active ? 1 : 0.45 });
        });
        const mx = x0 + fw;
        s.path(`M${fmt(mx)} ${fmt(ry + rulerH * 0.12)}l${fmt(rulerH * 0.12)} ${fmt(rulerH * 0.16)}h${fmt(-rulerH * 0.24)}Z`, { fill: ink });
        const tag = `${vw}px`;
        const tw = s.measure(tag, label) + rulerH * 0.3;
        const tx = Math.min(W - m - tw / 2, Math.max(m + tw / 2, mx));
        s.path(pill(tx - tw / 2, ry + rulerH * 0.3, tw, rulerH * 0.34), { fill: ink });
        s.text(tag, tx, ry + rulerH * 0.3 + rulerH * 0.25, { ...label, fill: page, size: label.size * 0.95 });
      }

      // The window.
      const r = 0.018 * short;
      s.path(roundRect(x0 + 0.004 * short, y0 + 0.012 * short, fw, fh, r), { fill: ink, opacity: 0.12 });
      s.path(roundRect(x0, y0, fw, fh, r), { fill: page });
      const bar = Math.min(0.075 * fh, 0.05 * H + 4 * s.unit);
      s.path(`M${fmt(x0)} ${fmt(y0 + bar)}H${fmt(x0 + fw)}`, { stroke: ink, width: 0.8 * s.unit, opacity: 0.15 });
      for (let i = 0; i < 3; i++) s.path(circlePath(x0 + bar * (0.45 + i * 0.38), y0 + bar / 2, bar * 0.12), { fill: ink, opacity: 0.25 });
      const urlW = Math.max(0, Math.min(fw - bar * 2.6, fw * 0.5));
      if (urlW > bar) s.path(pill(x0 + (fw - urlW) / 2 + bar * 0.5, y0 + bar * 0.28, urlW, bar * 0.44), { fill: ink, opacity: 0.08 });

      // The page, laid out for this width.
      const pad = Math.max(0.05 * fw, 0.03 * fh);
      const cx = x0 + pad;
      const cw = fw - 2 * pad;
      let y = y0 + bar + pad * 0.7;
      const ch = y0 + fh - pad * 0.7 - y;
      const navH = ch * 0.07;
      s.path(circlePath(cx + navH * 0.5, y + navH / 2, navH * 0.5), { fill: accent });
      if (bp === 0) {
        for (let i = 0; i < 3; i++) s.path(pill(cx + cw - navH * 1.1, y + navH * (0.18 + i * 0.27), navH * 1.1, navH * 0.1), { fill: ink });
      } else {
        const items = bp === 2 ? 4 : 2;
        const iw = navH * 1.6;
        for (let i = 0; i < items; i++) s.path(pill(cx + cw - (items - i) * (iw + navH * 0.5) + navH * 0.5, y + navH * 0.38, iw, navH * 0.24), { fill: ink, opacity: 0.35 });
      }
      y += navH + ch * 0.06;

      const cards = Boolean(p.cards);
      const maxLines = [5, 3, 2][bp];
      const budget = ch * (cards ? 0.5 : 0.78);
      const style: TextStyle = { size: 10, font: 'sans', weight: Number(p.weight), letterSpacing: 0 };
      const lead = 1.04;
      let lo = 2;
      let hi = budget;
      let lines: string[] = [];
      for (let k = 0; k < 14; k++) {
        const mid = (lo + hi) / 2;
        const st = { ...style, size: mid, letterSpacing: -0.025 * mid };
        const l = wrap(s, words, cw, st);
        if (l.length <= maxLines && l.length * mid * lead <= budget) {
          lo = mid;
          lines = l;
        } else hi = mid;
      }
      const size = lo;
      const head = { ...style, size, letterSpacing: -0.025 * size, fill: ink };
      if (!lines.length) lines = wrap(s, words, cw, head);
      lines.forEach((line, i) => s.text(line, cx, y + size * (0.8 + i * lead), head));
      y += lines.length * size * lead + ch * 0.04;

      // Body text as grey bars, then the cards.
      const barH = Math.max(1.5 * s.unit, ch * 0.022);
      [0.92, 0.7].forEach((k, i) => s.path(pill(cx, y + i * barH * 2, cw * k, barH), { fill: ink, opacity: 0.18 }));
      y += barH * 4.5;
      if (cards) {
        const n = [1, 2, 3][bp];
        const gap = cw * 0.04;
        const cwid = (cw - gap * (n - 1)) / n;
        const chgt = y0 + fh - pad * 0.8 - y;
        if (chgt > 4 * s.unit) {
          for (let i = 0; i < n; i++) s.path(roundRect(cx + i * (cwid + gap), y, cwid, chgt, r * 0.7), { fill: colors[i % colors.length] });
        }
      }

      // The drag handle on the window's edge.
      const hx = x0 + fw;
      const hy = y0 + fh / 2;
      const hh = 0.09 * fh;
      s.path(roundRect(hx - hh * 0.09, hy - hh / 2, hh * 0.18, hh, hh * 0.09), { fill: ink });
      s.path(`M${fmt(hx + hh * 0.3)} ${fmt(hy - hh * 0.14)}l${fmt(hh * 0.16)} ${fmt(hh * 0.14)}l${fmt(-hh * 0.16)} ${fmt(hh * 0.14)}Z`, { fill: ink, opacity: 0.6 });
      s.path(`M${fmt(hx - hh * 0.3)} ${fmt(hy - hh * 0.14)}l${fmt(-hh * 0.16)} ${fmt(hh * 0.14)}l${fmt(hh * 0.16)} ${fmt(hh * 0.14)}Z`, { fill: ink, opacity: 0.6 });
    },
  }),
];
