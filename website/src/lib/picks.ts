// Curated choices. The mood groups follow the "Picking well" guidance in the package's Claude skill.

export interface Look {
  key: string;
  label: string;
  preset: string;
  colors?: string[];
  speed: number;
  /** How bright the gradient is behind the words: light ones get dark text, dark ones white text. */
  tone: 'light' | 'dark';
  /** The headline's moving gradient: the look's own hues, deep enough (or, on a dark look, light
      enough) to stay readable on it. */
  ink: [string, string, string];
  /** Stills from website/scripts/render.html, shown until the live canvas draws. */
  poster: string;
  posterMobile: string;
}

/** A 160 px swatch for the look's button. */
export const lookSwatch = (key: string) => `/stills/look-${key}.webp`;

/** The hero can switch between these. */
export const HERO_LOOKS: Look[] = [
  // Five different gradient styles, each in its own colours. The first is the default; its posters are
  // hero.webp / hero-mobile.webp (preloaded in index.html).
  { key: 'liquid', label: 'Liquid gradient', preset: 'gradients/liquid-gradient', speed: 0.5, tone: 'light', ink: ['#151a5c', '#7a1240', '#0a4d63'], poster: '/stills/hero.webp', posterMobile: '/stills/hero-mobile.webp' },
  { key: 'mesh', label: 'Mesh gradient', preset: 'gradients/mesh-gradient', speed: 0.6, tone: 'light', ink: ['#1a1f78', '#6a0f55', '#0b4d3e'], poster: '/stills/hero-mesh.webp', posterMobile: '/stills/hero-mesh-mobile.webp' },
  { key: 'sunset', label: 'Sunset gradient', preset: 'gradients/sunset-gradient', speed: 0.6, tone: 'light', ink: ['#26105c', '#64124c', '#6e2a0a'], poster: '/stills/hero-sunset.webp', posterMobile: '/stills/hero-sunset-mobile.webp' },
  { key: 'grainy', label: 'Grainy gradient', preset: 'gradients/grainy-gradient', speed: 0.6, tone: 'dark', ink: ['#ffffff', '#ffe2cc', '#eadfff'], poster: '/stills/hero-grainy.webp', posterMobile: '/stills/hero-grainy-mobile.webp' },
  { key: 'holo', label: 'Holographic gradient', preset: 'gradients/holographic-gradient', speed: 0.6, tone: 'light', ink: ['#1a2a70', '#43207a', '#0b5160'], poster: '/stills/hero-holo.webp', posterMobile: '/stills/hero-holo-mobile.webp' },
];

export const HERO = HERO_LOOKS[0];

/** Two rows for the moving wall of styles under the hero, from twelve categories. */
export const WALL_ROWS = [
  ['gradients/fluid-gradient', 'liquid/liquid-chrome', 'retro/synthwave', 'geometry/klein-bottle', 'nature/nebula-art', 'futuristic/claymorphism', 'gradients/holographic-gradient', 'generative/voronoi-art', 'light/neon-glow', 'liquid/lava-lamp', 'optical/hypnotic-patterns', 'futuristic/inflatable-3d-objects', 'gradients/aurora-gradient', 'retro/memphis-design', 'generative/reaction-diffusion', 'directions/cyberpunk'],
  ['gradients/grainy-gradient', 'futuristic/iridescent-objects', 'liquid/oil-slick', 'waves/flowing-ribbons', 'geometry/polyhedrons', 'light/volumetric-light', 'retro/vaporwave', 'generative/fractal-art', 'optical/kinetic-art', 'gradients/glass-gradient', 'futuristic/3d-metaballs', 'nature/aurora-borealis', 'type/chrome-typography', 'liquid/liquid-art', 'directions/minimalist-luxury', 'geometry/mobius-strips'],
];

export interface Mood {
  key: string;
  title: string;
  note: string;
  /** First is shown large; the rest are alternatives. */
  ids: string[];
}

export const MOODS: Mood[] = [
  {
    key: 'calm',
    title: 'Calm',
    note: 'Soft, slow colour. Easy to read over.',
    ids: ['gradients/pastel-gradient', 'gradients/mesh-gradient', 'gradients/fluid-gradient', 'gradients/blurred-gradient'],
  },
  {
    key: 'editorial',
    title: 'Editorial',
    note: 'Grain and noise, like print.',
    ids: ['gradients/grainy-gradient', 'gradients/noise-gradient', 'gradients/atmospheric-gradient', 'waves/topographic-lines'],
  },
  {
    key: 'bold',
    title: 'Bold',
    note: 'Chrome, foil and neon.',
    ids: ['liquid/liquid-chrome', 'gradients/neon-gradient', 'gradients/holographic-gradient', 'light/neon-glow'],
  },
  {
    key: 'glass',
    title: 'Glass & metal',
    note: 'Frosted glass, gold and liquid metal.',
    ids: ['gradients/glass-gradient', 'futuristic/glassmorphism', 'gradients/metallic-gradient', 'liquid/liquid-metal'],
  },
  {
    key: 'playful',
    title: 'Playful',
    note: 'Blobs and lava lamps. Some follow the pointer.',
    ids: ['liquid/lava-lamp', 'liquid/blob-animation', 'liquid/metaballs', 'retro/memphis-design'],
  },
  {
    key: 'night',
    title: 'Night sky',
    note: 'Aurora, stars and nebulae.',
    ids: ['nature/aurora-borealis', 'nature/nebula-art', 'light/volumetric-light', 'nature/star-fields'],
  },
  {
    key: 'retro',
    title: 'Retro',
    note: 'Synthwave, vaporwave, Y2K and old screens.',
    ids: ['retro/synthwave', 'retro/vaporwave', 'retro/y2k-aesthetic', 'retro/crt-aesthetic'],
  },
  {
    key: 'lines',
    title: 'Lines & data',
    note: 'Contours, ribbons and flow fields.',
    ids: ['waves/flowing-ribbons', 'waves/topographic-lines', 'particles/flow-fields', 'waves/sine-waves'],
  },
];

/** Quick picks in the playground. */
export const PLAYGROUND_PICKS = [
  'gradients/fluid-gradient',
  'gradients/mesh-gradient',
  'gradients/aurora-gradient',
  'liquid/lava-lamp',
  'gradients/grainy-gradient',
  'waves/flowing-ribbons',
];
