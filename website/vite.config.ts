import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createServer, defineConfig, type Plugin } from 'vite';
import { categoryMeta, pageMeta, styleMeta, type PageMeta } from './src/lib/meta.ts';
import { faqs } from './src/lib/faq.ts';
import { missingOwnerFields } from './src/lib/owner.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..');
const pkg = resolve(repo, 'packages/granients');
const SKILL_ZIP = 'granients-skill.zip';
const skillZipSource = () => {
  const file = resolve(pkg, SKILL_ZIP);
  return existsSync(file) ? file : null;
};

/** The package's catalogue, read at build time for the counts and the per-style pages. */
interface CatalogueStyle {
  id: string;
  name: string;
  description: string;
  category: string;
  categoryTitle: string;
  kind: string;
}
const catalogue: { styles: CatalogueStyle[]; categories: { key: string; title: string; count: number }[] } = JSON.parse(readFileSync(resolve(pkg, 'dist/styles.json'), 'utf8'));
const { version: VERSION } = JSON.parse(readFileSync(resolve(pkg, 'package.json'), 'utf8')) as { version: string };

/** Where the site lives, for canonical links, absolute share images and the sitemap. Override with SITE_URL. */
const SITE_URL = (process.env.SITE_URL ?? 'https://granients.art').replace(/\/+$/, '');

/**
 * Serves the Claude skill zip straight from the package in dev, and copies it into the build,
 * so the download is always the one the package ships.
 */
function skillZip(): Plugin {
  return {
    name: 'skill-zip',
    configureServer(server) {
      server.middlewares.use(`/${SKILL_ZIP}`, (_req, res) => {
        const file = skillZipSource();
        if (!file) return void res.writeHead(404).end('Run pnpm build:lib first.');
        res.setHeader('content-type', 'application/zip');
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      const file = skillZipSource();
      if (file) this.emitFile({ type: 'asset', fileName: SKILL_ZIP, source: readFileSync(file) });
      else this.warn(`${SKILL_ZIP} is missing; run pnpm build:lib to include it.`);
    },
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * After the build, writes one HTML file per page (home, styles, docs and every style), each with
 * its own title, description and share tags, so search engines and link previews see the right
 * page without running JavaScript, and any static host can serve deep links. Also writes 404.html,
 * robots.txt and, when SITE_URL is set, a sitemap.
 */
function staticPages(): Plugin {
  const absolute = (path: string) => (SITE_URL ? `${SITE_URL}${path}` : path);
  const render = (template: string, route: string, meta: PageMeta, extraHead = '', body = '') => {
    const image = meta.image ?? '/og.jpg';
    const [w, h] = meta.image ? [640, 400] : [1200, 630];
    const head = [
      SITE_URL ? `<link rel="canonical" href="${absolute(route)}" />` : '',
      SITE_URL ? `<meta property="og:url" content="${absolute(route)}" />` : '',
      extraHead,
    ]
      .filter(Boolean)
      .join('\n    ');
    return template
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(meta.title)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(meta.description)}`)
      .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(meta.title)}`)
      .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(meta.description)}`)
      .replace(/(<meta property="og:image" content=")[^"]*/, `$1${absolute(image)}`)
      .replace(/(<meta property="og:image:width" content=")[^"]*/, `$1${w}`)
      .replace(/(<meta property="og:image:height" content=")[^"]*/, `$1${h}`)
      // The page's own content is in the HTML now, so the no-JavaScript note is not needed.
      .replace(/\s*<noscript>[\s\S]*?<\/noscript>/, '')
      .replace('</head>', head ? `    ${head}\n  </head>` : '</head>')
      .replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  };

  return {
    name: 'static-pages',
    apply: 'build',
    async closeBundle() {
      const out = resolve(here, 'dist');
      const template = readFileSync(resolve(out, 'index.html'), 'utf8');
      // Each page's real content goes into its HTML, rendered by the site's own React code
      // (src/entry-server.tsx), so search engines see the text and links without running JavaScript.
      const ssr = await createServer({
        configFile: resolve(here, 'vite.config.ts'),
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: 'custom',
        logLevel: 'error',
      });
      const { render: renderApp } = (await ssr.ssrLoadModule('/src/entry-server.tsx')) as { render(url: string): Promise<string> };
      const pages = pageMeta(catalogue.styles.length, catalogue.categories.length);
      const write = (route: string, html: string) => {
        // `/styles/liquid/lava-lamp` → `styles/liquid/lava-lamp.html`, which static hosts and vite preview serve for the clean URL.
        const file = route === '/' ? resolve(out, 'index.html') : resolve(out, `.${route}.html`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, html);
      };

      // Structured data (schema.org), so search engines know what each page is: the site and the
      // package on the home page, the studio as an app, and a breadcrumb trail on catalogue pages.
      const ld = (...items: object[]) => items.map((o) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`).join('\n    ');
      const crumbs = (trail: [string, string][]) => ({
        '@type': 'BreadcrumbList',
        itemListElement: trail.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absolute(path) })),
      });
      const homeLd = ld(
        { '@type': 'WebSite', name: 'Granients', alternateName: 'granients', url: absolute('/') },
        // Who Granients is: the name, the logo and its other homes, so search engines treat "Granients"
        // as a name rather than a misspelling of "gradients".
        {
          '@type': 'Organization',
          name: 'Granients',
          url: absolute('/'),
          logo: absolute('/icon-512.png'),
          sameAs: ['https://github.com/gibssheree/granients', 'https://www.npmjs.com/package/granients'],
        },
        {
          '@type': 'FAQPage',
          mainEntity: faqs(catalogue.styles.length, catalogue.categories.length).map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
        },
        {
          '@type': 'SoftwareSourceCode',
          name: 'Granients',
          alternateName: 'granients',
          description: pages.home.description,
          programmingLanguage: ['JavaScript', 'TypeScript'],
          runtimePlatform: 'Web browser (WebGL2)',
          codeRepository: 'https://github.com/gibssheree/granients',
          license: 'https://opensource.org/licenses/MIT',
          version: VERSION,
          url: absolute('/'),
        },
        {
          '@type': 'WebApplication',
          name: 'Granients Studio',
          url: absolute('/studio/'),
          applicationCategory: 'DesignApplication',
          operatingSystem: 'Any (web browser with WebGL2)',
          description: 'Design animated gradients and generative backgrounds in the browser, then export video, GIF, images or code.',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        },
      );
      const categoryTitle = new Map(catalogue.categories.map((c) => [c.key, c.title]));
      const routes: [string, PageMeta, string?][] = [
        ['/styles', pages.styles, ld(crumbs([['Home', '/'], ['Styles', '/styles']]))],
        ['/playground', pages.playground],
        ['/docs', pages.docs],
        ['/privacy', pages.privacy],
        ['/terms', pages.terms],
        ['/license', pages.license],
        ...catalogue.categories.map((c): [string, PageMeta, string] => [
          `/styles/${c.key}`,
          categoryMeta(c.key, c.count),
          ld(crumbs([['Home', '/'], ['Styles', '/styles'], [c.title, `/styles/${c.key}`]])),
        ]),
        ...catalogue.styles.map((s): [string, PageMeta, string] => [
          `/styles/${s.id}`,
          styleMeta(s),
          ld(crumbs([['Home', '/'], ['Styles', '/styles'], [categoryTitle.get(s.category) ?? s.categoryTitle, `/styles/${s.category}`], [s.name, `/styles/${s.id}`]])),
        ]),
      ];
      try {
        for (const [route, meta, head] of routes) write(route, render(template, route, meta, head, await renderApp(route)));
        write('/', render(template, '/', pages.home, homeLd, await renderApp('/')));
        writeFileSync(resolve(out, '404.html'), render(template, '/404', pages.notFound, '<meta name="robots" content="noindex" />', await renderApp('/404')));
      } finally {
        await ssr.close();
      }

      writeFileSync(resolve(out, 'robots.txt'), `User-agent: *\nAllow: /\n${SITE_URL ? `\nSitemap: ${SITE_URL}/sitemap.xml\n` : ''}`);
      if (SITE_URL) {
        // Every page, plus the studio (built separately into dist/studio, served at /studio/). Style
        // pages list their preview image, so it can show up in image search.
        const preview = new Map(catalogue.styles.map((s) => [`/styles/${s.id}`, { loc: absolute(styleMeta(s).image!), title: s.name }]));
        const today = new Date().toISOString().slice(0, 10);
        const urls = ['/', ...routes.map(([r]) => r), '/studio/']
          .map((r) => {
            const img = preview.get(r);
            const image = img ? `\n    <image:image><image:loc>${esc(img.loc)}</image:loc></image:image>` : '';
            return `  <url>\n    <loc>${esc(`${SITE_URL}${r}`)}</loc>\n    <lastmod>${today}</lastmod>${image}\n  </url>`;
          })
          .join('\n');
        writeFileSync(
          resolve(out, 'sitemap.xml'),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls}\n</urlset>\n`,
        );
      } else {
        console.warn('[static-pages] SITE_URL is not set: no sitemap, canonical links or absolute share-image URLs. Build with SITE_URL=https://your.domain to add them.');
      }
      const missing = missingOwnerFields();
      if (missing.length) console.warn(`[static-pages] Fill in ${missing.join(', ')} in website/src/lib/owner.ts: the privacy policy and terms show a marked gap until then.`);
      console.log(`[static-pages] wrote ${routes.length + 2} pages`);
    },
  };
}

/**
 * The studio is its own app (the root vite.config.ts). On granients.art it lives at /studio/; in dev,
 * the site's Studio links go to the studio's own dev server (`pnpm dev`).
 */
function studioInDev(): Plugin {
  return {
    name: 'studio-in-dev',
    configureServer(server) {
      server.middlewares.use('/studio', (_req, res) => void res.writeHead(302, { location: 'http://127.0.0.1:5183/' }).end());
    },
  };
}

// The site imports the package exactly as a consumer would (`granients/react`, …),
// pointed at the package's built files.
export default defineConfig({
  root: here,
  publicDir: resolve(here, 'public'),
  // One fixed dependency cache, so a restart never mixes two copies of React.
  cacheDir: resolve(here, 'node_modules/.vite'),
  plugins: [react(), tailwindcss(), skillZip(), staticPages(), studioInDev()],
  define: {
    __STYLE_COUNT__: JSON.stringify(catalogue.styles.length),
    __CATEGORY_COUNT__: JSON.stringify(catalogue.categories.length),
    __VERSION__: JSON.stringify(VERSION),
  },
  resolve: {
    alias: [
      { find: /^granients$/, replacement: resolve(pkg, 'dist/index.js') },
      { find: /^granients\/element$/, replacement: resolve(pkg, 'dist/element.js') },
      { find: /^granients\/react$/, replacement: resolve(pkg, 'dist/react.js') },
      { find: /^granients\/styles$/, replacement: resolve(pkg, 'dist/styles.js') },
      { find: /^granients\/styles\.json$/, replacement: resolve(pkg, 'dist/styles.json') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  server: {
    port: 5191,
    strictPort: true,
    host: '127.0.0.1',
    fs: { allow: [repo] },
  },
  preview: { port: 5191, host: '127.0.0.1' },
  build: {
    outDir: resolve(here, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    // The largest chunk is Three.js, which the package loads only for its 3D styles.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      // The thumbnail generator in scripts/ is a dev tool, not part of the site.
      input: resolve(here, 'index.html'),
    },
  },
});
