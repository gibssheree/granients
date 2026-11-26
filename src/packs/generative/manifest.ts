import type { Entry } from '@/engine/types';

const gen = (id: string, generator: string, description: string, extra: Partial<Entry> = {}): Entry => ({
  id: `generative/${id}`,
  fidelity: 'native',
  role: 'generator',
  animated: true,
  description,
  layers: [{ generator }],
  ...extra,
});

export const entries: Entry[] = [
  gen(
    'generative-geometry',
    'generative.geometry',
    'A modular grid of tiles, each holding a quarter disc, half disc, ring, leaf or stripes in two colours, with some tiles merged into larger ones. Tiles turn a quarter at a time. Every seed is a new layout. Exports as SVG.',
  ),
  gen(
    'generative-typography',
    'generative.typography',
    'A grid of letters from one word, set by rule: a wave runs through the grid making each letter thinner or bolder, and the letters on its crest take the palette colours. Exports as SVG.',
  ),
  gen(
    'generative-patterns',
    'generative.patterns',
    'Islamic star patterns grown by Hankin’s method from a tiling of octagons, hexagons, triangles or squares, drawn as straps over coloured stars and petals. The contact angle breathes, so the stars sharpen and soften. Exports as SVG.',
  ),
  gen(
    'generative-landscapes',
    'generative.landscape',
    'Ranges of mountains one behind another, hazier with distance, under a banded sky with a low sun. Choose sharp peaks, rolling hills or mesas; the near ranges drift past the far ones. Exports as SVG.',
  ),
  gen(
    'generative-gradients',
    'generative.slicedGradient',
    'A posterised gradient cut into strips of seeded widths, each shifted against its neighbours and slowly sliding, with a soft shadow along every cut like strips of printed paper.',
  ),
  gen(
    'generative-particles',
    'generative.physarum',
    'A slime-mould painting: thousands of agents follow and lay scent trails, gathering into a branching network of veins. Their paths are painted and never fade, and up to three species keep apart.',
  ),
  gen(
    'generative-noise',
    'generative.noisePrint',
    'Three kinds of noise printed as three inks on paper: warped fractal noise as flat shapes with a halftone edge, ridged noise as wiry veins and cellular noise as spots, overprinting slightly out of register.',
  ),
  gen(
    'generative-architecture',
    'generative.architecture',
    'An isometric city grown from seeded rules: towers with setbacks, slabs, stepped blocks, cantilevered brutalist forms and small plazas, rising toward a centre. Window bands light up and go dark. Exports as SVG.',
  ),
  gen(
    'generative-sculptures',
    'generative.sculpture',
    'A small family of totems built by seeded rules on a plinth in a soft studio: each a stack of slabs, discs, rings, capsules and blocks on a solid base under a crown. The group turns slowly; some parts counter-turn.',
  ),
  gen(
    'algorithmic-art',
    'generative.molnar',
    'Plotter drawings after Vera Molnár: a grid of nested squares sliding from order into disorder by a rule, or a field of short strokes with gaps torn into it. Thin pen lines on paper that tremble slowly. Exports as SVG.',
  ),
  gen(
    'procedural-art',
    'generative.tartan',
    'Procedural weaving: the seed writes a tartan sett, which is woven thread by thread in twill, plain or herringbone, so the colours mix into the diagonal ribs of real cloth. The cloth drifts under a slow sheen.',
  ),
  gen(
    'randomized-compositions',
    'generative.composition',
    'Bold shapes arranged by chance in the manner of Kandinsky and the Bauhaus: a dominant circle with halos on a third of the sheet, bars, triangles, fine lines, a chequered patch and dots, all swaying gently. Exports as SVG.',
  ),
  gen(
    'cellular-automata',
    'generative.automata',
    'Cellular automata on a crisp pixel grid from a seeded start: cyclic rules that grow diamond spirals and swirls out of noise, the Game of Life with fading trails, or Brian’s Brain with streams of gliders.',
  ),
  gen(
    'l-system-art',
    'generative.lsystem',
    'Curves grown from L-system rules and drawn by a turtle: the dragon, Hilbert, Gosper, Koch, Sierpiński arrowhead, Lévy and terdragon curves, with colour flowing along the path. A slight bend curls them. Exports as SVG.',
  ),
  gen(
    'recursive-geometry',
    'generative.subdivision',
    'Rectangles cut in two again and again into a Mondrian-like grid whose lines slide gently, or a quadtree of squares that splits where a moving field asks for detail, each holding a disc. Exports as SVG.',
  ),
  gen(
    'voronoi-art',
    'generative.voronoi',
    'A stained-glass window from a relaxed Voronoi diagram: coloured panes set in dark lead, with light shimmering through as the panes shift. Exports as SVG.',
  ),
  gen(
    'delaunay-triangulation',
    'generative.delaunay',
    'Low-poly art from a Delaunay triangulation: each triangle takes the gradient colour at its centre and is shaded as a facet catching the light. The points wander, so the facets flex. Exports as SVG.',
  ),
  gen(
    'reaction-diffusion',
    'generative.reaction',
    'Gray–Scott reaction–diffusion grown from seeded drops into coral, mazes, dividing spots, worms or holes, shown through the palette with soft relief lighting.',
  ),
  gen(
    'fractal-art',
    'generative.fractal',
    'Julia sets with smooth colouring and an orbit-trap glow, the constant travelling once round the edge of the Mandelbrot set so the shape keeps changing and loops exactly. Also turns slowly through seeded spots of the Mandelbrot set.',
  ),
  gen(
    'parametric-design',
    'generative.superformula',
    'Families of superformula curves: dozens of nested shapes morphing from one form to another and twisting as they go, stacked as coloured layers or drawn as fine lines, or a specimen sheet of related forms. Exports as SVG.',
  ),
  gen(
    'mathematical-art',
    'generative.domainColoring',
    'Domain colouring of a complex function built from seeded zeros and poles: colour wheels spin round each point, rings mark the size of the value and angle lines stream between them as the points orbit.',
  ),
  gen(
    'computational-design',
    'generative.packing',
    'Circle packing built constructively: thousands of seeded candidates each grow into the largest circle that still fits. Large circles become targets, middling ones turning two-tone discs, small ones dots. Exports as SVG.',
  ),
];
