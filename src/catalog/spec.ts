/**
 * The full creative library from the product spec: 377 named styles in 17 categories.
 * This list is frozen. An item appears in the app only once a pack provides a working
 * entry for its id; the library shows built / total so nothing is hidden.
 */

export interface CatalogCategory {
  /** Folder name under `src/packs/` and id prefix. */
  key: string;
  letter: string;
  title: string;
  /**
   * `generators` draw pictures. `behaviours` attach motion or interaction to a layer.
   * `directions` build a whole multi-layer composition in a style.
   */
  kind: 'generators' | 'behaviours' | 'directions';
  items: string[];
}

export const CATEGORIES: CatalogCategory[] = [
  {
    key: 'gradients',
    letter: 'A',
    title: 'Gradient Styles',
    kind: 'generators',
    items: [
      'Mesh Gradient', 'Aurora Gradient', 'Linear Gradient', 'Radial Gradient', 'Conic Gradient',
      'Noise Gradient', 'Grainy Gradient', 'Animated Gradient', 'Fluid Gradient', 'Iridescent Gradient',
      'Holographic Gradient', 'Duotone Gradient', 'Multicolor Gradient', 'Sunset Gradient', 'Neon Gradient',
      'Pastel Gradient', 'Metallic Gradient', 'Glass Gradient', 'Liquid Gradient', 'Atmospheric Gradient',
      'Blurred Gradient', 'Displacement Gradient', 'Spectral Gradient', 'Perlin Noise Gradient', 'Fractal Gradient',
    ],
  },
  {
    key: 'liquid',
    letter: 'B',
    title: 'Liquid & Organic',
    kind: 'generators',
    items: [
      'Liquid Art', 'Liquid Chrome', 'Liquid Metal', 'Fluid Simulation', 'Metaballs',
      'Blob Animation', 'Organic Shapes', 'Morphing Shapes', 'Melting Effects', 'Gooey Effects',
      'Liquid Distortion', 'Water Ripples', 'Fluid Dynamics', 'Marble Texture', 'Ink in Water',
      'Oil Slick', 'Smoke Simulation', 'Lava Lamp', 'Soft Body Simulation', 'Organic Morphing',
    ],
  },
  {
    key: 'generative',
    letter: 'C',
    title: 'Generative Art',
    kind: 'generators',
    items: [
      'Generative Geometry', 'Generative Typography', 'Generative Patterns', 'Generative Landscapes',
      'Generative Gradients', 'Generative Particles', 'Generative Noise', 'Generative Architecture',
      'Generative Sculptures', 'Algorithmic Art', 'Procedural Art', 'Randomized Compositions',
      'Cellular Automata', 'L-System Art', 'Recursive Geometry', 'Voronoi Art', 'Delaunay Triangulation',
      'Reaction-Diffusion', 'Fractal Art', 'Parametric Design', 'Mathematical Art', 'Computational Design',
    ],
  },
  {
    key: 'particles',
    letter: 'D',
    title: 'Particle & Motion Effects',
    kind: 'generators',
    items: [
      'Particle Systems', 'Particle Trails', 'Particle Explosion', 'Particle Networks', 'Particle Fields',
      'Floating Particles', 'Magnetic Particles', 'Interactive Particles', 'Firefly Particles', 'Dust Particles',
      'Wave Particles', 'Flow Fields', 'Vector Fields', 'Curl Noise', 'Particle Morphing',
      'Particle Repulsion', 'Particle Attraction', 'Particle Vortex', 'Particle Swarm', 'Spring Physics Animation',
    ],
  },
  {
    key: 'geometry',
    letter: 'E',
    title: 'Abstract Geometry',
    kind: 'generators',
    items: [
      '3D Geometric Shapes', 'Parametric Geometry', 'Wireframe Geometry', 'Isometric Geometry', 'Abstract Cubes',
      'Geometric Sculptures', 'Möbius Strips', 'Torus Geometry', 'Klein Bottle', 'Polyhedrons',
      'Voronoi Structures', 'Tessellation', 'Recursive Patterns', 'Optical Geometry', 'Impossible Geometry',
      'Abstract Spheres', 'Geometric Grids', 'Parametric Waves', 'Twisted Geometry', 'Kinetic Geometry',
    ],
  },
  {
    key: 'textures',
    letter: 'F',
    title: 'Texture & Surface Effects',
    kind: 'generators',
    items: [
      'Film Grain', 'Noise Texture', 'Paper Texture', 'Concrete Texture', 'Grain Overlay',
      'Halftone Texture', 'Dithering', 'Crosshatching', 'Risograph Texture', 'Screenprint Texture',
      'Photocopy Texture', 'Glitch Texture', 'Displacement Maps', 'Bump Mapping', 'Normal Mapping',
      'Rough Surface', 'Metallic Texture', 'Glass Texture', 'Frosted Glass', 'Liquid Texture',
      'Crumpled Paper', 'Wrinkled Surface', 'Chromatic Aberration', 'Scanline Texture', 'Noise Displacement',
    ],
  },
  {
    key: 'optical',
    letter: 'G',
    title: 'Optical & Experimental',
    kind: 'generators',
    items: [
      'Moiré Patterns', 'Op Art', 'Optical Illusions', 'Anamorphic Art', 'Kinetic Art',
      'Hypnotic Patterns', 'Interference Patterns', 'Wave Interference', 'Geometric Illusions', 'Optical Distortion',
      'Lenticular Effects', 'Kaleidoscope Patterns', 'Repeating Patterns', 'Mirrored Symmetry', 'Radial Symmetry',
      'Impossible Objects', 'Chromatic Refraction', 'Light Refraction', 'Polarization Patterns', 'Abstract Light Fields',
    ],
  },
  {
    key: 'futuristic',
    letter: 'H',
    title: '3D & Futuristic',
    kind: 'generators',
    items: [
      'Liquid Chrome', 'Holographic Objects', 'Iridescent Objects', 'Glassmorphism', 'Claymorphism',
      'Soft 3D', 'Abstract 3D Sculptures', 'Raymarching', 'Ray Tracing', 'SDF Modeling',
      'Volumetric Lighting', 'Neon 3D', 'Wireframe 3D', 'Low-Poly 3D', 'Voxel Art',
      '3D Fractals', '3D Metaballs', '3D Terrain', '3D Displacement', 'Abstract 3D Environments',
      'Chrome Typography', 'Inflatable 3D Objects', 'Translucent 3D', 'Iridescent Reflections', 'Procedural Materials',
    ],
  },
  {
    key: 'light',
    letter: 'I',
    title: 'Light & Atmosphere',
    kind: 'generators',
    items: [
      'Volumetric Light', 'God Rays', 'Light Leaks', 'Lens Flares', 'Glow Effects',
      'Neon Glow', 'Bloom', 'Light Beams', 'Light Streaks', 'Aurora Lights',
      'Soft Shadows', 'Ambient Occlusion', 'Caustics', 'Refraction', 'Reflection',
      'Atmospheric Fog', 'Volumetric Fog', 'Light Scattering', 'Glowing Orbs', 'Plasma Effects',
    ],
  },
  {
    key: 'waves',
    letter: 'J',
    title: 'Waves & Topographic',
    kind: 'generators',
    items: [
      'Topographic Lines', 'Contour Lines', 'Wave Fields', 'Sine Waves', 'Perlin Noise Waves',
      '3D Wave Grids', 'Liquid Waves', 'Ocean Waves', 'Radial Waves', 'Distorted Grids',
      'Interference Waves', 'Oscillating Lines', 'Flowing Ribbons', 'Parametric Waves', 'Wave Interference',
      'Terrain Mapping', 'Isoline Patterns', 'Elevation Maps', 'Animated Contours', 'Organic Line Fields',
    ],
  },
  {
    key: 'retro',
    letter: 'K',
    title: 'Retro & Vintage',
    kind: 'generators',
    items: [
      'Vaporwave', 'Synthwave', 'Retrowave', 'Y2K Aesthetic', 'Memphis Design',
      'Psychedelic Art', 'Retro Futurism', '80s Graphic Design', '90s Graphic Design', 'Bauhaus',
      'Swiss International Style', 'Art Deco', 'Art Nouveau', 'Brutalism', 'Neo-Brutalism',
      'Grunge Design', 'Punk Graphics', 'Vintage Print', 'Retro Halftone', 'Analog Glitch',
      'Risograph Design', 'Acid Graphics', 'Cyberdelic Art', 'Pixel Art', 'CRT Aesthetic',
    ],
  },
  {
    key: 'type',
    letter: 'L',
    title: 'Typography',
    kind: 'generators',
    items: [
      'Kinetic Typography', 'Liquid Typography', '3D Typography', 'Chrome Typography', 'Variable Typography',
      'Animated Typography', 'Distorted Typography', 'Experimental Typography', 'Typography Morphing', 'Particle Typography',
      'Outline Typography', 'Extruded Typography', 'Glitch Typography', 'Oversized Typography', 'Modular Typography',
      'Parametric Typography', 'Typography Masking', 'Typography Displacement', 'Motion Type', 'Responsive Typography',
    ],
  },
  {
    key: 'glitch',
    letter: 'M',
    title: 'Distortion & Glitch',
    kind: 'generators',
    items: [
      'Digital Glitch', 'RGB Split', 'Chromatic Aberration', 'Pixel Sorting', 'Datamoshing',
      'Displacement Distortion', 'Wave Distortion', 'VHS Effects', 'CRT Effects', 'Digital Noise',
      'Scanline Distortion', 'Pixelation', 'Digital Corruption', 'Signal Interference', 'Image Fragmentation',
      'Feedback Loops', 'Kaleidoscope Distortion', 'Liquify Distortion', 'Thermal Mapping', 'RGB Displacement',
    ],
  },
  {
    key: 'nature',
    letter: 'N',
    title: 'Nature-Inspired',
    kind: 'generators',
    items: [
      'Cloud Simulation', 'Smoke Simulation', 'Fire Simulation', 'Water Simulation', 'Ocean Caustics',
      'Lightning Effects', 'Aurora Borealis', 'Galaxy Simulation', 'Nebula Art', 'Star Fields',
      'Planetary Systems', 'Cellular Patterns', 'Branching Structures', 'Coral Patterns', 'Biomorphic Forms',
      'Crystal Structures', 'Mineral Textures', 'Fractal Plants', 'Organic Growth', 'Natural Erosion',
    ],
  },
  {
    key: 'shaders',
    letter: 'O',
    title: 'Shader Effects',
    kind: 'generators',
    items: [
      'GLSL Shaders', 'Fragment Shaders', 'Vertex Shaders', 'Raymarching Shaders', 'SDF Shaders',
      'Noise Shaders', 'Voronoi Shaders', 'Fractal Shaders', 'Fluid Shaders', 'Plasma Shaders',
      'Distortion Shaders', 'Gradient Shaders', 'Halftone Shaders', 'Dithering Shaders', 'Holographic Shaders',
      'Glass Shaders', 'Liquid Shaders', 'Fire Shaders', 'Water Shaders', 'Procedural Texture Shaders',
      'Reaction-Diffusion Shaders', 'Kaleidoscope Shaders', 'Metaball Shaders', 'Chromatic Shaders', 'Feedback Shaders',
    ],
  },
  {
    key: 'motion',
    letter: 'P',
    title: 'Motion & Interaction',
    kind: 'behaviours',
    items: [
      'Mouse Following', 'Mouse Parallax', 'Cursor Repulsion', 'Cursor Attraction', 'Scroll-Based Animation',
      'Scroll Parallax', 'Infinite Loop Animation', 'Morphing Transitions', 'Physics-Based Motion', 'Spring Animation',
      'Elastic Motion', 'Magnetic Interaction', 'Hover Distortion', 'Click-Triggered Effects', 'Drag-Based Manipulation',
      'Real-Time Color Changing', 'Audio Reactive Visuals', 'Time-Based Animation', 'Randomized Motion', 'Interactive Distortion',
      '3D Camera Movement', 'Scroll-Driven Morphing', 'Fluid Cursor Effects', 'Particle Interaction', 'Procedural Animation',
    ],
  },
  {
    key: 'directions',
    letter: 'Q',
    title: 'Art Directions',
    kind: 'directions',
    items: [
      'Minimalism', 'Swiss Design', 'International Typographic Style', 'Neo-Brutalism', 'Minimalist Luxury',
      'Futurism', 'Cyberpunk', 'Solarpunk', 'Vaporwave', 'Synthwave',
      'Y2K', 'Memphis', 'Bauhaus', 'Constructivism', 'Deconstructivism',
      'Maximalism', 'Psychedelic', 'Organic Modernism', 'Digital Surrealism', 'Abstract Expressionism',
      'Geometric Abstraction', 'Op Art', 'Postmodernism', 'Editorial Design', 'Experimental Digital Art',
    ],
  },
];

export interface CatalogItem {
  /** `<category key>/<slug>`, for example `gradients/mesh-gradient`. */
  id: string;
  name: string;
  category: string;
}

export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const catalogId = (categoryKey: string, name: string) => `${categoryKey}/${slugify(name)}`;

export const CATALOG: CatalogItem[] = CATEGORIES.flatMap((cat) =>
  cat.items.map((name) => ({ id: catalogId(cat.key, name), name, category: cat.key })),
);

export const CATALOG_BY_ID = new Map(CATALOG.map((item) => [item.id, item]));
export const CATEGORY_BY_KEY = new Map(CATEGORIES.map((cat) => [cat.key, cat]));
