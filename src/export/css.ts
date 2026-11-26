import { bakeRamp, rgbToHex, sortedStops } from '@/engine/color';
import type { Layer, Palette, Project, Vec2 } from '@/engine/types';

export interface CssExport {
  css: string;
  /** Anything the reader should know about how faithful the CSS is. */
  notes: string[];
}

interface Stop {
  color: string;
  /** Position in palette lengths: 0..1 once, 0..2 when mirrored. */
  at: number;
}

const num = (v: number, digits = 2) => Number(v.toFixed(digits)).toString();

/** Palette stops with explicit ends at 0 and 1, the way the shader's ramp behaves. */
function fullStops(palette: Palette): Stop[] {
  const stops = sortedStops(palette).map((s) => ({ color: s.color, at: s.pos }));
  if (stops.length === 0) return [{ color: '#000000', at: 0 }, { color: '#000000', at: 1 }];
  if (stops[0].at > 0) stops.unshift({ color: stops[0].color, at: 0 });
  if (stops[stops.length - 1].at < 1) stops.push({ color: stops[stops.length - 1].color, at: 1 });
  return stops;
}

/** Evenly spaced samples of the OKLab ramp, for browsers that ignore `in oklab`. */
function denseStops(palette: Palette, count = 12): Stop[] {
  const px = bakeRamp(palette, count);
  return Array.from({ length: count }, (_, i) => ({
    color: rgbToHex([px[i * 4] / 255, px[i * 4 + 1] / 255, px[i * 4 + 2] / 255]),
    at: i / (count - 1),
  }));
}

const mirrored = (stops: Stop[]): Stop[] => [...stops, ...[...stops].reverse().slice(1).map((s) => ({ color: s.color, at: 2 - s.at }))];

/**
 * CSS for a classic (linear / radial / conic) gradient layer.
 * The geometry matches the renderer exactly; colours are interpolated in OKLab as in the app,
 * with an sRGB fallback line for older browsers.
 */
export function classicGradientCss(layer: Layer, project: Project, selector = '.gradient'): CssExport {
  const p = layer.params;
  const type = p.type as 'linear' | 'radial' | 'conic';
  const angle = p.angle as number;
  const center = p.center as Vec2;
  const scale = type === 'conic' ? 1 : (p.scale as number);
  const flow = p.flow as number;
  const spin = type === 'radial' ? 0 : (p.spin as number);
  const repeat = p.repeat as string;
  const palette = layer.palette ?? { stops: [] };
  const { width, height } = project.canvas;
  const { duration } = project.timeline;
  const notes: string[] = [];

  const cycles = (rate: number) => (rate <= 0 ? 0 : Math.max(1, Math.floor(rate * duration + 0.5)));
  const spinCycles = cycles(Math.abs(spin) * 0.05) * Math.sign(spin);
  const flowCycles = cycles(Math.abs(flow) * 0.05) * Math.sign(flow);
  const flowing = flowCycles !== 0;
  const mirror = flowing || (type !== 'conic' && repeat === 'mirror');
  const repeating = mirror || (type !== 'conic' && repeat === 'repeat');

  // Where a palette position lands, as a percentage along the gradient.
  const place = (at: number) => {
    if (type === 'linear') return (0.5 + (at - 0.5) * scale) * 100;
    if (type === 'conic') return (mirror ? at / 2 : at) * 100;
    return at * 100;
  };
  const period = type === 'conic' ? 100 : (mirror ? 2 : 1) * scale * 100 * (type === 'linear' ? 1 : 1 / scale);

  const list = (stops: Stop[], shift: boolean) =>
    (mirror ? mirrored(stops) : stops)
      .map((s) => {
        const pos = `${num(place(s.at))}%`;
        return `${s.color} ${shift ? `calc(${pos} + var(--gs-shift))` : pos}`;
      })
      .join(', ');

  let shape: string;
  let fn: string;
  const angleValue = spinCycles ? 'var(--gs-angle)' : `${num(angle, 1)}deg`;
  if (type === 'linear') {
    fn = repeating ? 'repeating-linear-gradient' : 'linear-gradient';
    shape = angleValue;
  } else if (type === 'radial') {
    fn = repeating ? 'repeating-radial-gradient' : 'radial-gradient';
    const radius = scale * 0.5 * Math.hypot(width, height);
    shape = `ellipse ${num((radius / width) * 100)}% ${num((radius / height) * 100)}% at ${num(center[0] * 100)}% ${num(center[1] * 100)}%`;
    notes.push(`The radius is a circle only at this artwork's ${width}:${height} proportions; on other shapes it becomes an ellipse.`);
  } else {
    fn = repeating ? 'repeating-conic-gradient' : 'conic-gradient';
    shape = `from ${angleValue} at ${num(center[0] * 100)}% ${num(center[1] * 100)}%`;
  }

  const exact = `${fn}(${shape} in oklab, ${list(fullStops(palette), flowing)})`;
  const fallback = `${fn}(${shape}, ${list(denseStops(palette), flowing)})`;

  const lines: string[] = [];
  const animations: string[] = [];
  if (spinCycles) {
    lines.push(`@property --gs-angle {`, `  syntax: '<angle>';`, `  inherits: false;`, `  initial-value: ${num(angle, 1)}deg;`, `}`, ``);
    animations.push(`gs-spin ${num(duration / Math.abs(spinCycles), 3)}s linear infinite`);
  }
  if (flowing) {
    lines.push(`@property --gs-shift {`, `  syntax: '<percentage>';`, `  inherits: false;`, `  initial-value: 0%;`, `}`, ``);
    animations.push(`gs-flow ${num(duration / Math.abs(flowCycles), 3)}s linear infinite`);
    notes.push('Flow uses mirrored colours so the loop has no seam, as in the app.');
  }

  lines.push(`${selector} {`, `  background: ${fallback};`, `  background: ${exact};`);
  if (animations.length) lines.push(`  animation: ${animations.join(', ')};`);
  lines.push(`}`);

  if (spinCycles) {
    lines.push(``, `@keyframes gs-spin {`, `  to { --gs-angle: ${num(angle + 360 * Math.sign(spinCycles), 1)}deg; }`, `}`);
  }
  if (flowing) {
    lines.push(``, `@keyframes gs-flow {`, `  to { --gs-shift: ${num(period * Math.sign(flowCycles))}%; }`, `}`);
  }
  if (animations.length) {
    lines.push(``, `@media (prefers-reduced-motion: reduce) {`, `  ${selector} { animation: none; }`, `}`);
    notes.push('Animation needs @property support (all current browsers). Without it the gradient is shown still.');
  }
  notes.push('Colours blend in OKLab like the app. Browsers without `in oklab` use the first background line, a close 12-stop match.');

  return { css: lines.join('\n'), notes };
}

/** Why a layer has no CSS form, in plain words. */
export function cssUnavailableReason(layerName: string): string {
  return `“${layerName}” is drawn by a shader, which CSS cannot reproduce. Linear, radial and conic gradient layers export as CSS; other layers export as images.`;
}
