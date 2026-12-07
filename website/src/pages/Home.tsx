import { lazy, Suspense, useRef, useState } from 'react';
import { Intro } from '../components/Intro';
import { LiquidField } from '../components/LiquidField';
import { CodeBlock, CodeTabs } from '../components/CodeBlock';
import { CopyCommand } from '../components/Copy';
import { SectionHead } from '../components/Chrome';
import { SplitChars, SplitWords } from '../components/Split';
import { Showcase } from '../components/Showcase';
import { StudioPromo } from '../components/StudioPromo';
import { Faq } from '../components/Faq';
import { SiteExamples } from '../components/SiteExamples';
import { Performance } from '../components/Performance';
import { ArrowRight, Download } from '../components/icons';
import { CATEGORY_COUNT, INSTALL, SKILL_ZIP, STYLE_COUNT } from '../lib/site';
import { Link } from '../lib/router';
import { usePageMeta, useReducedMotion } from '../lib/hooks';
import { pageMeta } from '../lib/meta';
import { FRAMEWORKS } from '../lib/frameworks';
import { gsap, magnetic, MOTION, ScrollTrigger, useGsap } from '../lib/motion';

// Below the fold, and they need the full catalogue: load them after the first paint.
const StyleWall = lazy(() => import('../components/StyleWall').then((m) => ({ default: m.StyleWall })));

export function Home() {
  usePageMeta(pageMeta(STYLE_COUNT, CATEGORY_COUNT).home);
  const reduced = useReducedMotion();
  return (
    <>
      <Intro />
      {reduced && <Wall />}
      <Statement />
      <Showcase />
      <SiteExamples />
      <StudioPromo />
      <Frameworks />
      <Performance />
      <Faq />
      <Closing />
    </>
  );
}

/** The static wall of styles, shown instead of the 3D fly-through when motion is reduced. */
function Wall() {
  return (
    <section aria-labelledby="wall-title" className="overflow-hidden bg-white pt-20 pb-24 md:pt-28 md:pb-32">
      <div className="wrap mb-12 flex flex-wrap items-end justify-between gap-8 md:mb-16">
        <h2 id="wall-title" className="h2">
          {STYLE_COUNT} styles.
          <br />
          <span className="text-ink-3">Free and open source.</span>
        </h2>
        <Link href="/styles" className="btn btn-ink">
          Browse all styles <ArrowRight />
        </Link>
      </div>
      <Suspense fallback={<div className="h-[440px]" />}>
        <StyleWall />
      </Suspense>
    </section>
  );
}

/** A sentence that lights up word by word as it scrolls through the screen. */
function Statement() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      gsap.fromTo('.split-w', { opacity: 0.14 }, { opacity: 1, stagger: 0.06, ease: 'none', scrollTrigger: { trigger: root.current, start: 'top 78%', end: 'bottom 60%', scrub: true } });
    });
  });
  return (
    <section ref={root} aria-label="In short" className="py-32 md:py-48">
      <div className="wrap">
        <p className="label mb-8">In short</p>
        <SplitWords
          text={`Add one tag, choose from ${STYLE_COUNT} styles and pass in your brand colours. That is the whole setup.`}
          className="max-w-[24ch] text-[clamp(2rem,4.8vw,4.6rem)] leading-[1.04] font-medium tracking-[-0.038em] text-balance"
        />
      </div>
    </section>
  );
}

function Frameworks() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      gsap.from('.fw-window', { y: 60, opacity: 0, duration: 1.2, ease: 'power3.out', scrollTrigger: { trigger: root.current, start: 'top 70%' } });
    });
  });
  return (
    <section ref={root} aria-labelledby="frameworks-title" className="section">
      <div className="wrap grid-12 items-center gap-y-12">
        <SectionHead id="frameworks-title" className="col-span-12 lg:col-span-4" label="Frameworks" title="Any framework.">
          A custom element, plus a React component.
        </SectionHead>
        <div className="col-span-12 min-w-0 lg:col-span-7 lg:col-start-6">
          <div className="fw-window frame">
            <CodeTabs tabs={FRAMEWORKS} label="Frameworks" chrome bodyHeight="360px" />
          </div>
        </div>
      </div>
    </section>
  );
}

const SKILL_PROMPT = 'Add a calm gradient behind the pricing hero in our brand blue, #2b59ff.';
const SKILL_REPLY = `import { Gradient } from 'granients/react';

<Gradient
  preset="gradients/mesh-gradient"
  colors={['#0b1026', '#2b59ff', '#8fb0ff']}
  speed={0.4}
  className="h-[60vh] grid place-items-center"
>
  <h1>Pricing</h1>
</Gradient>`;

/** The example conversation plays out once, when it scrolls into view. */
function SkillChat() {
  const root = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState(0);
  const done = reduced ? 3 : step;
  const shown = reduced ? SKILL_REPLY.length : typed;

  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      const counter = { n: 0 };
      ScrollTrigger.create({
        trigger: root.current,
        start: 'top 72%',
        once: true,
        onEnter: () => {
          gsap
            .timeline()
            .call(() => setStep(1))
            .call(() => setStep(2), [], 0.8)
            .call(() => setStep(3), [], 1.9)
            .to(counter, { n: SKILL_REPLY.length, duration: 2.4, ease: 'none', onUpdate: () => setTyped(Math.round(counter.n)) }, 2.2);
        },
      });
    });
  });

  return (
    <div ref={root} className="saas-card overflow-hidden !p-0 text-ink [color-scheme:light]">
      <div className="flex items-center justify-between border-b border-black/8 px-5 py-3">
        <span className="text-[13px] font-medium">Claude</span>
        <span className="label">Example</span>
      </div>
      <div className="min-h-[470px] space-y-4 p-5 md:p-6">
        <p className={`chat-in ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[#f1f1ef] px-4 py-3 text-[15px] leading-snug text-ink ${done >= 1 ? 'is-in' : ''}`}>{SKILL_PROMPT}</p>
        {/* The reply keeps its place while hidden; the typing dots sit over it, so nothing below moves. */}
        <div className="relative">
          {done === 2 && (
            <p className="typing absolute top-0 left-0" aria-label="Claude is writing">
              <span />
              <span />
              <span />
            </p>
          )}
          <div className={`chat-in space-y-4 ${done >= 3 ? 'is-in' : ''}`}>
            <p className="max-w-[90%] text-[15px] leading-snug">
              A calm pick: <code className="font-mono text-[13px]">gradients/mesh-gradient</code> in your blue, slowed down, with the heading on top.
            </p>
            <CodeBlock code={SKILL_REPLY} shown={shown} lang="tsx" title="Pricing.tsx" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** The last word: install it, or have Claude add it, with the conversation that shows how. */
function Closing() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      gsap.from('.closing-title .split-char', { yPercent: 115, duration: 1.1, ease: 'power4.out', stagger: 0.025, scrollTrigger: { trigger: root.current, start: 'top 70%' } });
      gsap.from('.closing-fade', { y: 24, opacity: 0, duration: 1, ease: 'power3.out', delay: 0.3, stagger: 0.1, scrollTrigger: { trigger: root.current, start: 'top 70%' } });
    });
    return magnetic(root.current!);
  });
  // A rounded banner on the white page, with the liquid underneath: it follows the pointer across the
  // whole card, the chat included.
  return (
    <section ref={root} aria-labelledby="closing-title" className="section">
      <div className="wrap">
        <div data-liquid-host className="dark relative isolate overflow-hidden rounded-[28px] shadow-[0_40px_90px_-50px_rgb(4_19_26/0.7)]">
          <div className="absolute inset-0 -z-10" style={{ background: 'linear-gradient(120deg, #04131a, #0b3b4a 45%, #1f7a7a 80%, #9ad1c4)' }}>
            <LiquidField colors={['#04131a', '#0b3b4a', '#1f7a7a', '#9ad1c4', '#f1efe6']} />
          </div>
          {/* Darkens the liquid behind the words: from the left on wide screens, from the top on narrow ones. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden lg:block" style={{ background: 'linear-gradient(90deg, rgb(3 10 14 / 0.72), rgb(3 10 14 / 0.36) 34%, rgb(3 10 14 / 0.06) 58%, transparent 72%)' }} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 lg:hidden" style={{ background: 'linear-gradient(180deg, rgb(3 10 14 / 0.76), rgb(3 10 14 / 0.46) 36%, rgb(3 10 14 / 0.08) 62%, transparent 80%)' }} />

          <div className="grid items-center gap-12 p-[clamp(24px,5vw,72px)] lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="label mb-5 !text-snow/75">Get started</p>
              <h2 id="closing-title" className="h2 text-[clamp(2.6rem,5vw,4.5rem)] text-snow">
                <SplitChars lines={['Add it to', 'your site.']} text="Add it to your site." className="closing-title" />
              </h2>
              <p className="closing-fade lede mt-5 max-w-[30ch] text-snow/80">Install it yourself, or let Claude add it for you.</p>
              <div className="mt-10 space-y-8">
                <div className="closing-fade">
                  <p className="label mb-3 !text-snow/75">Install</p>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                    <span data-magnetic className="inline-block max-w-full">
                      <CopyCommand command={INSTALL} tone="light" className="max-w-full" />
                    </span>
                    <Link href="/docs" className="link-arrow text-[15px] text-snow">
                      Read the docs <ArrowRight />
                    </Link>
                  </div>
                </div>
                <div className="closing-fade">
                  <p className="label mb-3 !text-snow/75">With Claude</p>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                    <span data-magnetic className="inline-block max-w-full">
                      <CopyCommand command="npx granients skill" tone="light" className="max-w-full" />
                    </span>
                    <a href={SKILL_ZIP} download className="link-arrow text-[15px] text-snow">
                      Download for claude.ai <Download />
                    </a>
                  </div>
                  <p className="mt-3 text-[13px] text-snow/75">On claude.ai, upload it in Settings → Capabilities → Skills.</p>
                </div>
              </div>
            </div>
            <div className="min-w-0 lg:col-span-7">
              <SkillChat />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
