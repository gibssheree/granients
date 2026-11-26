import { resolveParams } from '@/engine/params';
import type { BlendMode, Frame, Project } from '@/engine/types';
import { getGenerator } from '@/registry';

export interface SvgSupport {
  /** True when every visible layer can be written as vector shapes. */
  ok: boolean;
  /** Names of the layers that cannot. */
  blockers: string[];
  /** Things the SVG will not carry over. */
  notes: string[];
}

export const CSS_BLEND: Record<BlendMode, string> = {
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  'soft-light': 'soft-light',
  'hard-light': 'hard-light',
  'color-dodge': 'color-dodge',
  'color-burn': 'color-burn',
  darken: 'darken',
  lighten: 'lighten',
  difference: 'difference',
  exclusion: 'exclusion',
  add: 'plus-lighter',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
};

const visibleLayers = (project: Project) => project.layers.filter((l) => l.visible && l.opacity > 0);

/** Whether the composition can be exported as true vector SVG, and what would be lost. */
export function svgSupport(project: Project): SvgSupport {
  const layers = visibleLayers(project);
  const blockers = layers.filter((l) => !getGenerator(l.generatorId)?.svg).map((l) => l.name);
  const notes: string[] = [];
  const a = project.adjust;
  if (a.temperature || a.saturation || a.brightness || a.contrast) notes.push('Overall adjustments (temperature, saturation, brightness, contrast) are not applied to the SVG.');
  if (layers.some((l) => l.blend !== 'normal')) notes.push('Blend modes are written as CSS mix-blend-mode, which some SVG editors ignore.');
  return { ok: layers.length > 0 && blockers.length === 0, blockers, notes };
}

/**
 * The composition as an SVG document. Every layer is drawn by the same function that draws the
 * preview, so the shapes are identical. `width` and `height` set the displayed size; the artwork
 * itself scales without loss.
 */
export function renderSvg(project: Project, opts: { time: number; width: number; height: number; transparent: boolean }): string {
  const { width: w, height: h, background } = project.canvas;
  const duration = Math.max(0.001, project.timeline.duration);
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(opts.width)}" height="${Math.round(opts.height)}" viewBox="0 0 ${w} ${h}">`,
    `<title>${project.name.replace(/[<&>]/g, '')}</title>`,
  ];
  if (!opts.transparent) parts.push(`<rect width="${w}" height="${h}" fill="${background}"/>`);

  visibleLayers(project).forEach((layer, index) => {
    const gen = getGenerator(layer.generatorId);
    if (!gen?.svg) throw new Error(`“${layer.name}” cannot be written as SVG.`);
    const frame: Frame = {
      time: opts.time,
      phase: opts.time / duration,
      duration,
      width: w,
      height: h,
      tile: { x: 0, y: 0, w, h },
      params: resolveParams(layer, gen),
      palette: layer.palette,
      seed: layer.seed,
      pointer: [0.5, 0.5],
      quality: 2,
      backdrop: null,
    };
    let attrs = '';
    if (layer.opacity < 1) attrs += ` opacity="${Number(layer.opacity.toFixed(3))}"`;
    if (layer.blend !== 'normal') attrs += ` style="mix-blend-mode:${CSS_BLEND[layer.blend]}"`;
    parts.push(`<g id="layer-${index + 1}"${attrs}>`, gen.svg(frame, `layer${index + 1}`), '</g>');
  });
  parts.push('</svg>');
  return parts.join('\n');
}
