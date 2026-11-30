// The full style catalogue (about 36 kB gzipped). Only pages and sections that list styles import
// this, so it loads after the first paint.
import { categories, findStyles, getStyle, styles, type StyleInfo } from 'granients/styles';

export { categories, findStyles, getStyle, styles };
export type { StyleInfo };
export { thumb, styleHref } from './site';

/** Plate number in catalogue order, as in a printed catalogue: 001 to 352. */
const order = new Map(styles.map((s, i) => [s.id, i + 1]));
export const plateNo = (id: string) => String(order.get(id) ?? 0).padStart(3, '0');

/** Short category names for tight spaces (filters, captions). */
export const SHORT_TITLES: Record<string, string> = {
  gradients: 'Gradients',
  liquid: 'Liquid',
  generative: 'Generative',
  particles: 'Particles',
  geometry: 'Geometry',
  textures: 'Textures',
  optical: 'Optical',
  futuristic: '3D & Futuristic',
  light: 'Light',
  waves: 'Waves',
  retro: 'Retro',
  type: 'Typography',
  glitch: 'Glitch',
  nature: 'Nature',
  shaders: 'Shaders',
  directions: 'Art Directions',
};

export const KIND_LABEL: Record<StyleInfo['kind'], string> = {
  picture: 'Picture',
  scene: 'Scene',
  effect: 'Effect',
};

export const KIND_NOTE: Record<StyleInfo['kind'], string> = {
  picture: 'Draws on its own.',
  scene: 'A full composition with its own colours.',
  effect: 'Goes on top of another style.',
};

/** Styles that make sense as a preset in the playground (effects go in the grain control). */
export const presets = styles.filter((s) => s.kind !== 'effect');
