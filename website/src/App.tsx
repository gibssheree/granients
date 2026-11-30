import { Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import { RouterProvider, useRouter } from './lib/router';
import { Footer, Header } from './components/Chrome';
import { HoverLiveProvider } from './components/HoverLive';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Docs, License, PlaygroundPage, Privacy, StyleDetail, Styles, Terms } from './pages/routes';
import { gsap, prefersReducedMotion, refreshSoon, startSmoothScroll } from './lib/motion';

function Routes() {
  const { path } = useRouter();
  if (path === '/') return <Home />;
  if (path === '/styles') return <Styles />;
  if (path === '/docs') return <Docs />;
  if (path === '/playground') return <PlaygroundPage />;
  if (path === '/privacy') return <Privacy />;
  if (path === '/terms') return <Terms />;
  if (path === '/license') return <License />;
  const m = path.match(/^\/styles\/([a-z0-9-]+\/[a-z0-9-]+)$/);
  if (m) return <StyleDetail id={m[1]} key={m[1]} />;
  // A category's own page; Styles shows "not found" for a name that is not a category.
  const c = path.match(/^\/styles\/([a-z0-9-]+)$/);
  if (c) return <Styles category={c[1]} />;
  return <NotFound />;
}

/** The page fades up on each navigation; scroll triggers are re-measured as content settles. */
function Main() {
  const { path } = useRouter();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!main.current || prefersReducedMotion()) return;
    gsap.fromTo(main.current, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.7, ease: 'power3.out', clearProps: 'transform,opacity' });
  }, [path]);

  // Lazy sections and images change the page height; keep ScrollTrigger's measurements true.
  useEffect(() => {
    if (!main.current) return;
    let last = 0;
    const ro = new ResizeObserver(([r]) => {
      const h = Math.round(r.contentRect.height);
      if (Math.abs(h - last) > 2) {
        last = h;
        refreshSoon(150);
      }
    });
    ro.observe(main.current);
    document.fonts?.ready.then(() => refreshSoon());
    return () => ro.disconnect();
  }, []);

  return (
    <main id="main" ref={main} tabIndex={-1} className="outline-none">
      <Suspense fallback={<div className="min-h-screen" />}>
        <Routes />
      </Suspense>
    </main>
  );
}

/** `url` is given when the build renders a page to HTML; in the browser the router reads the address. */
export function App({ url }: { url?: string }) {
  useEffect(() => startSmoothScroll(), []);
  // The page's HTML was on screen before this code ran; elements that animate in on load were held
  // back meanwhile (see `booting` in index.html). Layout effects run children first, so by now their
  // animations have set their starting state, and they can be shown before the next paint.
  useLayoutEffect(() => document.documentElement.classList.remove('booting'), []);
  return (
    <RouterProvider initial={url}>
      <HoverLiveProvider>
        <Header />
        <Main />
        <Footer />
      </HoverLiveProvider>
    </RouterProvider>
  );
}
