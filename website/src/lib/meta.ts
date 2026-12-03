// Page titles and descriptions. Used in the browser (on navigation) and by the build, which writes
// a static HTML file for every page with these in its <head>. No browser APIs here.

export interface PageMeta {
  title: string;
  description: string;
  image?: string;
}

const NAME = 'Granients';

export function pageMeta(styles: number, categories: number) {
  return {
    home: {
      title: `${NAME} · Free animated gradient backgrounds for websites`,
      description: `Granients is a free library of ${styles} animated gradient backgrounds for websites: mesh, aurora, grainy, liquid, glass and more. Add one with an HTML tag or React.`,
    },
    styles: {
      title: `${styles} animated gradient backgrounds · ${NAME}`,
      description: `Browse ${styles} free animated backgrounds in ${categories} categories: mesh and aurora gradients, liquid, grain, glass, particles, 3D and retro. Preview live, copy the code.`,
    },
    playground: {
      title: `Gradient generator: try every style live · ${NAME}`,
      description: `Pick any of ${styles} animated gradients, set your own colours and copy the code for HTML or React. Free, in your browser.`,
    },
    docs: {
      title: `Docs: animated gradients in HTML and React · ${NAME}`,
      description: 'Install Granients and add an animated gradient background with one HTML tag or a React component. Colours, speed, options, snapshots, performance and the Claude skill.',
    },
    privacy: {
      title: `Privacy policy · ${NAME}`,
      description: 'No cookies, no analytics, no tracking. What the server logs, and the rights you have.',
    },
    terms: {
      title: `Terms of use · ${NAME}`,
      description: 'The terms for using this website. The package itself is under the MIT License.',
    },
    license: {
      title: `License · ${NAME}`,
      description: 'Granients is open source under the MIT License, free for personal and commercial use.',
    },
    notFound: {
      title: `Not found · ${NAME}`,
      description: 'There is no page here.',
    },
  } satisfies Record<string, PageMeta>;
}

export function styleMeta(s: { id: string; name: string; description: string; kind?: string }): PageMeta {
  // Effects (grain, glitch, …) sit on top of other styles; everything else is a background.
  const what = s.kind === 'effect' ? 'effect' : 'background';
  return {
    title: `${s.name} · Free animated ${what} · ${NAME}`,
    description: `${s.description} Free for any website: one HTML tag or a React component, in your own colours.`,
    image: `/styles/${s.id.replace('/', '-')}.webp`,
  };
}

/**
 * Each category's own page (/styles/liquid, …): the words people search for, a heading and a short
 * introduction. Keyed by the catalogue's category keys.
 */
export const CATEGORY_SEO: Record<string, { heading: string; title: string; intro: string }> = {
  gradients: {
    heading: 'Gradient backgrounds.',
    title: 'Animated gradient backgrounds for websites',
    intro: 'Mesh, aurora, grainy, holographic, iridescent and pastel gradients that move. Free for any website: one HTML tag or a React component, in your colours.',
  },
  liquid: {
    heading: 'Liquid backgrounds.',
    title: 'Liquid and fluid backgrounds for websites',
    intro: 'Liquid chrome, lava lamps, metaballs, marble, ink in water and fluid simulations, drawn live in the browser. Free to use on any site.',
  },
  generative: {
    heading: 'Generative art.',
    title: 'Generative art backgrounds for websites',
    intro: 'Flow fields, Voronoi, reaction-diffusion, fractals, L-systems and other algorithmic art, animated live. Free for any website.',
  },
  particles: {
    heading: 'Particle backgrounds.',
    title: 'Particle backgrounds and effects for websites',
    intro: 'Particle networks, fireflies, dust, flow fields, vortexes and swarms, some of them following the pointer. Free to add to any site.',
  },
  geometry: {
    heading: 'Geometric backgrounds.',
    title: 'Abstract 3D geometric backgrounds',
    intro: 'Wireframes, polyhedrons, tori, Möbius strips, tessellations and impossible shapes, animated live. Free for any website.',
  },
  textures: {
    heading: 'Texture effects.',
    title: 'Grain, noise and paper texture effects',
    intro: 'Film grain, noise, paper, halftone, risograph, frosted glass and scanlines, as backgrounds or laid over other styles. Free for any website.',
  },
  optical: {
    heading: 'Optical art.',
    title: 'Op art and optical illusion backgrounds',
    intro: 'Moiré, op art, kaleidoscopes, interference patterns and hypnotic illusions, animated live. Free for any website.',
  },
  futuristic: {
    heading: '3D backgrounds.',
    title: '3D and futuristic backgrounds for websites',
    intro: 'Liquid chrome, glassmorphism, claymorphism, holographic objects, raymarched shapes and voxel art, rendered live with WebGL.',
  },
  light: {
    heading: 'Light and glow.',
    title: 'Light, glow and aurora backgrounds',
    intro: 'God rays, light leaks, lens flares, neon glow, caustics, fog and aurora lights, drawn live. Free for any website.',
  },
  waves: {
    heading: 'Wave backgrounds.',
    title: 'Wave and topographic line backgrounds',
    intro: 'Topographic contours, sine waves, 3D wave grids, flowing ribbons and elevation maps, animated live. Free for any website.',
  },
  retro: {
    heading: 'Retro backgrounds.',
    title: 'Retro, vaporwave and synthwave backgrounds',
    intro: 'Vaporwave, synthwave, Y2K, Memphis, Bauhaus, CRT and risograph looks, animated live. Free to use on any website.',
  },
  type: {
    heading: 'Animated typography.',
    title: 'Animated typography effects for websites',
    intro: 'Kinetic, liquid, chrome, 3D, glitch and particle type that moves, in your own words and colours. Free for any website.',
  },
  glitch: {
    heading: 'Glitch effects.',
    title: 'Glitch and distortion effects for websites',
    intro: 'RGB split, pixel sorting, datamoshing, VHS and CRT effects and other digital distortion, live in the browser. Free for any website.',
  },
  nature: {
    heading: 'Nature backgrounds.',
    title: 'Sky, space and nature backgrounds',
    intro: 'Clouds, fire, water, lightning, aurora borealis, galaxies, nebulae and star fields, simulated live. Free for any website.',
  },
  shaders: {
    heading: 'Shader backgrounds.',
    title: 'GLSL shader backgrounds for websites',
    intro: 'Ready-made fragment shaders: raymarching, SDF, noise, Voronoi, fractal, plasma, water and fire. Use them without writing GLSL.',
  },
  directions: {
    heading: 'Art directions.',
    title: 'Design style backgrounds, from Swiss to cyberpunk',
    intro: 'Whole looks in one style: minimalism, Swiss design, brutalism, cyberpunk, solarpunk, maximalism, editorial and more. Free for any website.',
  },
};

export function categoryMeta(key: string, count: number): PageMeta {
  const seo = CATEGORY_SEO[key];
  return {
    title: `${seo?.title ?? key} · ${NAME}`,
    description: `${count} styles. ${seo?.intro ?? ''}`.trim(),
  };
}
