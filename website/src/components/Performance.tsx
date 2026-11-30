import { useRef, type CSSProperties, type ReactNode } from 'react';
import { SectionHead } from './Chrome';
import { gsap, MOTION, ScrollTrigger, useGsap } from '../lib/motion';

/**
 * "Kind to laptops": a light, monochrome bento. Ink on white, hairlines, and numbers doing the work.
 */

/** A visit, as the frames it draws: a tick for every frame, none while nobody is looking. */
const SEGMENTS: { key: string; label: string; value: string; grow: number }[] = [
  { key: 'on', label: 'On screen', value: '60 fps', grow: 36 },
  { key: 'off', label: 'Scrolled away', value: '0 fps', grow: 22 },
  { key: 'off', label: 'Tab hidden', value: '0 fps', grow: 20 },
  { key: 'still', label: 'Reduced motion', value: '1 frame', grow: 22 },
];

const WEIGHT: { key: string; kb: number; label: string; value: string }[] = [
  { key: 'core', kb: 115, label: 'Core', value: '115 kB' },
  { key: 'cat', kb: 47, label: 'Each category, on demand', value: '17–47 kB' },
  { key: '3d', kb: 210, label: 'Three.js, 3D styles only', value: '210 kB' },
];

const icon = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

const FACTS: { title: string; note: string; mark: ReactNode }[] = [
  { title: 'Dependencies', note: 'Nothing else to install', mark: <span className="saas-num">0</span> },
  {
    title: 'Low-power GPU',
    note: 'Requested by default',
    mark: (
      <span className="saas-icon">
        <svg {...icon}>
          <rect x="2.5" y="7" width="17" height="10" rx="2.5" />
          <path d="M22 10.5v3M6 10v4M9.5 10v4" />
        </svg>
      </span>
    ),
  },
  {
    title: 'CSS fallback',
    note: 'When WebGL2 is not available',
    mark: (
      <span className="saas-icon">
        <svg {...icon}>
          <path d="m12 3-9 5 9 5 9-5-9-5Z" />
          <path d="m3 13 9 5 9-5" />
        </svg>
      </span>
    ),
  },
  {
    title: 'Snapshots',
    note: 'Save any frame as an image',
    mark: (
      <span className="saas-icon">
        <svg {...icon}>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <circle cx="9" cy="10" r="2" />
          <path d="m21 16-5-5-9 9" />
        </svg>
      </span>
    ),
  },
];

export function Performance() {
  const root = useRef<HTMLElement>(null);

  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      ScrollTrigger.batch('.saas-card', {
        start: 'top 90%',
        once: true,
        onEnter: (els) => gsap.from(els, { y: 32, opacity: 0, duration: 1, ease: 'power3.out', stagger: 0.08 }),
      });
      // The frames are drawn in from the left; the weight bar fills; the number counts up.
      gsap.from('.frames-ticks', { clipPath: 'inset(0 100% 0 0)', duration: 1.6, ease: 'power2.inOut', stagger: 0.18, scrollTrigger: { trigger: '.frames', start: 'top 85%' } });
      gsap.from('.weight-part', { scaleX: 0, duration: 1.3, ease: 'power3.out', stagger: 0.1, scrollTrigger: { trigger: '.weight-bar', start: 'top 88%' } });
      const n = { v: 0 };
      const el = root.current!.querySelector<HTMLElement>('.weight-big')!;
      el.textContent = '0';
      gsap.to(n, { v: 115, duration: 1.4, ease: 'power3.out', scrollTrigger: { trigger: '.weight-bar', start: 'top 88%' }, onUpdate: () => (el.textContent = String(Math.round(n.v))) });
    });
  });

  return (
    <section ref={root} aria-labelledby="perf-title" className="section bg-white text-ink">
      <div className="wrap">
        <SectionHead id="perf-title" label="Performance" title="Kind to laptops." className="mb-12 md:mb-16">
          It only draws when someone can see it.
        </SectionHead>

        <div className="saas-bento">
          <div className="saas-card [grid-area:frames]">
            <p className="label">Frame rate</p>
            <p className="saas-title mt-4">
              60 fps on screen.
              <br />
              <span className="text-ink-3">Zero off it.</span>
            </p>
            <div className="frames mt-auto pt-12">
              {SEGMENTS.map((s) => (
                <div key={s.label} className="frames-seg" style={{ flexGrow: s.grow }}>
                  <div className={`frames-ticks frames-${s.key}`} />
                  <p className="mt-4 font-mono text-[12px] whitespace-nowrap text-ink">{s.value}</p>
                  <p className="mt-1 text-[13px] leading-tight text-ink-3">{s.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="saas-card [grid-area:size]">
            <p className="label">Download, gzipped</p>
            <p className="mt-4 flex items-baseline gap-2">
              <span className="weight-big saas-big">115</span>
              <span className="font-mono text-[14px] text-ink-3">kB core</span>
            </p>
            <div className="mt-auto pt-10">
              <div className="weight-bar">
                {WEIGHT.map((w) => (
                  <span key={w.key} className={`weight-part weight-${w.key}`} style={{ '--kb': w.kb } as CSSProperties} />
                ))}
              </div>
              <ul className="mt-6">
                {WEIGHT.map((w) => (
                  <li key={w.key} className="flex items-center justify-between gap-4 border-t border-[var(--line)] py-3 text-[14px]">
                    <span className="flex items-center gap-3 text-ink-2">
                      <i className={`weight-key weight-${w.key}`} aria-hidden="true" />
                      {w.label}
                    </span>
                    <span className="tnum font-mono text-[12.5px] whitespace-nowrap">{w.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {FACTS.map((f, i) => (
            <div key={f.title} className="saas-card saas-fact" style={{ gridArea: `f${i + 1}` }}>
              {f.mark}
              <div className="mt-auto pt-10">
                <p className="text-[15px] font-medium tracking-[-0.01em]">{f.title}</p>
                <p className="mt-1 text-[14px] text-ink-3">{f.note}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
