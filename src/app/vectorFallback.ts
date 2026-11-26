import type { Scene } from '@/engine/engine';
import type { Layer, Project } from '@/engine/types';
import { classicGradientCss } from '@/export/css';
import { renderSvg } from '@/export/svg';
import { getGenerator } from '@/registry';

/**
 * Drawing without WebGL2. Vector styles write themselves as SVG and the linear, radial and conic
 * gradients as CSS, so the studio can still show those layers (stacked in order, with their
 * opacity and blend mode) when the GPU renderer cannot start.
 */

export type FallbackKind = 'svg' | 'css';

/** How a layer can be drawn without WebGL2, or null if it cannot. */
export function fallbackKind(layer: Layer): FallbackKind | null {
  const gen = getGenerator(layer.generatorId);
  if (gen?.svg) return 'svg';
  if (gen?.caps.exports?.includes('css')) return 'css';
  return null;
}

const shown = (l: Layer) => l.visible && l.opacity > 0;
/** Visible layers that can be drawn without WebGL2. */
export const drawableLayers = (layers: Layer[]) => layers.filter((l) => shown(l) && fallbackKind(l) !== null);
/** Visible layers that cannot. */
export const hiddenLayers = (layers: Layer[]) => layers.filter((l) => shown(l) && fallbackKind(l) === null);

/** One vector layer as SVG markup, drawn at full opacity with normal blending (the caller's wrapper applies those). */
export function layerSvg(project: Project, layer: Layer, time: number, width: number, height: number): string {
  return renderSvg({ ...project, layers: [{ ...layer, opacity: 1, blend: 'normal' }] }, { time, width, height, transparent: true });
}

/** One gradient layer as a CSS rule for `.${className}`, with its animation names made unique to it. */
export function layerCss(project: Project, layer: Layer, className: string): string {
  const css = classicGradientCss(layer, project, `.${className}`).css;
  return css.replace(/(--gs-angle|--gs-shift|gs-spin|gs-flow)\b/g, `$1-${className}`);
}

/** A thumbnail as an SVG image, when every layer is a vector style; otherwise null. */
export function svgThumbnail(layers: Layer[], scene: Scene, width: number, height: number, time: number): Blob | null {
  if (!layers.length || layers.some((l) => fallbackKind(l) !== 'svg')) return null;
  const project = {
    id: 'thumb',
    name: '',
    createdAt: 0,
    updatedAt: 0,
    canvas: { width: 1600, height: Math.round((1600 * height) / width), background: scene.canvas.background, transparent: false },
    timeline: { duration: scene.timeline.duration, fps: 30, loop: true },
    adjust: scene.adjust,
    layers,
  } as Project;
  return new Blob([renderSvg(project, { time, width, height, transparent: false })], { type: 'image/svg+xml' });
}
