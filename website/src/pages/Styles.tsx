import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleCard } from '../components/StyleCard';
import { SplitChars } from '../components/Split';
import { Search, Close } from '../components/icons';
import { categories, findStyles, KIND_LABEL, SHORT_TITLES, styles, type StyleInfo } from '../lib/catalogue';
import { CATEGORY_COUNT, STYLE_COUNT } from '../lib/site';
import { Link, useRouter } from '../lib/router';
import { usePageMeta } from '../lib/hooks';
import { gsap, MOTION, ScrollTrigger, useGsap } from '../lib/motion';
import { CATEGORY_SEO, categoryMeta, pageMeta } from '../lib/meta';
import { NotFound } from './NotFound';

type Kind = 'all' | StyleInfo['kind'];
const KINDS: Kind[] = ['all', 'picture', 'scene', 'effect'];
const PAGE = 48;

/** The catalogue at /styles, or one category of it at /styles/<category> (its own page for search engines). */
export function Styles({ category = 'all' }: { category?: string }) {
  if (category !== 'all' && !categories.some((c) => c.key === category)) return <NotFound />;
  return <Catalogue category={category} />;
}

function Catalogue({ category }: { category: string }) {
  const known = categories.find((c) => c.key === category);
  usePageMeta(known ? categoryMeta(known.key, styles.filter((s) => s.category === known.key).length) : pageMeta(STYLE_COUNT, CATEGORY_COUNT).styles);
  const { search, navigate } = useRouter();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const kind = (params.get('kind') as Kind) ?? 'all';
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [limit, setLimit] = useState(PAGE);
  const input = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);

  // Filters live in the URL, so a filtered view can be shared and survives back and forward. The
  // category is part of the path (/styles/liquid); search and kind are query parameters.
  const base = category === 'all' ? '/styles' : `/styles/${category}`;
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(search);
    if (value && value !== 'all') next.set(key, value);
    else next.delete(key);
    const qs = next.toString();
    navigate(`${base}${qs ? `?${qs}` : ''}`, { replace: true, scroll: false });
    setLimit(PAGE);
  };
  const categoryHref = (key: string) => {
    const qs = new URLSearchParams(search);
    qs.delete('category');
    const rest = qs.toString();
    return `${key === 'all' ? '/styles' : `/styles/${key}`}${rest ? `?${rest}` : ''}`;
  };

  // Old links used ?category=liquid; send them to the category's own page.
  useEffect(() => {
    const old = params.get('category');
    if (old) navigate(categoryHref(old), { replace: true, scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // A new category starts again from the first cards.
  useEffect(() => setLimit(PAGE), [category]);

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('q') ?? '') !== query.trim()) setParam('q', query.trim() || null);
    }, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Press / to search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const q = params.get('q') ?? '';
  const matched = useMemo(() => (q ? findStyles(q) : styles), [q]);
  const inKind = useMemo(() => matched.filter((s) => kind === 'all' || s.kind === kind), [matched, kind]);
  const list = useMemo(() => inKind.filter((s) => category === 'all' || s.category === category), [inKind, category]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of inKind) m.set(s.category, (m.get(s.category) ?? 0) + 1);
    return m;
  }, [inKind]);

  const visible = list.slice(0, limit);

  // Cards rise in as they scroll into view.
  useGsap(
    page,
    (mm) => {
      mm.add(MOTION, () => {
        gsap.from('.styles-title .split-char', { yPercent: 110, duration: 1, ease: 'power4.out', stagger: 0.03 });
        ScrollTrigger.batch('.card-in:not([data-seen])', {
          start: 'top 95%',
          onEnter: (els) => {
            els.forEach((el) => el.setAttribute('data-seen', ''));
            gsap.fromTo(els, { y: 40, opacity: 0 }, { y: 0, opacity: 1, stagger: 0.05, duration: 0.8, ease: 'power3.out', overwrite: true });
          },
        });
      });
    },
    [visible.length, q, category, kind],
  );
  const more = useRef<HTMLDivElement>(null);

  // Render more cards well before the end of the grid comes into view (about two screens ahead), so
  // a quick scroll does not reach the footer first and then watch it jump away.
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver((r) => r[0].isIntersecting && setLimit((n) => n + PAGE), { rootMargin: '2400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [list.length, limit]);

  const title = known ? known.title : 'All styles';
  const seo = known ? CATEGORY_SEO[known.key] : undefined;

  return (
    <div ref={page} className="wrap pt-[calc(var(--header)+clamp(48px,8vw,112px))] pb-32">
      <header className="grid-12 gap-y-6">
        <div className="col-span-12 md:col-span-8">
          <p className="label mb-5">{known ? `Catalogue · ${known.title}` : 'Catalogue'}</p>
          <SplitChars key={category} as="h1" text={seo?.heading ?? `${STYLE_COUNT} animated backgrounds.`} className="styles-title display !text-[clamp(3rem,7vw,6.5rem)]" />
        </div>
        <p className="lede muted col-span-12 self-end md:col-span-4">
          {seo ? seo.intro : `Free gradient, liquid, grain, glass, particle and 3D backgrounds for websites, in ${CATEGORY_COUNT} categories. Hover to play, click for the code.`}
        </p>
      </header>

      {/* Toolbar */}
      <div className="sticky top-[var(--header)] z-30 -mx-[var(--gutter)] mt-14 border-b border-[var(--line)] bg-white px-[var(--gutter)] py-3 md:mt-20">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1 basis-64">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 opacity-50" />
            <label htmlFor="style-search" className="sr-only">
              Search styles
            </label>
            <input
              ref={input}
              id="style-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search styles"
              autoComplete="off"
              spellCheck={false}
              className="field pr-16 pl-10 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute top-1/2 right-2.5 grid size-7 -translate-y-1/2 place-items-center rounded-full hover:bg-paper-2">
                <Close />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded border border-[var(--line)] px-1.5 font-mono text-[11px] text-ink-3 max-sm:hidden">/</kbd>
            )}
          </div>
          <div role="group" aria-label="Kind" className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {KINDS.map((k) => (
              <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setParam('kind', k)}>
                {k === 'all' ? 'All' : `${KIND_LABEL[k]}s`}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid-12 mt-10 gap-y-8">
        {/* Categories */}
        <nav aria-label="Categories" className="col-span-12 lg:col-span-3">
          <ul className="no-scrollbar -mx-[var(--gutter)] flex gap-1.5 overflow-x-auto px-[var(--gutter)] lg:sticky lg:top-[calc(var(--header)+92px)] lg:mx-0 lg:block lg:px-0">
            <CategoryItem active={category === 'all'} label="All" count={inKind.length} href={categoryHref('all')} />
            {categories.map((c) => (
              <CategoryItem key={c.key} active={category === c.key} label={SHORT_TITLES[c.key] ?? c.title} count={counts.get(c.key) ?? 0} href={categoryHref(c.key)} />
            ))}
          </ul>
        </nav>

        {/* Grid */}
        <section aria-labelledby="results-title" className="col-span-12 lg:col-span-9">
          <div className="mb-6 flex items-baseline justify-between gap-4">
            <h2 id="results-title" className="text-[15px] font-medium">
              {title}
            </h2>
            <p className="label tnum" aria-live="polite">
              {list.length === 1 ? '1 style' : `${list.length} styles`}
              {q && ` for “${q}”`}
            </p>
          </div>
          {list.length === 0 ? (
            <div className="border-y border-[var(--line)] py-16">
              <p className="text-[17px] font-medium">No matches.</p>
              <p className="muted mt-2 text-[15px]">Try another word, or clear the filters.</p>
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 sm:gap-y-10 xl:grid-cols-3">
              {visible.map((s, i) => (
                <li key={s.id} className="card-in">
                  <StyleCard style={s} eager={i < 6} />
                </li>
              ))}
            </ul>
          )}
          {visible.length < list.length && <div ref={more} className="h-px" aria-hidden="true" />}
        </section>
      </div>
    </div>
  );
}

/** A real link to the category's page, so search engines can follow it too. */
function CategoryItem({ active, label, count, href }: { active: boolean; label: string; count: number; href: string }) {
  const empty = count === 0 && !active;
  return (
    <li className="shrink-0">
      <Link
        href={href}
        replace
        scroll={false}
        aria-current={active ? 'page' : undefined}
        aria-disabled={empty || undefined}
        tabIndex={empty ? -1 : undefined}
        className={`chip lg:flex lg:h-auto lg:w-full lg:justify-between lg:rounded-none lg:border-0 lg:border-b lg:border-[var(--line)] lg:px-0 lg:py-2.5 lg:text-[15px] lg:aria-[current=page]:bg-transparent lg:aria-[current=page]:text-ink ${empty ? 'pointer-events-none opacity-35' : ''} ${
          active ? 'lg:font-medium' : 'lg:text-ink-2 lg:hover:text-ink'
        }`}
      >
        <span className="flex items-center gap-2">
          {active && <span className="hidden size-1.5 rounded-full bg-ink lg:inline-block" aria-hidden="true" />}
          {label}
        </span>
        <span className="label tnum !text-current opacity-60">{count}</span>
      </Link>
    </li>
  );
}
