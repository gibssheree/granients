import { lazy, useState, type ComponentType } from 'react';

// The pages beyond the home page are separate chunks, loaded when first visited. The build renders
// every page to HTML (see entry-server.tsx), and the browser loads the first page's chunk before it
// takes over from that HTML (see main.tsx), so the content never blinks out while code arrives.

const loaders = {
  styles: () => import('./Styles'),
  detail: () => import('./StyleDetail'),
  docs: () => import('./Docs'),
  playground: () => import('./PlaygroundPage'),
  legal: () => import('./Legal'),
};
type PageKey = keyof typeof loaders;
type Modules = { [K in PageKey]: Awaited<ReturnType<(typeof loaders)[K]>> };

const loaded: Partial<Modules> = {};

async function load<K extends PageKey>(key: K): Promise<Modules[K]> {
  const mod = (await loaders[key]()) as Modules[K];
  loaded[key] = mod;
  return mod;
}

/** The chunk a path needs, if any (the home page and "not found" are in the main bundle). */
export function pageKeyFor(path: string): PageKey | undefined {
  if (path === '/styles' || /^\/styles\/[a-z0-9-]+$/.test(path)) return 'styles';
  if (/^\/styles\/[a-z0-9-]+\/[a-z0-9-]+$/.test(path)) return 'detail';
  if (path === '/docs') return 'docs';
  if (path === '/playground') return 'playground';
  if (path === '/privacy' || path === '/terms' || path === '/license') return 'legal';
  return undefined;
}

/** Load a page's chunk ahead of rendering it. */
export async function preloadPage(path: string): Promise<void> {
  const key = pageKeyFor(path);
  if (key && !loaded[key]) await load(key);
}

/** Load every page (for rendering them all at build time). */
export async function preloadAll(): Promise<void> {
  await Promise.all((Object.keys(loaders) as PageKey[]).map((k) => load(k)));
}

/**
 * A page component: rendered directly when its chunk is already loaded, lazily otherwise. The
 * choice is made once per mount, so a page never swaps component types (and remounts) mid-visit.
 */
function page<K extends PageKey, P extends object>(key: K, pick: (m: Modules[K]) => ComponentType<P>): ComponentType<P> {
  const Lazy = lazy(() => load(key).then((m) => ({ default: pick(m) })));
  return function Page(props: P) {
    const [ready] = useState(() => loaded[key]);
    const Direct = ready ? pick(ready as Modules[K]) : null;
    return Direct ? <Direct {...props} /> : <Lazy {...props} />;
  };
}

export const Styles = page('styles', (m) => m.Styles);
export const StyleDetail = page('detail', (m) => m.StyleDetail);
export const Docs = page('docs', (m) => m.Docs);
export const PlaygroundPage = page('playground', (m) => m.PlaygroundPage);
export const Privacy = page('legal', (m) => m.Privacy);
export const Terms = page('legal', (m) => m.Terms);
export const License = page('legal', (m) => m.License);
