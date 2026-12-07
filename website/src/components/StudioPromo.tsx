import { useRef, type ReactNode } from 'react';
import { SectionHead } from './Chrome';
import { ArrowRight } from './icons';
import { LiveGradient } from './LiveGradient';
import { gsap, MOTION, useGsap } from '../lib/motion';
import { STUDIO_HREF } from '../lib/site';

const icon = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

const FEATURES: { title: string; note: string; mark: ReactNode }[] = [
  {
    title: 'Layers',
    note: 'Stack styles with blend modes, opacity and grain.',
    mark: (
      <svg {...icon}>
        <path d="m12 3-9 5 9 5 9-5-9-5Z" />
        <path d="m3 13 9 5 9-5" />
      </svg>
    ),
  },
  {
    title: 'Keyframes',
    note: 'Animate any setting with keyframes on a timeline.',
    mark: (
      <svg {...icon}>
        <path d="M3 12h18" />
        <path d="m7 8.5 3 3.5-3 3.5-3-3.5Z" />
        <path d="m17 8.5 3 3.5-3 3.5-3-3.5Z" />
      </svg>
    ),
  },
  {
    title: 'Video and images',
    note: 'Export MP4, WebM, GIF, PNG frames, PNG, JPEG, WebP or SVG.',
    mark: (
      <svg {...icon}>
        <rect x="3" y="5" width="13" height="14" rx="3" />
        <path d="m16 10 5-3v10l-5-3" />
      </svg>
    ),
  },
  {
    title: 'Code',
    note: 'Copy a layer as CSS, an HTML page, Three.js or GLSL.',
    mark: (
      <svg {...icon}>
        <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />
      </svg>
    ),
  },
];

/**
 * The glow under the screenshot: the package's own aurora, in pale colours on white. The style adds
 * light to a dark background, so it is drawn on black in the opposite colours and turned over with
 * CSS (`.studio-aurora` inverts it): black becomes the white page and each veil its pale colour.
 */
const AURORA = ['#8fe3d0', '#9fc8ff', '#c3b1ff', '#f5b3de'];
const opposite = (hex: string) => `#${(0xffffff ^ parseInt(hex.slice(1), 16)).toString(16).padStart(6, '0')}`;
const AURORA_COLORS = AURORA.map(opposite);
// Six soft, nearly level veils that fold slowly (`speed` here is the style's own flow; the loop is 20 s).
const AURORA_PARAMS = { background: '#000000', veils: 6, tilt: -8, folds: 0.6, rays: 0.35, depth: 0.95, intensity: 1.7, speed: 2.5 };

/** The studio, on the home page: what it is, a look at it, and the way in. */
export function StudioPromo() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      gsap.from('.studio-shot', { y: 90, scale: 0.94, opacity: 0, duration: 1.4, ease: 'power3.out', scrollTrigger: { trigger: '.studio-shot', start: 'top 92%' } });
      gsap.from('.studio-feature', { y: 28, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.08, scrollTrigger: { trigger: '.studio-features', start: 'top 90%' } });
    });
  });

  return (
    <section ref={root} aria-labelledby="studio-title" className="section overflow-hidden">
      <div className="wrap">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-x-8 gap-y-10 md:mb-16">
          <SectionHead
            id="studio-title"
            label="Studio"
            title={
              <>
                Design it in the studio.
                <br />
                <span className="text-ink-3">No code needed.</span>
              </>
            }
          >
            Every style, with layers, keyframes and export, free in your browser. No account: your projects stay on your device.
          </SectionHead>
          <a href={STUDIO_HREF} className="btn btn-ink">
            Open the studio <ArrowRight />
          </a>
        </div>

        <a href={STUDIO_HREF} className="studio-shot group" aria-label="Open the studio">
          <span className="studio-glow" aria-hidden="true">
            {/* Slow and cheap: a low-resolution canvas at 30 fps, drawn only while on screen, and a still for reduced motion. */}
            <LiveGradient
              preset="light/aurora-lights"
              colors={AURORA_COLORS}
              params={AURORA_PARAMS}
              duration={20}
              quality={0.35}
              fps={30}
              interactive={false}
              className="studio-aurora"
              style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
            />
          </span>
          <img
            src="/show/studio-1200.webp"
            srcSet="/show/studio-1200.webp 1200w, /show/studio-2400.webp 2400w"
            sizes="(min-width: 1440px) 1360px, 94vw"
            width={2400}
            height={1500}
            loading="lazy"
            decoding="async"
            alt="Granients Studio: an acrylic-pour design in lilac, cyan, pink and orange, with the style library on the left, the layers and settings on the right and a timeline underneath."
          />
        </a>

        <ul className="studio-features mt-12 grid gap-x-8 gap-y-9 sm:grid-cols-2 md:mt-16 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <li key={f.title} className="studio-feature">
              <span className="saas-icon">{f.mark}</span>
              <h3 className="mt-4 text-[17px] font-medium tracking-[-0.015em]">{f.title}</h3>
              <p className="muted mt-1.5 max-w-[30ch] text-[15px] leading-snug">{f.note}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
