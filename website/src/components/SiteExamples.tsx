import { useRef, type ReactNode, type RefObject } from 'react';
import { Link } from '../lib/router';
import { STYLE_COUNT, styleHref } from '../lib/site';
import { gsap, MOTION, ScrollTrigger, useGsap } from '../lib/motion';
import { SectionHead } from './Chrome';
import { useHoverLive, type LiveExtra } from './HoverLive';
import { ArrowRight, ArrowUpRight } from './icons';

type Slot = RefObject<HTMLDivElement | null>;

/**
 * Whole websites, each built on one style: the kind of page people actually make, with real
 * interface type on top. The brands are made up. The pictures are stills from the package's
 * snapshot() (website/scripts/render.html, `sites/`); hovering a site plays its style live.
 * Keep the presets and colours in sync with render.html.
 */
const SITES: { name: string; kind: string; page: string; style: string; id: string; colors: string[]; extra?: LiveExtra; ui: (slot: Slot) => ReactNode }[] = [
  { name: 'ai', kind: 'AI startup', page: 'Lumen · Research copilot', style: 'Aurora Gradient', id: 'gradients/aurora-gradient', colors: ['#03040c', '#0b1a4a', '#2f6bff', '#7c4dff', '#19f5c0'], ui: (s) => <AiSite slot={s} /> },
  { name: 'pricing', kind: 'SaaS pricing', page: 'Fieldnote · Pricing', style: 'Mesh Gradient', id: 'gradients/mesh-gradient', colors: ['#ffc8d6', '#b8c8ff', '#c9f0dd', '#a8e0f0', '#ffe1c7'], ui: (s) => <PricingSite slot={s} /> },
  { name: 'portfolio', kind: 'Studio portfolio', page: 'Ono · Design studio', style: 'Liquid Art', id: 'liquid/liquid-art', colors: ['#111114', '#ff5a36', '#f4efe6', '#2b59ff', '#ffd23f'], ui: (s) => <PortfolioSite slot={s} /> },
  { name: 'shop', kind: 'Online shop', page: 'Halo · Buds', style: 'Iridescent Gradient', id: 'gradients/iridescent-gradient', colors: ['#ffd1e8', '#c9b6ff', '#9be7ff', '#b8ffd9', '#fff1b8', '#ffd1e8'], ui: (s) => <ShopSite slot={s} /> },
  { name: 'festival', kind: 'Music festival', page: 'Afterglow · 2027', style: 'Sunset Gradient', id: 'gradients/sunset-gradient', colors: ['#fff2b0', '#ffc15a', '#ff7b54', '#d9437a', '#6a2c91', '#1d1247'], ui: (s) => <FestivalSite slot={s} /> },
  // A soft mesh with light film grain: Grainy Gradient's look with half its grain.
  { name: 'fintech', kind: 'Fintech app', page: 'Pennant · Money', style: 'Mesh Gradient + Film Grain', id: 'gradients/mesh-gradient', colors: ['#03060d', '#061527', '#0a3a44', '#1f8f7a', '#04080f'], extra: { params: { softness: 0.78, warp: 0.35, drift: 0.14, speed: 0.6 }, effects: ['textures/film-grain'] }, ui: (s) => <FintechSite slot={s} /> },
  { name: 'devtool', kind: 'Developer tool', page: 'Quanta · Docs', style: 'Topographic Lines', id: 'waves/topographic-lines', colors: ['#06080d', '#16314f', '#3ddbd9', '#c8fbff'], ui: (s) => <DevSite slot={s} /> },
  { name: 'waitlist', kind: 'Waitlist page', page: 'Orbit · Coming soon', style: 'Lava Lamp', id: 'liquid/lava-lamp', colors: ['#1d0638', '#6a0f58', '#ff3b2f', '#ff9a1f', '#ffe27a'], ui: (s) => <WaitlistSite slot={s} /> },
  { name: 'restaurant', kind: 'Restaurant', page: 'Sable · Book a table', style: 'Marble Texture', id: 'liquid/marble-texture', colors: ['#1a1614', '#2b2420', '#5a4a3e', '#b08d6a', '#efe3d0'], ui: (s) => <RestaurantSite slot={s} /> },
  { name: 'photographer', kind: 'Photographer portfolio', page: 'Mara Lind · Photography', style: 'Cloud Simulation', id: 'nature/cloud-simulation', colors: ['#2c5d9e', '#7fa9d8', '#d9e4ef', '#fff1d8'], ui: (s) => <PhotographerSite slot={s} /> },
];

export function SiteExamples() {
  const root = useRef<HTMLElement>(null);
  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      gsap.set('.site-item', { y: 56, opacity: 0 });
      ScrollTrigger.batch('.site-item', {
        start: 'top 90%',
        once: true,
        onEnter: (batch) => gsap.to(batch, { y: 0, opacity: 1, duration: 1.1, ease: 'power3.out', stagger: 0.1, overwrite: true }),
      });
    });
  });

  return (
    <section ref={root} aria-labelledby="sites-title" className="section !pt-0">
      <div className="wrap">
        <div className="mb-14 flex flex-wrap items-end justify-between gap-x-8 gap-y-8 md:mb-20">
          <SectionHead
            id="sites-title"
            label="Websites"
            title={
              <>
                On whole websites.
                <br />
                <span className="text-ink-3">Ten sites, ten styles.</span>
              </>
            }
          >
            Hover a site to watch its background move. Click it for the code, ready to paste.
          </SectionHead>
          <Link href="/styles" className="btn btn-line">
            Browse all {STYLE_COUNT} styles <ArrowRight />
          </Link>
        </div>
        <ul className="grid gap-x-6 gap-y-12 md:grid-cols-2 md:gap-y-16">
          {SITES.map((s) => (
            <li key={s.name}>
              <Site {...s} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Site({ kind, page, style, id, colors, extra, ui }: (typeof SITES)[number]) {
  const slot = useRef<HTMLDivElement>(null);
  const { enter, leave } = useHoverLive();
  const on = () => slot.current && enter(slot.current, id, colors, extra);
  const off = () => slot.current && leave(slot.current);
  return (
    <Link
      href={styleHref(id)}
      className="site-item group block"
      aria-label={`${kind} website, made with ${style}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && on()}
      onPointerLeave={off}
      onFocus={on}
      onBlur={off}
    >
      <div className="site-frame" aria-hidden="true">
        <div className="site-bar">
          <span className="site-dots">
            <span />
            <span />
            <span />
          </span>
          <span className="site-url">
            <svg width="9" height="10" viewBox="0 0 12 15" fill="none">
              <rect x="0.75" y="6.25" width="10.5" height="8" rx="2" fill="currentColor" />
              <path d="M3 6.5V4.5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            {page}
          </span>
          <span className="w-[42px]" />
        </div>
        <div className="site-page @container">{ui(slot)}</div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-4 text-[14px]">
        <span className="font-medium text-ink">{kind}</span>
        <span className="flex items-center gap-1.5 text-ink-2 transition-colors group-hover:text-ink">
          {style}
          <ArrowUpRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>
    </Link>
  );
}

/** The style: a still that loads as it nears the screen, and the slot the live canvas moves into. */
function Backdrop({ slot, name, position = '50% 50%' }: { slot: Slot; name: string; position?: string }) {
  return (
    <>
      <img src={`/sites/${name}.webp`} alt="" loading="lazy" decoding="async" className="site-bg" style={{ objectPosition: position }} />
      <div ref={slot} className="absolute inset-0" />
    </>
  );
}

const small = 'text-[clamp(8px,1.85cqw,13px)]';

function Nav({ brand, links, cta, className = '', ctaClass = '' }: { brand: ReactNode; links: string[]; cta?: string; className?: string; ctaClass?: string }) {
  return (
    <div className={`flex items-center justify-between ${small} ${className}`}>
      <span className="flex items-center gap-[0.5em] text-[1.15em] font-semibold tracking-[-0.02em]">{brand}</span>
      <span className="flex items-center gap-[clamp(8px,2.6cqw,24px)]">
        {links.map((l, i) => (
          <span key={l} className={`opacity-75 ${i > 1 ? 'hidden @md:inline' : ''}`}>
            {l}
          </span>
        ))}
        {cta && <span className={`rounded-full px-[1.1em] py-[0.55em] font-medium ${ctaClass}`}>{cta}</span>}
      </span>
    </div>
  );
}

function AiSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="ai" />
      <div className="absolute inset-0 flex flex-col p-[4.2cqw] text-white">
        <Nav
          brand={
            <>
              <svg viewBox="0 0 24 24" className="size-[1.2em]" aria-hidden="true">
                <path d="M12 2.5c.6 5 4.5 8.9 9.5 9.5-5 .6-8.9 4.5-9.5 9.5-.6-5-4.5-8.9-9.5-9.5 5-.6 8.9-4.5 9.5-9.5Z" fill="currentColor" />
              </svg>
              Lumen
            </>
          }
          links={['Product', 'Research', 'Pricing']}
          cta="Sign in"
          ctaClass="bg-white/12 ring-1 ring-white/25"
        />
        <div className="m-auto flex flex-col items-center text-center">
          <span className={`${small} rounded-full bg-white/10 px-[1em] py-[0.4em] ring-1 ring-white/20`}>New · Lumen 2 is here</span>
          <p className="mt-[2.4cqw] max-w-[14ch] text-[6.4cqw] leading-[0.98] font-medium tracking-[-0.045em]">Research at the speed of thought.</p>
          <p className={`mt-[2cqw] hidden max-w-[42ch] text-white/70 @sm:block ${small}`}>Ask anything. Lumen reads the papers and shows its sources.</p>
          <div className={`mt-[3cqw] flex gap-[1.4cqw] font-medium ${small}`}>
            <span className="rounded-full bg-white px-[1.3em] py-[0.7em] text-[#0b0d1a]">Start free</span>
            <span className="rounded-full px-[1.3em] py-[0.7em] ring-1 ring-white/30">Watch demo</span>
          </div>
        </div>
        <div className={`hidden items-center justify-center gap-[4cqw] text-white/45 @md:flex ${small}`}>
          <span>Trusted by</span>
          {['Halcyon', 'Kite', 'Parallel', 'Orbit'].map((n) => (
            <span key={n} className="text-[1.1em] font-semibold tracking-[-0.02em] text-white/55">
              {n}
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

function PricingSite({ slot }: { slot: Slot }) {
  const plans = [
    { name: 'Starter', price: '$0', note: 'For one person', dark: false },
    { name: 'Pro', price: '$12', note: 'Unlimited notes', dark: true },
    { name: 'Team', price: '$29', note: 'Shared spaces', dark: false },
  ];
  return (
    <>
      <Backdrop slot={slot} name="pricing" />
      <div className="absolute inset-0 flex flex-col p-[4.2cqw] text-[#1d1b30]">
        <Nav brand="Fieldnote" links={['Product', 'Pricing', 'Blog']} cta="Try it free" ctaClass="bg-[#1d1b30] text-white" />
        <div className="mt-[4.4cqw] text-center">
          <p className="text-[5.4cqw] leading-none font-medium tracking-[-0.045em]">Simple pricing.</p>
          <p className={`mt-[1.2cqw] text-[#1d1b30]/65 ${small}`}>Start free. Upgrade when your team grows.</p>
        </div>
        <div className="mx-auto mt-auto grid w-full max-w-[88%] grid-cols-3 gap-[1.8cqw]">
          {plans.map((p) => (
            <div
              key={p.name}
              className={`rounded-[2.2cqw] p-[2.4cqw] ${small} ${p.dark ? 'bg-[#1d1b30] text-white shadow-[0_20px_40px_-20px_rgb(29_27_48/0.6)]' : 'bg-white/70 backdrop-blur-md'}`}
            >
              <p className="font-medium opacity-75">{p.name}</p>
              <p className="mt-[0.6cqw] text-[4.4cqw] leading-none font-medium tracking-[-0.04em]">
                {p.price}
                <span className="text-[0.32em] font-normal tracking-normal opacity-60"> / mo</span>
              </p>
              <p className="mt-[1cqw] hidden opacity-65 @md:block">{p.note}</p>
              <p className={`mt-[1.6cqw] rounded-full py-[0.55em] text-center font-medium ${p.dark ? 'bg-white text-[#1d1b30]' : 'bg-[#1d1b30]/8'}`}>Choose</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function PortfolioSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="portfolio" />
      <div className="absolute inset-y-0 left-0 flex w-[44%] flex-col bg-[#f4efe6] p-[4cqw] text-[#111114]">
        <p className={`font-semibold tracking-[0.14em] uppercase ${small}`}>Ono Studio</p>
        <p className="mt-auto font-serif text-[9cqw] leading-[0.9] italic">Ono.</p>
        <p className={`mt-[1.6cqw] max-w-[24ch] text-[#111114]/70 ${small}`}>Independent design studio. Identities, websites and packaging.</p>
        <div className={`mt-[2.6cqw] border-t border-[#111114]/15 ${small}`}>
          {[
            ['01', 'Halcyon', 'Identity'],
            ['02', 'Kite', 'Website'],
            ['03', 'Field', 'Packaging'],
          ].map(([n, name, what]) => (
            <p key={n} className="flex justify-between border-b border-[#111114]/15 py-[0.8cqw]">
              <span>
                <span className="opacity-45">{n}</span>&nbsp;&nbsp;{name}
              </span>
              <span className="opacity-55">{what}</span>
            </p>
          ))}
        </div>
      </div>
      <span className={`absolute top-[4cqw] right-[4cqw] rounded-full bg-[#f4efe6] px-[1.1em] py-[0.55em] font-medium text-[#111114] ${small}`}>Say hello</span>
    </>
  );
}

function ShopSite({ slot }: { slot: Slot }) {
  return (
    <>
      <div className="absolute inset-y-0 left-0 w-[56%] overflow-hidden">
        <Backdrop slot={slot} name="shop" />
        {/* The product: a case and two buds, drawn in CSS. */}
        <div className="absolute inset-0 grid place-items-center">
          <div className="relative h-[22cqw] w-[28cqw] rounded-[6cqw] bg-gradient-to-b from-white to-[#ecebf2] shadow-[0_3cqw_5cqw_-2cqw_rgb(60_40_120/0.35),inset_0_-0.6cqw_1cqw_rgb(0_0_0/0.06)]">
            <span className="absolute inset-x-[10%] top-[38%] h-px bg-black/10" />
            <span className="absolute top-[18%] left-[22%] h-[7cqw] w-[4.4cqw] rounded-full bg-white shadow-[0_0.8cqw_1.4cqw_rgb(60_40_120/0.25)]" />
            <span className="absolute top-[18%] right-[22%] h-[7cqw] w-[4.4cqw] rounded-full bg-white shadow-[0_0.8cqw_1.4cqw_rgb(60_40_120/0.25)]" />
          </div>
        </div>
      </div>
      <div className="absolute inset-y-0 right-0 flex w-[44%] flex-col bg-white p-[4cqw] text-[#151421]">
        <div className={`flex justify-between ${small}`}>
          <span className="font-semibold tracking-[0.2em]">HALO</span>
          <span className="opacity-60">Bag (1)</span>
        </div>
        <div className="my-auto">
          <p className={`text-[#151421]/55 ${small}`}>Wireless earbuds</p>
          <p className="mt-[0.6cqw] text-[5cqw] leading-none font-medium tracking-[-0.04em]">Halo Buds</p>
          <p className="mt-[1.4cqw] text-[3cqw] font-medium">$149</p>
          <div className="mt-[2cqw] flex gap-[1cqw]">
            {['#f3f2f7', '#1b1a24', '#c9b6ff'].map((c, i) => (
              <span key={c} className={`size-[3cqw] rounded-full ${i === 0 ? 'ring-2 ring-[#151421] ring-offset-2' : ''}`} style={{ background: c, boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.1)' }} />
            ))}
          </div>
          <p className={`mt-[2.6cqw] rounded-full bg-[#151421] py-[0.8em] text-center font-medium text-white ${small}`}>Add to bag</p>
          <p className={`mt-[1.2cqw] hidden text-center text-[#151421]/55 @md:block ${small}`}>Free shipping and returns</p>
        </div>
      </div>
    </>
  );
}

function FestivalSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="festival" />
      <div className="absolute inset-0 flex flex-col p-[4.2cqw] text-white">
        <Nav brand="Afterglow" links={['Lineup', 'Tickets', 'Info']} cta="Get tickets" ctaClass="bg-white text-[#2a0f45]" />
        <div className="mt-[4cqw] text-center">
          <p className={`tracking-[0.3em] uppercase opacity-80 ${small}`}>12 – 14 June 2027</p>
          <p className="mt-[1cqw] text-[11cqw] leading-[0.85] font-semibold tracking-[-0.05em]" style={{ fontVariationSettings: "'wdth' 78" }}>
            AFTERGLOW
          </p>
          <p className={`mx-auto mt-[2cqw] max-w-[50ch] text-white/85 ${small}`}>Mira Vale · The Lanterns · Kōji · Sundial · Polar Youth</p>
        </div>
      </div>
    </>
  );
}

function FintechSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="fintech" />
      <div className="absolute inset-0 flex flex-col p-[4.2cqw] text-white">
        <Nav brand="Pennant" links={['Personal', 'Business', 'Rates']} cta="Open account" ctaClass="bg-[#7cf2d0] text-[#06221f]" />
        <div className="my-auto flex items-center justify-between gap-[4cqw]">
          <div className="max-w-[52%]">
            <p className="text-[5.8cqw] leading-[0.98] font-medium tracking-[-0.045em]">Money that moves with you.</p>
            <p className={`mt-[1.8cqw] hidden text-white/70 @sm:block ${small}`}>Spend, save and send in 40 currencies. No hidden fees.</p>
          </div>
          <div className={`w-[36%] rounded-[2.6cqw] bg-[#03101a]/55 p-[2.4cqw] ring-1 ring-white/12 backdrop-blur-md ${small}`}>
            <p className="opacity-65">Balance</p>
            <p className="mt-[0.4cqw] text-[3.6cqw] leading-none font-medium tracking-[-0.03em]">$12,480.20</p>
            <svg viewBox="0 0 100 32" className="mt-[1.6cqw] w-full" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 26 L12 22 L24 24 L36 15 L48 18 L60 10 L72 13 L84 6 L100 8" fill="none" stroke="#7cf2d0" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="mt-[1.4cqw] hidden space-y-[0.8cqw] @md:block">
              <p className="flex justify-between">
                <span className="opacity-75">Coffee</span>
                <span>−$4.20</span>
              </p>
              <p className="flex justify-between">
                <span className="opacity-75">Salary</span>
                <span className="text-[#7cf2d0]">+$3,200</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function DevSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="devtool" />
      <div className="absolute inset-0 flex flex-col p-[4.2cqw] text-white">
        <Nav
          brand={
            <>
              <span className="grid size-[1.3em] place-items-center rounded-[0.3em] bg-[#3ddbd9] text-[0.8em] font-bold text-[#06080d]">Q</span>
              Quanta
            </>
          }
          links={['Docs', 'Changelog', 'GitHub']}
          cta="v4.2"
          ctaClass="font-mono bg-white/10 ring-1 ring-white/20"
        />
        <div className="my-auto">
          <p className="max-w-[16ch] text-[5.8cqw] leading-[0.98] font-medium tracking-[-0.045em]">Deploy to the edge in one command.</p>
          <div className="mt-[3cqw] w-[min(100%,60cqw)] overflow-hidden rounded-[1.6cqw] bg-[#0b0f17]/85 ring-1 ring-white/10 backdrop-blur">
            <div className="flex gap-[0.8cqw] border-b border-white/10 px-[1.8cqw] py-[1.2cqw]">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-[1.2cqw] rounded-full bg-white/20" />
              ))}
            </div>
            <div className={`space-y-[0.7cqw] px-[1.8cqw] py-[1.6cqw] font-mono ${small}`}>
              <p>
                <span className="text-[#3ddbd9]">$</span> npm create quanta@latest
              </p>
              <p className="text-white/55">Building 42 routes…</p>
              <p className="text-[#7cf2d0]">✓ Live in 1.2 s</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function WaitlistSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="waitlist" />
      {/* A soft dark glow behind the words, so the blobs never sit right under them. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_46%_42%_at_50%_58%,rgb(29_6_56/0.72),transparent)]" />
      <div className="absolute inset-0 flex flex-col items-center p-[4.2cqw] text-center text-[#fff4e0]">
        <p className={`font-semibold tracking-[0.2em] uppercase ${small}`}>Orbit</p>
        <div className="my-auto flex flex-col items-center">
          <p className={`opacity-80 ${small}`}>Coming spring 2027</p>
          <p className="mt-[1.2cqw] max-w-[13ch] text-[6.2cqw] leading-[0.98] font-medium tracking-[-0.045em]">Something warm is on its way.</p>
          <div className={`mt-[3cqw] flex w-[min(100%,54cqw)] items-center gap-[1cqw] rounded-full bg-white/15 p-[0.8cqw] ring-1 ring-white/25 backdrop-blur-md ${small}`}>
            <span className="flex-1 pl-[1.2em] text-left text-white/60">you@example.com</span>
            <span className="rounded-full bg-[#fff4e0] px-[1.2em] py-[0.65em] font-medium text-[#3a0d2e]">Join the waitlist</span>
          </div>
          <p className={`mt-[1.6cqw] hidden opacity-70 @sm:block ${small}`}>2,481 people are waiting</p>
        </div>
      </div>
    </>
  );
}

function RestaurantSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="restaurant" />
      {/* Darker in the middle, so the gold veins stay behind the words rather than through them. */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(16_12_10/0.6),transparent_26%),radial-gradient(ellipse_55%_62%_at_50%_55%,rgb(16_12_10/0.8),rgb(16_12_10/0.3))]" />
      <div className="absolute inset-0 flex flex-col p-[4.2cqw] text-[#efe3d0]">
        <Nav
          brand={<span className="font-serif text-[1.35em] font-normal tracking-normal italic">Sable</span>}
          links={['Menu', 'Wine', 'Private dining']}
          cta="Reserve"
          ctaClass="ring-1 ring-[#b08d6a]"
        />
        <div className="m-auto flex flex-col items-center text-center">
          <p className={`tracking-[0.3em] text-[#c9a57f] uppercase ${small}`}>Wood-fired kitchen · Wine bar</p>
          <p className="mt-[1.2cqw] font-serif text-[12cqw] leading-[0.85] italic">Sable</p>
          <p className={`mt-[1.6cqw] hidden max-w-[38ch] text-[#efe3d0]/75 @sm:block ${small}`}>Seasonal plates cooked over oak, and a cellar of small‑grower wines.</p>
          <div className={`mt-[3cqw] flex gap-[1.4cqw] font-medium ${small}`}>
            <span className="rounded-full bg-[#efe3d0] px-[1.4em] py-[0.7em] text-[#1a1614]">Book a table</span>
            <span className="rounded-full px-[1.4em] py-[0.7em] ring-1 ring-[#efe3d0]/40">See the menu</span>
          </div>
        </div>
        <p className={`hidden text-center text-[#efe3d0]/60 @md:block ${small}`}>Open Tuesday to Sunday, 6 pm until late</p>
      </div>
    </>
  );
}

function PhotographerSite({ slot }: { slot: Slot }) {
  return (
    <>
      <Backdrop slot={slot} name="photographer" />
      {/* A little shade at the top and bottom edges, where the words sit on the picture. */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(8_14_26/0.55),rgb(8_14_26/0.12)_24%,transparent_34%,transparent_52%,rgb(8_12_6/0.6))]" />
      <div className="absolute inset-0 flex flex-col p-[4.2cqw] text-white">
        <Nav brand="Mara Lind" links={['Work', 'Prints', 'Journal']} cta="Contact" ctaClass="bg-white text-[#10151f]" />
        <div className="mt-auto flex items-end justify-between gap-[4cqw]">
          <div>
            <p className={`opacity-85 ${small}`}>Landscape photographer</p>
            <p className="mt-[0.8cqw] text-[7cqw] leading-[0.92] font-medium tracking-[-0.045em]">Weather, mostly.</p>
          </div>
          <div className={`flex flex-col items-end gap-[1cqw] ${small}`}>
            <p className="hidden opacity-75 @md:block">Above the clouds, 2026</p>
            <div className="flex items-center gap-[1.2cqw]">
              <span className="font-mono opacity-85">01 / 24</span>
              <span className="grid size-[2.6em] place-items-center rounded-full ring-1 ring-white/45">←</span>
              <span className="grid size-[2.6em] place-items-center rounded-full bg-white text-[#10151f]">→</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
