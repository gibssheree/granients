import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { getStyle, styleHref, thumb } from '../lib/catalogue';
import { STYLE_COUNT } from '../lib/site';
import { MOODS } from '../lib/picks';
import { Link } from '../lib/router';
import { LiveGradient } from './LiveGradient';
import { StyleCard } from './StyleCard';
import { ArrowRight } from './icons';
import { gsap, MOTION, useGsap } from '../lib/motion';

/** Mood list on the left, the chosen mood's lead style live on the right. */
export function Moods() {
  const [active, setActive] = useState(0);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useGsap(box, (mm) => {
    mm.add(MOTION, () => {
      const st = { trigger: box.current, start: 'top 75%' };
      gsap.from('[role=tab]', { x: -40, opacity: 0, stagger: 0.06, duration: 0.9, ease: 'power3.out', scrollTrigger: st });
      gsap.from('.mood-plate', { scale: 0.9, opacity: 0, duration: 1.3, ease: 'power3.out', scrollTrigger: st });
    });
  });
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const mood = MOODS[active];
  const [leadId, ...alts] = mood.ids;
  const lead = getStyle(leadId)!;

  const onKey = (e: KeyboardEvent, i: number) => {
    const keys: Record<string, number> = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: MOODS.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = (keys[e.key] + MOODS.length) % MOODS.length;
    setActive(next);
    refs.current[next]?.focus();
  };

  return (
    <div ref={box} className="grid-12 gap-y-10">
      <div role="tablist" aria-label="Moods" aria-orientation="vertical" className="no-scrollbar col-span-12 -mx-[var(--gutter)] flex gap-2 overflow-x-auto px-[var(--gutter)] lg:col-span-4 lg:mx-0 lg:block lg:overflow-visible lg:border-t lg:border-[var(--line)] lg:px-0">
        {MOODS.map((m, i) => (
          <button
            key={m.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            id={`${id}-${m.key}`}
            aria-selected={i === active}
            aria-controls={`${id}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
            className={`group shrink-0 transition-colors max-lg:inline-flex max-lg:h-9 max-lg:items-center max-lg:rounded-full max-lg:border max-lg:border-[var(--line)] max-lg:px-3.5 max-lg:text-[14px] lg:flex lg:w-full lg:items-baseline lg:justify-between lg:border-b lg:border-[var(--line)] lg:py-[18px] lg:text-left ${
              i === active ? 'max-lg:!border-ink max-lg:bg-ink max-lg:text-paper lg:text-ink' : 'lg:text-ink-3 lg:hover:text-ink'
            }`}
          >
            <span className="lg:text-[clamp(1.35rem,1.9vw,1.75rem)] lg:font-medium lg:tracking-[-0.03em]">{m.title}</span>
            <span className="label tnum hidden lg:inline">{String(i + 1).padStart(2, '0')}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${mood.key}`} className="col-span-12 lg:col-span-8">
        <Link href={styleHref(lead.id)} className="mood-plate block rounded-xl" aria-label={`${lead.name}, open the style`}>
          <LiveGradient preset={lead.id} poster={thumb(lead.id)} speed={0.8} className="plate aspect-[16/10] w-full rounded-xl" />
        </Link>
        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
          <p>
            <span className="font-medium">{lead.name}</span> <span className="label ml-2">{lead.id}</span>
          </p>
          <p className="muted text-[15px]">{mood.note}</p>
        </div>
        <div className="mt-10 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
          {alts.map((a) => (
            <StyleCard key={a} style={getStyle(a)!} size="sm" />
          ))}
        </div>
        <Link href="/styles" className="link-arrow mt-10 text-[15px]">
          All {STYLE_COUNT} styles <ArrowRight />
        </Link>
      </div>
    </div>
  );
}
