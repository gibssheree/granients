import { useEffect, useRef, useState, type ElementType, type ReactNode } from 'react';
import { Link, useRouter } from '../lib/router';
import { CREATOR, NPM_URL, REPO_URL, STYLE_COUNT, STUDIO_HREF, VERSION, CDN } from '../lib/site';
import { useReveal } from '../lib/hooks';
import { OWNER } from '../lib/owner';
import { gsap, MOTION, useGsap } from '../lib/motion';
import { ArrowUpRight } from './icons';

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`brand ${className}`}>
      <img src="/mark.png" alt="" width={32} height={32} className="brand-mark" />
      <span className="brand-name">granients</span>
    </span>
  );
}

const NAV = [
  { href: '/styles', label: 'Styles' },
  { href: '/playground', label: 'Playground', hideSm: true },
  { href: STUDIO_HREF, label: 'Studio', app: true },
  { href: '/docs', label: 'Docs' },
];

/**
 * A floating white pill. It slides away while you scroll down and returns as soon as you scroll up.
 * Near-opaque, so it reads the same over the dark hero and the white sections.
 */
export function Header() {
  const { path } = useRouter();
  const ref = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState(false);
  const hiddenRef = useRef(false);

  useEffect(() => {
    let raf = 0;
    let anchor = window.scrollY;
    const show = (next: boolean) => {
      if (hiddenRef.current === !next) return;
      hiddenRef.current = !next;
      setHidden(!next);
    };
    const check = () => {
      raf = 0;
      const y = window.scrollY;
      // Hide after 16px of scrolling down, show after 16px of scrolling up; always show near the top.
      if (y < 80) {
        show(true);
        anchor = y;
      } else if (!hiddenRef.current && y > anchor + 16) {
        show(false);
        anchor = y;
      } else if (hiddenRef.current && y < anchor - 16) {
        show(true);
        anchor = y;
      } else {
        anchor = hiddenRef.current ? Math.max(anchor, y) : Math.min(anchor, y);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    hiddenRef.current = false;
    setHidden(false);
    const settle = window.setTimeout(check, 50);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      clearTimeout(settle);
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [path]);

  const active = (href: string) => (href === '/styles' ? path.startsWith('/styles') : path === href);

  return (
    <header ref={ref} className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3" onFocus={() => { hiddenRef.current = false; setHidden(false); }}>
      <a href="#main" className="skip-link pointer-events-auto">
        Skip to content
      </a>
      <div className="nav-pill pointer-events-auto" data-hidden={hidden}>
        <Link href="/" className="flex rounded-full" aria-label="Granients home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-0.5">
          {NAV.map((n) =>
            n.app ? (
              <a key={n.href} href={n.href} className="nav-link max-[369px]:hidden">
                {n.label}
              </a>
            ) : (
              <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined} className={`nav-link ${n.hideSm ? 'hidden sm:inline-flex' : ''}`}>
                {n.label}
              </Link>
            ),
          )}
          <a href={NPM_URL} className="nav-link hidden font-mono !text-[12px] lg:inline-flex">
            v{VERSION}
            <ArrowUpRight className="size-3.5" />
          </a>
          <Link href="/docs#getting-started" className="nav-cta ml-1.5 hidden sm:inline-flex">
            Get started
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      // The wordmark rises with the scroll itself, never on a timer: it is fully in place by the time
      // the page reaches its end (the credit row sits below it), so the bottom is never left blank
      // while an animation catches up.
      gsap.fromTo('.wordmark-box', { yPercent: 24 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.wordmark-box', start: 'top bottom', end: 'bottom bottom', scrub: true } });
    });
    // The wordmark lights up in the brand gradient around the pointer.
    const box = root.current!.querySelector<HTMLElement>('.wordmark-box')!;
    // The glow's mask is placed in the glow's own box, which reaches a little past the wordmark box.
    const glow = box.querySelector<HTMLElement>('.wordmark-glow')!;
    const move = (e: PointerEvent) => {
      const r = glow.getBoundingClientRect();
      box.style.setProperty('--mx', `${e.clientX - r.left}px`);
      box.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    const on = (e: PointerEvent) => {
      move(e);
      box.dataset.on = 'true';
    };
    const off = () => (box.dataset.on = 'false');
    box.addEventListener('pointerenter', on);
    box.addEventListener('pointerdown', on);
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerleave', off);
    return () => {
      box.removeEventListener('pointerenter', on);
      box.removeEventListener('pointerdown', on);
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerleave', off);
    };
  });
  return (
    <footer ref={root} className="overflow-hidden border-t border-[var(--line)]">
      <div className="wrap pt-16 pb-10 md:pt-24">
        <div className="grid-12 gap-y-12">
          <div className="col-span-12 md:col-span-5">
            <Wordmark />
            <p className="muted mt-5 max-w-[34ch] text-[15px]">
              {STYLE_COUNT} animated gradient styles for the web. Open source under the MIT License.
            </p>
          </div>
          <FooterCol title="Site" className="col-span-6 sm:col-span-4 md:col-span-2 md:col-start-7">
            <Link href="/styles">Styles</Link>
            <Link href="/playground">Playground</Link>
            <a href={STUDIO_HREF}>Studio</a>
            <Link href="/docs">Docs</Link>
            <Link href="/docs#claude-skill">Claude skill</Link>
          </FooterCol>
          <FooterCol title="Package" className="col-span-6 sm:col-span-4 md:col-span-2">
            <a href={REPO_URL}>GitHub</a>
            <a href={NPM_URL}>npm</a>
            <a href={CDN}>jsDelivr</a>
            <Link href="/docs#browsers">Browser support</Link>
            <span className="text-ink-3">Version {VERSION}</span>
          </FooterCol>
          <FooterCol title="Legal" className="col-span-6 sm:col-span-4 md:col-span-2">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/license">License</Link>
          </FooterCol>
        </div>
        <div aria-hidden="true" className="wordmark-box mt-20 select-none md:mt-28" data-on="false">
          <span className="wordmark-xl">granients</span>
          <span className="wordmark-xl wordmark-glow">granients</span>
        </div>
        <div className="mt-8 flex flex-col gap-3 border-t border-[var(--line)] pt-6 text-[13px] text-ink-3 sm:flex-row sm:items-center sm:justify-between">
          <span>
            © {new Date().getFullYear()} {OWNER.name.trim() || 'The Granients authors'}
          </span>
          <a href={CREATOR.url} className="creator group inline-flex items-center gap-1.5">
            Made by <span className="creator-name">{CREATOR.name}</span>
            <ArrowUpRight className="size-3.5 text-ink transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <h2 className="label mb-4">{title}</h2>
      <div className="flex flex-col items-start gap-2.5 text-[15px] [&_a]:transition-opacity [&_a:hover]:opacity-60">{children}</div>
    </div>
  );
}

/** Fades content up once as it enters the viewport. */
export function Reveal({ as: Tag = 'div', className = '', children, delay = 0 }: { as?: ElementType; className?: string; children: ReactNode; delay?: number }) {
  const ref = useReveal<HTMLElement>();
  return (
    <Tag ref={ref} className={`reveal ${className}`} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>
      {children}
    </Tag>
  );
}

/** Section heading block: a small label, a heading and an optional lede. */
export function SectionHead({ label, title, children, id, className = '' }: { label: string; title: ReactNode; children?: ReactNode; id?: string; className?: string }) {
  return (
    <Reveal className={className}>
      <p className="label mb-5">{label}</p>
      <h2 id={id} className="h2">
        {title}
      </h2>
      {children && <div className="lede muted mt-6 max-w-[46ch]">{children}</div>}
    </Reveal>
  );
}
