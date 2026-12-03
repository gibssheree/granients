import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { GradientHandle } from 'granients/react';
import { LiveGradient } from './LiveGradient';
import { CopyCommand } from './Copy';
import { ArrowRight, Pause, Play } from './icons';
import { HERO_LOOKS, lookSwatch } from '../lib/picks';
import { CATEGORY_COUNT, INSTALL, STUDIO_HREF, STYLE_COUNT, styleHref } from '../lib/site';
import { Link, useRouter } from '../lib/router';
import { useMedia, useReducedMotion } from '../lib/hooks';
import { gsap, magnetic, MOTION, useGsap } from '../lib/motion';
import type { FlyGallery } from './FlyGallery';

/**
 * The opening: a live, full-bleed hero that, as you scroll, shrinks into a window and flies off, leaving a
 * 3D field of styles the camera then flies through. One sticky stage, one scrubbed timeline.
 * With reduced motion it is just the hero.
 */
export function Intro() {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const hero = useRef<GradientHandle | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const gallery = useRef<FlyGallery | null>(null);
  const progress = useRef(0);
  const tlProgress = useRef(0);
  const inView = useRef(true);
  // The still the 3D panel shows after the hand-over, and which look it belongs to.
  const heroImage = useRef<ImageBitmap | null>(null);
  const lookKey = useRef('');
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const userPaused = useRef(false);
  userPaused.current = paused;
  const reduced = useReducedMotion();
  const narrow = useMedia('(max-width: 699px)');
  const { navigate } = useRouter();
  const look = HERO_LOOKS[index];
  lookKey.current = look.key;
  // The gradient fills the hero edge to edge with no dark overlay; the words take whichever colour
  // reads on it.
  const light = look.tone === 'light';
  // Dark gradients can have light patches, so small white text gets a soft glow around each letter.
  const halo = light ? '' : '[text-shadow:0_1px_16px_rgb(12_12_14/0.5)]';
  const poster = narrow ? look.posterMobile : look.poster;
  const posterRef = useRef(poster);
  posterRef.current = poster;

  const syncGallery = () => {
    const g = gallery.current;
    if (!g) return;
    if (inView.current && tlProgress.current > 0.04) g.start();
    else g.stop();
  };

  /** Until a snapshot exists, the 3D panel shows the look's poster. */
  const showPoster = (g: FlyGallery) => {
    const img = new Image();
    img.src = posterRef.current;
    const key = lookKey.current;
    img.decode().then(
      () => {
        if (!heroImage.current && key === lookKey.current) g.setHeroImage(img, false);
      },
      () => {},
    );
  };

  /** Photograph the (just paused) hero so the 3D panel is the same frame. */
  const captureHero = async () => {
    const h = hero.current;
    if (!h) return;
    const key = lookKey.current;
    try {
      const width = Math.min(1600, Math.round(window.innerWidth * 0.7 * Math.min(window.devicePixelRatio || 1, 2)));
      const blob = await h.snapshot({ width, type: 'image/jpeg', quality: 0.92 });
      const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' });
      if (key !== lookKey.current) return bmp.close();
      heroImage.current?.close();
      heroImage.current = bmp;
      gallery.current?.setHeroImage(bmp, true);
    } catch {
      // Keep the poster.
    }
  };

  // A new look needs a new still.
  useEffect(() => {
    heroImage.current?.close();
    heroImage.current = null;
    if (gallery.current) showPoster(gallery.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, narrow]);

  // Three.js and the tiles load once the page is idle.
  useEffect(() => {
    if (reduced) return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    const go = async () => {
      // The package bundles its own private Three.js for its 3D styles; this scene uses the site's copy.
      // Both are fine side by side, so clear the global marker Three.js uses to warn about it.
      const marker = window as unknown as { __THREE__?: string };
      delete marker.__THREE__;
      const mod = await import('./FlyGallery');
      delete marker.__THREE__; // and for whichever copy loads after this one
      const el = canvas.current;
      if (cancelled || !el) return;
      const g = new mod.FlyGallery(el, mod.flyTiles());
      gallery.current = g;
      const size = () => g.setSize(el.clientWidth, el.clientHeight);
      size();
      ro = new ResizeObserver(size);
      ro.observe(el);
      g.setProgress(progress.current);
      if (heroImage.current) g.setHeroImage(heroImage.current, true);
      else showPoster(g);
      let shown = '';
      g.onHover = (tile, x, y) => {
        const box = label.current;
        const host = stage.current;
        if (!box || !host) return;
        const text = tile ? `${tile.name} · ${tile.category}` : '';
        if (text !== shown) {
          shown = text;
          box.textContent = text;
          box.dataset.on = String(!!tile);
        }
        if (tile) {
          const r = host.getBoundingClientRect();
          box.style.transform = `translate(${x - r.left + 18}px, ${y - r.top + 18}px)`;
        }
      };
      syncGallery();
    };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(() => void go(), { timeout: 1500 }) : window.setTimeout(() => void go(), 600);
    const io = new IntersectionObserver(([r]) => {
      inView.current = r.isIntersecting;
      if (root.current) root.current.dataset.inview = String(r.isIntersecting);
      syncGallery();
    });
    if (root.current) io.observe(root.current);
    return () => {
      cancelled = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      io.disconnect();
      ro?.disconnect();
      gallery.current?.dispose();
      gallery.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      gsap.from('.intro-title .hero-ink', { yPercent: 110, rotate: 3, transformOrigin: '0% 100%', duration: 1.25, ease: 'power4.out', stagger: 0.12, delay: 0.1 });
      gsap.from('.intro-fade', { y: 26, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.08, delay: 0.55 });

      const SWAP = 0.17; // where the page's card hands over to the identical 3D panel
      let frozen = false;
      const proxy = { p: 0 };
      const fly = { t: 0 };
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        // Driven by the timeline's own (smoothed) progress, so the swap lands on the same frame.
        onUpdate: () => {
          const tp = tl.progress();
          tlProgress.current = tp;
          root.current!.dataset.phase = tp > 0.2 ? 'fly' : 'hero';
          // Freeze the hero just before the hand-over and photograph it; it stays still afterwards.
          if (tp > 0.08 && !frozen) {
            frozen = true;
            hero.current?.pause();
            void captureHero();
          } else if (tp < 0.06 && frozen) {
            frozen = false;
            if (!userPaused.current) hero.current?.play();
          }
          gallery.current?.setHero(fly.t, tp >= SWAP, 0.6, 44);
          syncGallery();
        },
        scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom bottom', scrub: 0.7 },
      });
      // The words leave first, so nothing is ever cropped; then the whole hero zooms out into a card
      // and tips back into the tunnel, as one of the styles.
      gsap.set('.intro-frame', { transformPerspective: 1600, transformOrigin: '50% 50%' });
      tl.to('.intro-copy', { y: -70, opacity: 0, duration: 0.07, ease: 'power2.in' }, 0)
        .to('.intro-ui', { y: 24, opacity: 0, duration: 0.05, ease: 'power2.in' }, 0)
        .fromTo(
          '.intro-frame',
          { scale: 1, borderRadius: 0, boxShadow: '0 0 0 0px rgba(255,255,255,0), 0 0px 0px 0px rgba(0,0,0,0)' },
          { scale: 0.6, borderRadius: 44, boxShadow: '0 0 0 1px rgba(255,255,255,0.12), 0 60px 140px -30px rgba(0,0,0,0.9)', duration: 0.17, ease: 'power2.inOut' },
          0,
        )
        .fromTo('.intro-canvas', { opacity: 0 }, { opacity: 1, duration: 0.12 }, 0.05)
        // The hand-over: the card on the page goes, the same picture in 3D takes its place and
        // flies off down the tunnel with everything else.
        .set('.intro-frame', { autoAlpha: 0 }, SWAP)
        .to(fly, { t: 1, duration: 0.22, ease: 'power1.in' }, SWAP)
        .to(
          proxy,
          {
            p: 1,
            duration: 0.86,
            onUpdate: () => {
              progress.current = proxy.p;
              gallery.current?.setProgress(proxy.p);
              syncGallery();
            },
          },
          0.14,
        );
      ['.intro-l1', '.intro-l2', '.intro-l3'].forEach((sel, i) => {
        const at = 0.3 + i * 0.18;
        tl.fromTo(sel, { opacity: 0, y: 70, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.06, ease: 'power2.out' }, at).to(sel, { opacity: 0, y: -70, scale: 1.05, duration: 0.06, ease: 'power2.in' }, at + 0.1);
      });
      tl.fromTo('.intro-end', { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.08, ease: 'power2.out' }, 0.86);
    });
    if (stage.current) {
      const off = magnetic(stage.current);
      return () => off();
    }
  });

  const prefetch = (i: number) => {
    const img = new Image();
    img.src = narrow ? HERO_LOOKS[i].posterMobile : HERO_LOOKS[i].poster;
  };

  return (
    <section id="intro" ref={root} data-phase="hero" aria-label="Introduction" className={`intro dark relative bg-night ${reduced ? '' : 'h-[420vh] max-md:h-[340vh]'}`}>
      <div
        ref={stage}
        className={`${reduced ? 'relative' : 'sticky'} top-0 h-[100svh] min-h-[640px] overflow-hidden`}
        onPointerMove={(e) => gallery.current?.pointerAt(e.clientX, e.clientY)}
        onPointerLeave={() => gallery.current?.pointerLeave()}
        onClick={() => {
          const tile = gallery.current?.current;
          if (tile && root.current?.dataset.phase === 'fly') navigate(styleHref(tile.id));
        }}
      >
        {!reduced && <canvas ref={canvas} className="intro-canvas absolute inset-0 size-full opacity-0" aria-hidden="true" />}

        <div className="intro-frame absolute inset-0 overflow-hidden will-change-transform">
          <LiveGradient
            id="hero"
            ref={hero}
            preset={look.preset}
            colors={look.colors}
            speed={look.speed}
            paused={paused}
            quality={1}
            fadeKey={look.key}
            poster={narrow ? look.posterMobile : look.poster}
            className="dark size-full !bg-night"
            style={{ position: 'absolute', inset: 0 }}
          />
          {/* Beside the gradient, not inside it: the gradient component loads lazily and would
              re-create its children, losing their animations. */}
          <div className={`${light ? 'light' : 'dark'} contents !bg-transparent`}>
            <div className={`wrap relative flex h-full flex-col justify-end pt-[calc(var(--header)+24px)] pb-[clamp(28px,5vw,64px)] transition-colors duration-700 ${light ? 'text-ink' : 'text-snow'}`}>
              <div className="intro-copy">
                {/* Each line rises out of a mask; the gradient flows through the words, in the look's own colours. */}
                <h1 className="intro-title display !text-[clamp(2.3rem,6.4vw,6.6rem)]" data-paused={paused} style={{ '--ink-a': look.ink[0], '--ink-b': look.ink[1], '--ink-c': look.ink[2] } as CSSProperties}>
                  {['Add moving gradients', 'to anything you build.'].map((line, i) => (
                    <Fragment key={line}>
                      {/* A space between the lines, so the heading reads as one sentence to search engines and screen readers. */}
                      {i > 0 && ' '}
                      <span className="hero-ink-mask">
                        <span className="hero-ink">{line}</span>
                      </span>
                    </Fragment>
                  ))}
                </h1>
                <p className={`intro-fade lede mt-8 max-w-[40ch] transition-colors duration-700 md:mt-10 ${light ? 'text-ink/80' : `text-snow ${halo}`}`}>Granients is {STYLE_COUNT} free, animated gradient backgrounds for any website. Paste one tag, or let your coding agent add it.</p>
                <div className="intro-fade mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
                  <span data-magnetic>
                    <CopyCommand command={INSTALL} tone="glass" />
                  </span>
                  <Link href="/styles" className={`link-arrow text-[15px] ${halo}`}>
                    Browse styles <ArrowRight />
                  </Link>
                  <a href={STUDIO_HREF} className={`link-arrow text-[15px] ${halo}`}>
                    Open the studio <ArrowRight />
                  </a>
                </div>
              </div>
              <div className="intro-ui mt-10 md:absolute md:right-[var(--gutter)] md:bottom-[clamp(28px,5vw,64px)] md:mt-0">
                <div className="intro-fade flex flex-col gap-3 md:items-end">
                <div className="flex items-center gap-2.5">
                  <div role="radiogroup" aria-label="Background style" className="flex items-center gap-2.5">
                    {HERO_LOOKS.map((l, i) => (
                      <button
                        key={l.key}
                        type="button"
                        role="radio"
                        aria-checked={i === index}
                        aria-label={l.label}
                        title={l.label}
                        onClick={() => setIndex(i)}
                        onPointerEnter={() => prefetch(i)}
                        onFocus={() => prefetch(i)}
                        className="look"
                        style={{ backgroundImage: `url(${lookSwatch(l.key)})` }}
                      />
                    ))}
                  </div>
                  {!reduced && (
                    <>
                      <span className={`mx-1 h-6 w-px ${light ? 'bg-ink/20' : 'bg-snow/20'}`} aria-hidden="true" />
                      <button
                        type="button"
                        onClick={() => setPaused(!paused)}
                        aria-pressed={paused}
                        aria-label={paused ? 'Play background' : 'Pause background'}
                        className={`grid size-11 shrink-0 place-items-center rounded-full border transition-colors ${light ? 'border-ink/25 hover:border-ink/70' : 'border-snow/25 hover:border-snow/70'}`}
                      >
                        {paused ? <Play /> : <Pause />}
                      </button>
                    </>
                  )}
                </div>
                <p className={`max-w-full truncate font-mono text-[12px] transition-colors duration-700 ${light ? 'text-ink/65' : `text-snow/80 ${halo}`}`} aria-live="polite">
                  &lt;generative-gradient preset="{look.preset}"&gt;
                </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {!reduced && (
          <>
            <div className="pointer-events-none absolute inset-0 grid place-items-center px-[var(--gutter)] text-center text-snow">
              <p className="intro-l1 intro-line absolute">
                <span className="tnum">{STYLE_COUNT}</span> <em>styles.</em>
              </p>
              <p className="intro-l2 intro-line absolute">
                <span className="tnum">{CATEGORY_COUNT}</span> <em>categories.</em>
              </p>
              <p className="intro-l3 intro-line absolute">
                Free <em>and open source.</em>
              </p>
            </div>
            <div className="intro-end pointer-events-none absolute inset-x-0 bottom-[9vh] flex flex-col items-center gap-5 px-[var(--gutter)] text-center opacity-0">
              <p className="text-[13px] text-snow/75">Hover a tile for its name. Click to open it.</p>
              <Link href="/styles" data-magnetic className="btn btn-neon pointer-events-auto text-ink">
                <span className="neon-ring" aria-hidden="true">
                  <span className="neon-spark" />
                  <span className="neon-spark" />
                </span>
                Browse all {STYLE_COUNT} styles <ArrowRight />
              </Link>
            </div>
            <div ref={label} className="fly-label" data-on="false" aria-hidden="true" />
          </>
        )}
      </div>
    </section>
  );
}
