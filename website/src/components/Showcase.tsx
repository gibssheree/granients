import { useRef, type ReactNode, type RefObject } from 'react';
import { Link } from '../lib/router';
import { styleHref } from '../lib/site';
import { gsap, MOTION, ScrollTrigger, useGsap } from '../lib/motion';
import { SectionHead } from './Chrome';
import { useHoverLive } from './HoverLive';
import { ArrowUpRight } from './icons';
import logo from '../logo.svg';

type Slot = RefObject<HTMLDivElement | null>;

/**
 * Each tile is the interface itself: the style fills it, and real interface type sits on top. The
 * pictures are stills from the package's snapshot() (website/scripts/render.html); hovering a tile
 * plays the style live in it, with the same colours.
 */
const TILES: { area: string; title: string; style: string; id: string; colors: string[]; ui: (slot: Slot) => ReactNode }[] = [
  { area: 'site', title: 'Landing page', style: 'Mesh Gradient', id: 'gradients/mesh-gradient', colors: ['#ffd6c9', '#ffb38a', '#b9a7ff', '#7fd4ff', '#f6efe6'], ui: (s) => <SiteTile slot={s} /> },
  { area: 'phone', title: 'Lock screen', style: 'Aurora Borealis', id: 'nature/aurora-borealis', colors: ['#19ff8c', '#1fe0b0', '#7a5cff', '#ff4fa0'], ui: (s) => <LockTile slot={s} /> },
  { area: 'card', title: 'Membership card', style: 'Holographic Gradient', id: 'gradients/holographic-gradient', colors: ['#dfe4ee', '#b9c2d6', '#f2eefc', '#c8d6e8'], ui: (s) => <CardTile slot={s} /> },
  { area: 'email', title: 'Email header', style: 'Fluid Gradient', id: 'gradients/fluid-gradient', colors: ['#12063b', '#5b2bff', '#ff3d9a', '#ffb86b', '#fff1d0'], ui: (s) => <EmailTile slot={s} /> },
  { area: 'album', title: 'Cover art', style: 'Noise Gradient', id: 'gradients/noise-gradient', colors: ['#0b1026', '#2b3ea8', '#b455d6', '#ffb37a', '#fff4d6'], ui: (s) => <CoverTile slot={s} /> },
  { area: 'ticket', title: 'Event ticket', style: 'Synthwave', id: 'retro/synthwave', colors: ['#0d0221', '#2b0b5e', '#7a1a8c', '#e8247c', '#ff7b47', '#ffd36b'], ui: (s) => <TicketTile slot={s} /> },
  { area: 'profile', title: 'Profile header', style: 'Animated Gradient', id: 'gradients/animated-gradient', colors: ['#ee7752', '#e73c7e', '#23a6d5', '#23d5ab'], ui: (s) => <ProfileTile slot={s} /> },
  { area: 'orb', title: 'Voice assistant', style: 'Neon Gradient', id: 'gradients/neon-gradient', colors: ['#05010f', '#3a0ca3', '#f72585', '#4cc9f0', '#b8ff3c', '#05010f'], ui: (s) => <OrbTile slot={s} /> },
  { area: 'icon', title: 'App icon', style: 'Glass Gradient', id: 'gradients/glass-gradient', colors: ['#ff5f6d', '#ffc371', '#7b61ff', '#22d3ee', '#ff4fd8'], ui: (s) => <IconTile slot={s} /> },
  { area: 'signin', title: 'Sign-in screen', style: 'Claymorphism', id: 'futuristic/claymorphism', colors: ['#ff9eb5', '#ffd27a', '#8fd3ff', '#b9a7ff', '#9ee6c0', '#ffb38a'], ui: (s) => <SignInTile slot={s} /> },
];

export function Showcase() {
  const root = useRef<HTMLElement>(null);

  useGsap(root, (mm) => {
    mm.add(MOTION, () => {
      // Tiles rise in, a few at a time, as they reach the screen.
      gsap.set('.bento-item', { y: 48, opacity: 0 });
      ScrollTrigger.batch('.bento-item', {
        start: 'top 90%',
        once: true,
        onEnter: (batch) => gsap.to(batch, { y: 0, opacity: 1, duration: 1, ease: 'power3.out', stagger: 0.09, overwrite: true }),
      });
    });
  });

  return (
    <section ref={root} aria-labelledby="showcase-title" className="section">
      <div className="wrap">
        <SectionHead
          id="showcase-title"
          className="mb-14 md:mb-20"
          label="In use"
          title={
            <>
              Use it anywhere in your UI.
              <br />
              <span className="text-ink-3">Heroes, cards, album covers and sign-in screens.</span>
            </>
          }
        />
        <div className="bento">
          {TILES.map((t) => (
            <Tile key={t.area} {...t} />
          ))}
        </div>
      </div>
    </section>
  );
}

function Tile({ area, title, style, id, colors, ui }: (typeof TILES)[number]) {
  const slot = useRef<HTMLDivElement>(null);
  const { enter, leave } = useHoverLive();
  const on = () => slot.current && enter(slot.current, id, colors);
  const off = () => slot.current && leave(slot.current);
  return (
    <Link
      href={styleHref(id)}
      className="bento-item group"
      data-tile={area}
      style={{ gridArea: area }}
      aria-label={`${title}, made with ${style}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && on()}
      onPointerLeave={off}
      onFocus={on}
      onBlur={off}
    >
      <div className="bento-tile @container" aria-hidden="true">
        {ui(slot)}
      </div>
      <div className="bento-cap text-ink-2 transition-colors group-hover:text-ink">
        <span>{style}</span>
        <ArrowUpRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </div>
    </Link>
  );
}

/** The style itself: a still, and the slot the live canvas moves into on hover. */
function Surface({ slot, still, position = '50% 50%' }: { slot: Slot; still: string; position?: string }) {
  return <div ref={slot} className="bento-bg" style={{ backgroundImage: `url(/show/${still}.webp)`, backgroundPosition: position }} />;
}

function SiteTile({ slot }: { slot: Slot }) {
  return (
    <>
      <Surface slot={slot} still="site" />
      {/* A soft deep indigo, not black, so the words sit in the pastel rather than on it. */}
      <div className="absolute inset-0 flex flex-col justify-between p-[max(20px,4.6cqw)] text-[#272350]">
        <div className="flex items-center justify-between text-[clamp(12px,1.6cqw,14px)]">
          <span className="flex items-center gap-2 font-semibold tracking-[-0.02em]">
            <img src={logo} alt="" className="size-[1.45em]" /> granients
          </span>
          <span className="flex items-center gap-[clamp(14px,2.6cqw,28px)] opacity-75">
            <span>Home</span>
            <span>About</span>
            <span className="hidden @md:inline">Styles</span>
            <span className="hidden @md:inline">Docs</span>
          </span>
        </div>
        <div>
          <p className="max-w-[11ch] text-[clamp(34px,7.6cqw,70px)] leading-[0.94] font-[450] tracking-[-0.045em]">Your product, in motion.</p>
          <div className="mt-[clamp(16px,3cqw,30px)] flex text-[clamp(12px,1.5cqw,14px)] font-medium">
            <span className="rounded-full bg-[#272350] px-[1.25em] py-[0.75em] text-white">Get started</span>
          </div>
        </div>
      </div>
    </>
  );
}

function LockTile({ slot }: { slot: Slot }) {
  return (
    <>
      <Surface slot={slot} still="phone" position="50% 38%" />
      <div className="absolute inset-0 flex flex-col items-center px-[max(16px,5cqw)] pt-[max(20px,7cqw)] pb-[max(10px,3cqw)] text-white">
        <svg width="12" height="15" viewBox="0 0 12 15" fill="none" aria-hidden="true" className="opacity-85">
          <rect x="0.75" y="6.25" width="10.5" height="8" rx="2" fill="currentColor" />
          <path d="M3 6.5V4.5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <p className="mt-[clamp(8px,2.6cqw,14px)] text-[clamp(13px,4cqw,17px)] font-medium opacity-85">Friday 27 November</p>
        <p className="text-[clamp(68px,27cqw,118px)] leading-[0.92] font-medium tracking-[-0.055em]">9:41</p>
        <div className="mt-auto w-full">
          <Notice app="Reminders" time="now" text="Ship the new homepage" />
        </div>
        <span className="mt-[clamp(10px,3.4cqw,16px)] h-[5px] w-[36%] rounded-full bg-white/85" />
      </div>
    </>
  );
}

function Notice({ app, time, text }: { app: string; time: string; text: string }) {
  return (
    <div className="rounded-[18px] bg-white/[0.16] px-3.5 py-3 text-[clamp(12px,3.3cqw,13.5px)] backdrop-blur-xl">
      <div className="flex items-center justify-between text-[0.88em] opacity-75">
        <span className="flex items-center gap-1.5">
          <span className="size-3.5 rounded-[4px] bg-white/90" />
          {app}
        </span>
        <span>{time}</span>
      </div>
      <p className="mt-1 font-medium">{text}</p>
    </div>
  );
}

function CardTile({ slot }: { slot: Slot }) {
  return (
    <>
      <Surface slot={slot} still="card" />
      <div className="absolute inset-0 flex flex-col justify-between p-[6cqw] text-ink">
        <div className="flex items-start justify-between">
          <span className="text-[clamp(14px,3.6cqw,19px)] font-semibold tracking-[-0.02em]">Member</span>
          <span className="h-[8.5cqw] w-[11.5cqw] rounded-[1.6cqw] bg-gradient-to-br from-[#f1e6bd] via-[#d6bb70] to-[#a98a46] shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" />
        </div>
        <div className="flex items-end justify-between">
          <p className="font-mono text-[clamp(13px,3.4cqw,17px)] tracking-[0.14em]">•••• 4821</p>
          <span className="flex">
            <span className="size-[7cqw] rounded-full bg-ink/80" />
            <span className="-ml-[3cqw] size-[7cqw] rounded-full bg-ink/35" />
          </span>
        </div>
      </div>
    </>
  );
}

function EmailTile({ slot }: { slot: Slot }) {
  return (
    <>
      {/* Dark on the left, light on the right: narrow crops keep the dark side behind the words. */}
      <Surface slot={slot} still="email" position="0% 50%" />
      <div className="absolute inset-0 flex flex-col justify-between p-[max(20px,4.4cqw)] text-white">
        <p className="text-[clamp(12px,1.8cqw,14px)] font-semibold tracking-[-0.01em]">The Weekly</p>
        <p className="max-w-[13ch] text-[clamp(28px,6.4cqw,54px)] leading-[0.95] font-medium tracking-[-0.045em]">What we shipped this week</p>
      </div>
    </>
  );
}

function CoverTile({ slot }: { slot: Slot }) {
  return (
    <>
      <Surface slot={slot} still="album" />
      <div className="absolute inset-0 flex flex-col justify-end p-[max(14px,5.5cqw)] text-white">
        <div className="flex items-center gap-3 rounded-[16px] bg-black/25 p-[max(10px,3.6cqw)] backdrop-blur-xl">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[clamp(14px,5.2cqw,17px)] leading-tight font-medium">Afterglow</p>
            <div className="mt-2 h-[3px] rounded-full bg-white/25">
              <div className="h-full w-[38%] rounded-full bg-white" />
            </div>
          </div>
          <span className="grid size-[clamp(34px,12cqw,44px)] shrink-0 place-items-center rounded-full bg-white text-ink">
            <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 3.3v9.4L12.5 8z" fill="currentColor" />
            </svg>
          </span>
        </div>
      </div>
    </>
  );
}

function TicketTile({ slot }: { slot: Slot }) {
  return (
    <div className="absolute inset-0 flex">
      <div className="relative w-[70%] overflow-hidden">
        <Surface slot={slot} still="ticket" position="50% 55%" />
        <div className="absolute inset-0 flex flex-col justify-between p-[max(16px,3.2cqw)] text-white">
          <p className="flex items-center gap-2 text-[clamp(10.5px,1.4cqw,12.5px)] font-semibold tracking-[0.16em] uppercase">
            <span className="size-[0.6em] rounded-full bg-[#ff5a7a] shadow-[0_0_10px_#ff5a7a]" /> Live
          </p>
          <div>
            <p className="text-[clamp(26px,5.4cqw,54px)] leading-[0.92] font-medium tracking-[-0.045em]">Night Shift</p>
            <p className="mt-[clamp(4px,1cqw,10px)] text-[clamp(11px,1.5cqw,14px)] opacity-85">Sat 14 Dec</p>
          </div>
        </div>
      </div>
      <div className="relative flex flex-1 flex-col justify-between border-l-2 border-dashed border-black/15 bg-white p-[max(14px,2.8cqw)] text-ink">
        <p className="text-[clamp(30px,6cqw,58px)] leading-none font-medium tracking-[-0.05em]">01</p>
        <div className="h-[clamp(16px,3cqw,30px)] w-full bg-[repeating-linear-gradient(90deg,#0e0e10_0_2px,transparent_2px_4px,#0e0e10_4px_5px,transparent_5px_8px,#0e0e10_8px_11px,transparent_11px_13px)]" />
      </div>
    </div>
  );
}

function ProfileTile({ slot }: { slot: Slot }) {
  return (
    <div className="absolute inset-0 flex flex-col bg-white">
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <Surface slot={slot} still="profile" />
      </div>
      <div className="px-[max(18px,3.6cqw)] pb-[max(18px,3.4cqw)]">
        <span
          className="relative -mt-[clamp(40px,7cqw,64px)] grid size-[clamp(64px,12cqw,104px)] place-items-center rounded-full border-4 border-white text-[clamp(22px,4.4cqw,38px)] font-semibold text-white"
          style={{ background: 'linear-gradient(135deg, #ee7752, #e73c7e 55%, #23a6d5)' }}
        >
          N
        </span>
        {/* The avatar's white ring is invisible on white, so the name starts where the colour does. */}
        <div className="mt-[clamp(8px,1.4cqw,14px)] flex items-center justify-between gap-4 pl-1">
          <p className="min-w-0 truncate text-[clamp(17px,2.6cqw,24px)] font-semibold tracking-[-0.02em] text-[#1f1d33]">Northwind</p>
          <span className="shrink-0 rounded-full bg-[#1f1d33]/[0.07] px-[1.3em] py-[0.7em] text-[clamp(12px,1.5cqw,14px)] font-medium text-[#1f1d33]">Follow</span>
        </div>
      </div>
    </div>
  );
}

function OrbTile({ slot }: { slot: Slot }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-[clamp(16px,6cqw,32px)] bg-[#0b0a12] text-white">
      <div className="relative size-[54cqw]">
        {/* The orb's own light, spilling round it. */}
        <div className="absolute -inset-[14%] rounded-full bg-cover bg-center opacity-55 blur-2xl" style={{ backgroundImage: 'url(/show/orb.webp)' }} />
        <div className="relative size-full overflow-hidden rounded-full shadow-[inset_0_0_24px_rgb(255_255_255/0.25)]">
          <Surface slot={slot} still="orb" />
        </div>
      </div>
      <p className="text-[clamp(13px,3.8cqw,16px)] text-white/70">Listening…</p>
    </div>
  );
}

function IconTile({ slot }: { slot: Slot }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-[clamp(10px,4cqw,18px)] bg-[#efede7]">
      <div className="relative size-[46cqw] overflow-hidden rounded-[22.5%] shadow-[0_20px_40px_-20px_rgb(20_20_40/0.5),inset_0_0_0_1px_rgb(255_255_255/0.35)]">
        <Surface slot={slot} still="icon" />
        <svg viewBox="0 0 24 24" aria-hidden="true" className="absolute inset-0 m-auto size-[42%] text-white drop-shadow-[0_2px_6px_rgb(0_0_0/0.18)]">
          <path d="M12 2.5c.6 5 4.5 8.9 9.5 9.5-5 .6-8.9 4.5-9.5 9.5-.6-5-4.5-8.9-9.5-9.5 5-.6 8.9-4.5 9.5-9.5Z" fill="currentColor" />
        </svg>
      </div>
      <p className="text-[clamp(12px,4cqw,14px)] font-medium text-ink/80">Spark</p>
    </div>
  );
}

function SignInTile({ slot }: { slot: Slot }) {
  return (
    <>
      <Surface slot={slot} still="signin" />
      <div className="absolute inset-0 grid place-items-center p-[max(16px,5cqw)]">
        <div className="w-full max-w-[300px] rounded-[20px] bg-white/70 p-[clamp(16px,4cqw,24px)] shadow-[0_24px_50px_-24px_rgb(40_30_80/0.45)] backdrop-blur-xl">
          <p className="text-[clamp(16px,2.6cqw,20px)] font-semibold tracking-[-0.02em] text-ink">Sign in</p>
          <div className="mt-4 space-y-2">
            <div className="h-9 rounded-[10px] bg-white shadow-[inset_0_0_0_1px_rgb(14_14_16/0.06)]" />
            <div className="h-9 rounded-[10px] bg-white shadow-[inset_0_0_0_1px_rgb(14_14_16/0.06)]" />
          </div>
          <div className="mt-3 grid h-9 place-items-center rounded-[10px] bg-[#2b2754] text-[13px] font-medium text-white">Continue</div>
        </div>
      </div>
    </>
  );
}
