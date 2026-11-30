import { useRef } from 'react';
import { Playground } from '../components/Playground';
import { SplitChars } from '../components/Split';
import { usePageMeta } from '../lib/hooks';
import { pageMeta } from '../lib/meta';
import { CATEGORY_COUNT, STYLE_COUNT } from '../lib/site';
import { gsap, MOTION, useGsap } from '../lib/motion';

/** The playground on a page of its own: pick a style, change it, preview it, copy the code. */
export function PlaygroundPage() {
  usePageMeta(pageMeta(STYLE_COUNT, CATEGORY_COUNT).playground);
  const page = useRef<HTMLDivElement>(null);

  useGsap(page, (mm) => {
    mm.add(MOTION, () => {
      gsap.from('.pg-title .split-char', { yPercent: 110, duration: 1, ease: 'power4.out', stagger: 0.04 });
      gsap.from('.pg-lede', { y: 20, opacity: 0, duration: 0.9, ease: 'power3.out', delay: 0.3 });
    });
  });

  return (
    <div ref={page} className="dark min-h-screen">
      <div className="wrap pt-[calc(var(--header)+clamp(48px,8vw,112px))] pb-32">
        <header className="grid-12 gap-y-6">
          <div className="col-span-12 md:col-span-8">
            <p className="label mb-5">Playground</p>
            <SplitChars as="h1" text="Try it." className="pg-title display !text-[clamp(3rem,7vw,6.5rem)]" />
          </div>
          <p className="pg-lede lede muted col-span-12 self-end md:col-span-4">Pick a style, set your colours and copy the code.</p>
        </header>
        <div className="mt-14 md:mt-20">
          <Playground />
        </div>
      </div>
    </div>
  );
}
