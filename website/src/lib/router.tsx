import { createContext, useCallback, useContext, useEffect, useMemo, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';
import { scrollTo } from './motion';

interface Location {
  path: string;
  search: string;
  hash: string;
}

interface Router extends Location {
  navigate(to: string, options?: { replace?: boolean; scroll?: boolean }): void;
}

const parse = (url: { pathname: string; search: string; hash: string }): Location => ({ path: url.pathname.replace(/\/+$/, '') || '/', search: url.search, hash: url.hash });
const read = (): Location => parse(location);

const RouterContext = createContext<Router | null>(null);

/** Scroll to the element a hash names, waiting briefly for lazily loaded pages to render it. */
function scrollToHash(hash: string, immediate = false) {
  if (!hash) return scrollTo(0, { immediate: true });
  const id = decodeURIComponent(hash.slice(1));
  let tries = 0;
  const attempt = () => {
    const el = document.getElementById(id);
    if (el) setTimeout(() => scrollTo(el, { immediate, offset: -72 }), 60);
    else if (tries++ < 40) setTimeout(attempt, 100);
  };
  attempt();
}

/** A small history router: enough for three pages and no dependency. */
export function RouterProvider({ children, initial }: { children: React.ReactNode; initial?: string }) {
  // `initial` is the page being rendered at build time, where there is no address bar.
  const [loc, setLoc] = useState(() => (initial ? parse(new URL(initial, 'https://granients.art')) : read()));

  useEffect(() => {
    const onPop = () => setLoc(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // On first load, honour a hash once the page has rendered.
  useEffect(() => {
    if (location.hash) scrollToHash(location.hash, true);
  }, []);

  const navigate = useCallback<Router['navigate']>((to, { replace = false, scroll = true } = {}) => {
    const url = new URL(to, location.href);
    if (url.origin !== location.origin) {
      location.href = url.href;
      return;
    }
    const samePage = url.pathname === location.pathname;
    history[replace ? 'replaceState' : 'pushState'](null, '', url);
    setLoc(read());
    if (!scroll) return;
    requestAnimationFrame(() => {
      scrollToHash(url.hash);
      // Move focus to the new page for keyboard and screen reader users.
      if (!samePage && !url.hash) document.getElementById('main')?.focus({ preventScroll: true });
    });
  }, []);

  const value = useMemo(() => ({ ...loc, navigate }), [loc, navigate]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): Router {
  const r = useContext(RouterContext);
  if (!r) throw new Error('useRouter outside RouterProvider');
  return r;
}

export function useSearchParam(name: string): string | null {
  const { search } = useRouter();
  return useMemo(() => new URLSearchParams(search).get(name), [search, name]);
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; replace?: boolean; scroll?: boolean };

export function Link({ href, replace, scroll, onClick, ...rest }: LinkProps) {
  const { navigate } = useRouter();
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target || rest.download !== undefined) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin || /\.(zip|png|jpg|webp)$/.test(url.pathname)) return;
    e.preventDefault();
    navigate(href, { replace, scroll });
  };
  return <a href={href} onClick={handle} {...rest} />;
}
