# Granients website

The website for the `granients` package: the home page, a gallery of all 352 styles, a playground,
the docs, and the privacy, terms and license pages.

```bash
pnpm site:dev     # http://127.0.0.1:5191
pnpm site:build   # writes website/dist
```

Motion uses GSAP with ScrollTrigger and Lenis smooth scrolling (in `website/package.json`, installed
into `website/node_modules` with `pnpm install` inside `website/`). The 3D fly-through on the home page
is plain Three.js from the repo root. Everything has a static version for reduced motion.

The site imports the package the way an app would (`granients/react`, `/styles`, …).
`vite.config.ts` points those imports at `packages/granients/dist`, so run
`pnpm build:lib` first if the package has changed. The Claude skill zip is served from the
package folder in dev and copied into the build.

## Before launch

Fill in who runs the site in `src/lib/owner.ts` (name, contact email and governing law). The privacy
policy and terms show a highlighted gap until then, and the build prints a reminder. Fonts are served
from `public/fonts`, so the site makes no requests to third parties.

## Build output and search

The build writes a static HTML file for every page (`index.html`, `styles.html`, `docs.html`, `playground.html`, the legal pages and
`styles/<category>/<slug>.html` for all 352 styles), each with its own title, description and share
image, plus `404.html` and `robots.txt`. Any static host serves them at clean URLs, no rewrites needed.

The site lives at https://granients.art, which the build uses for canonical links, absolute
share-image URLs and the sitemap. To build for another address (a preview, say), set `SITE_URL`:

```bash
SITE_URL=https://preview.example.com pnpm site:build
```

## Loading

The first load is React and the page shell, about 78 kB gzipped. The package core (about 107 kB)
and the style catalogue (about 35 kB) load in parallel without blocking the first paint, while the
hero shows its still. The styles, style and docs pages load on first visit.

## Images

Every thumbnail and still in `public/` is rendered by the package's own `snapshot()`:

```bash
node website/scripts/render-server.mjs
```

Then open one of these in a browser:

- `http://127.0.0.1:5192/?job=thumbs` writes `public/styles/<category>-<slug>.webp` (640×400) for every style.
  Add `&only=<category>` for one category.
- `http://127.0.0.1:5192/?job=stills` writes the hero looks, section bands and swatches in `public/stills/`, and the showcase pictures in `public/show/`.
- `http://127.0.0.1:5192/?job=og` writes the social card, `public/og.jpg`.
- `http://127.0.0.1:5192/sheet?only=gradients,liquid` shows a contact sheet to check them.

## Live gradients on a page

Each live gradient is one WebGL context, so the site keeps to a few. The home page has three
(hero, playground, mood preview), the shared hover canvas, and one Three.js canvas for the
fly-through. The hero stops drawing once it has flown away, and the fly-through draws only while it
is on screen. The showcase rail, the bands and the code window move with CSS and GSAP on still images. The gallery
uses still thumbnails, and that one shared canvas moves into whichever card is hovered or focused.
