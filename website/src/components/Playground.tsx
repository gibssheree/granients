import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { categories, getStyle, presets, styleHref, thumb } from '../lib/catalogue';
import { PLAYGROUND_PICKS } from '../lib/picks';
import { SNIPPET_TABS, snippet } from '../lib/snippets';
import { Link, useSearchParam } from '../lib/router';
import { LiveGradient } from './LiveGradient';
import { CodeTabs } from './CodeBlock';
import { ArrowRight, Chevron, Close, Plus, Shuffle } from './icons';
import { gsap, MOTION, useGsap } from '../lib/motion';

const GRAIN = [
  { key: 'none', label: 'None', effects: [] as string[] },
  { key: 'fine', label: 'Fine', effects: ['textures/film-grain'] },
  { key: 'coarse', label: 'Coarse', effects: ['textures/grain-overlay'] },
] as const;

type Grain = (typeof GRAIN)[number]['key'];

/** Ways to preview the gradient: on its own, or inside an interface. */
const VIEWS = [
  { key: 'canvas', label: 'Canvas' },
  { key: 'site', label: 'Website' },
  { key: 'card', label: 'Card' },
  { key: 'phone', label: 'Phone' },
] as const;
type View = (typeof VIEWS)[number]['key'];

const DEFAULT_PRESET = 'gradients/mesh-gradient';
const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);
const grouped = categories
  .map((c) => ({ ...c, items: presets.filter((s) => s.category === c.key) }))
  .filter((g) => g.items.length);

export function Playground() {
  const fromUrl = useSearchParam('style');
  const [preset, setPreset] = useState(() => (fromUrl && getStyle(fromUrl) && getStyle(fromUrl)!.kind !== 'effect' ? fromUrl : DEFAULT_PRESET));
  const style = getStyle(preset)!;
  /** null: the style's own colours. */
  const [custom, setCustom] = useState<string[] | null>(null);
  const [speed, setSpeed] = useState(0.8);
  const [grain, setGrain] = useState<Grain>('none');
  const [view, setView] = useState<View>('canvas');
  const ids = { speed: useId(), style: useId() };
  const box = useRef<HTMLDivElement>(null);
  useGsap(box, (mm) => {
    mm.add(MOTION, () => {
      const st = { trigger: box.current, start: 'top 78%' };
      gsap.from('.pg-stage', { y: 80, scale: 0.94, opacity: 0, duration: 1.3, ease: 'power3.out', scrollTrigger: st });
      gsap.from('.pg-control', { y: 30, opacity: 0, stagger: 0.08, duration: 0.9, ease: 'power3.out', delay: 0.2, scrollTrigger: st });
    });
  });

  // A link like /playground?style=liquid/lava-lamp opens that style here.
  useEffect(() => {
    if (fromUrl && fromUrl !== preset && getStyle(fromUrl) && getStyle(fromUrl)!.kind !== 'effect') choose(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromUrl]);

  const choose = (id: string) => {
    setPreset(id);
    setCustom(null);
  };

  const shuffle = () => {
    const pool = presets.filter((s) => s.id !== preset);
    choose(pool[Math.floor(Math.random() * pool.length)].id);
  };

  const own = style.colors.filter(isHex);
  const shown = custom ?? own;
  const fixedColours = own.length === 0;
  const effects = GRAIN.find((g) => g.key === grain)!.effects;

  const setColour = (i: number, value: string) => setCustom(shown.map((c, k) => (k === i ? value : c)));
  const addColour = () => setCustom([...shown, shown[shown.length - 1] ?? '#ffffff']);
  const removeColour = (i: number) => setCustom(shown.filter((_, k) => k !== i));

  const code = useMemo(() => {
    const o = { preset, colors: custom ?? undefined, effects: effects.length ? [...effects] : undefined, speed };
    return SNIPPET_TABS.map((t) => ({ key: t.key, label: t.label, lang: t.lang, code: snippet(t.key, o) }));
  }, [preset, custom, effects, speed]);

  return (
    <div ref={box} className="grid-12 gap-y-6">
      {/* Preview */}
      <div className="col-span-12 lg:col-span-8">
        <div className="pg-stage" data-view={view}>
          <LiveGradient
            preset={preset}
            colors={custom ?? undefined}
            effects={effects.length ? [...effects] : undefined}
            speed={speed}
            poster={grain === 'none' && !custom ? thumb(preset) : undefined}
            className="pg-live"
            role="img"
            aria-label={`Live preview of ${style.name}`}
          >
            <ViewOverlay view={view} />
          </LiveGradient>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div role="radiogroup" aria-label="Preview as" className="flex gap-1 rounded-full bg-night-2 p-1">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                role="radio"
                aria-checked={view === v.key}
                onClick={() => setView(v.key)}
                className={`h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors ${view === v.key ? 'bg-snow text-ink' : 'text-snow-2 hover:text-snow'}`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <Link href={styleHref(preset)} className="link-arrow text-[14px] text-snow-2 hover:text-snow">
            {style.name} <ArrowRight />
          </Link>
        </div>
      </div>

      {/* Controls */}
      <div className="col-span-12 flex flex-col gap-8 lg:col-span-4 lg:pl-4">
        <Control label="Style" htmlFor={ids.style} aside={<button type="button" onClick={shuffle} className="inline-flex items-center gap-1.5 text-[13px] text-snow-2 transition-colors hover:text-snow"><Shuffle /> Shuffle</button>}>
          <div className="relative">
            <select id={ids.style} value={preset} onChange={(e) => choose(e.target.value)} className="field cursor-pointer appearance-none bg-night-2 pr-10">
              {grouped.map((g) => (
                <optgroup key={g.key} label={g.title}>
                  {g.items.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <Chevron className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 opacity-60" />
          </div>
          <div className="mt-3 grid grid-cols-6 gap-2" role="group" aria-label="Quick picks">
            {PLAYGROUND_PICKS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => choose(id)}
                aria-pressed={preset === id}
                aria-label={getStyle(id)!.name}
                title={getStyle(id)!.name}
                className={`plate aspect-[4/3] rounded-md ring-offset-2 ring-offset-night transition-shadow ${preset === id ? 'ring-1 ring-snow' : 'hover:ring-1 hover:ring-snow/40'}`}
              >
                <img src={thumb(id)} alt="" loading="lazy" width={640} height={400} />
              </button>
            ))}
          </div>
        </Control>

        <Control
          label="Colours"
          aside={
            custom ? (
              <button type="button" onClick={() => setCustom(null)} className="text-[13px] text-snow-2 transition-colors hover:text-snow">
                Reset
              </button>
            ) : (
              <span className="text-[13px] text-snow-3">Default</span>
            )
          }
        >
          {fixedColours ? (
            <p className="text-[14px] text-snow-2">This style has fixed colours.</p>
          ) : (
            <ul className="flex flex-wrap gap-2.5">
              {shown.map((c, i) => (
                <li key={i} className="group relative">
                  <label className="block cursor-pointer">
                    <span className="block size-11 rounded-lg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]" style={{ background: c }} />
                    <input type="color" value={c} onChange={(e) => setColour(i, e.target.value)} className="sr-only" aria-label={`Colour ${i + 1}, ${c}`} />
                    <span className="mt-1.5 block text-center font-mono text-[10.5px] text-snow-3 uppercase">{c.slice(1)}</span>
                  </label>
                  {shown.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeColour(i)}
                      aria-label={`Remove colour ${i + 1}`}
                      className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-snow text-ink opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                    >
                      <Close className="size-3" />
                    </button>
                  )}
                </li>
              ))}
              {shown.length < 6 && (
                <li>
                  <button type="button" onClick={addColour} aria-label="Add a colour" className="grid size-11 place-items-center rounded-lg border border-dashed border-[var(--line-strong)] text-snow-2 transition-colors hover:border-snow hover:text-snow">
                    <Plus />
                  </button>
                </li>
              )}
            </ul>
          )}
        </Control>

        <Control label="Speed" htmlFor={ids.speed} aside={<span className="font-mono text-[13px] tnum text-snow-2">{speed.toFixed(2)}×</span>}>
          <input id={ids.speed} type="range" min={0} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="range text-snow" />
          <div className="mt-1 flex justify-between font-mono text-[11px] text-snow-3">
            <span>0</span>
            <span>2×</span>
          </div>
        </Control>

        <Control label="Grain">
          <div role="radiogroup" aria-label="Grain" className="grid grid-cols-3 rounded-full border border-[var(--line-strong)] p-1">
            {GRAIN.map((g) => (
              <button
                key={g.key}
                type="button"
                role="radio"
                aria-checked={grain === g.key}
                onClick={() => setGrain(g.key)}
                className={`h-9 rounded-full text-[14px] font-medium transition-colors ${grain === g.key ? 'bg-snow text-ink' : 'text-snow-2 hover:text-snow'}`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </Control>
      </div>

      {/* Code */}
      <div className="col-span-12 mt-6 min-w-0 lg:col-span-8">
        <CodeTabs tabs={code} label="Code for this gradient" />
      </div>
    </div>
  );
}

function Control({ label, htmlFor, aside, children }: { label: string; htmlFor?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  const Tag = htmlFor ? 'label' : 'p';
  return (
    <div className="pg-control">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <Tag {...(htmlFor ? { htmlFor } : {})} className="text-[14px] font-medium text-snow">
          {label}
        </Tag>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** Interface drawn over the live gradient for each preview mode. */
function ViewOverlay({ view }: { view: View }) {
  if (view === 'site')
    return (
      <div className="pg-overlay flex flex-col text-white">
        <div className="flex items-center gap-1.5 bg-black/35 px-3 py-2">
          <span className="size-2 rounded-full bg-white/50" />
          <span className="size-2 rounded-full bg-white/50" />
          <span className="size-2 rounded-full bg-white/50" />
          <span className="ml-2 h-4 w-40 rounded bg-white/15" />
        </div>
        <div className="flex items-center justify-between px-[6%] pt-[3%] text-[12px]">
          <span className="font-semibold">Product</span>
          <span className="hidden gap-4 opacity-80 sm:flex">
            <span>Features</span>
            <span>Pricing</span>
            <span>Docs</span>
          </span>
        </div>
        <div className="mt-auto px-[6%] pb-[7%] [text-shadow:0_1px_24px_rgb(0_0_0/0.25)]">
          <p className="max-w-[13ch] text-[clamp(1.6rem,4vw,3.25rem)] leading-[0.98] font-medium tracking-[-0.04em]">Your product, in motion.</p>
          <div className="mt-4 flex gap-2 text-[12px] font-medium [text-shadow:none]">
            <span className="rounded-full bg-white px-3.5 py-1.5 text-ink">Get started</span>
            <span className="rounded-full bg-black/30 px-3.5 py-1.5">Learn more</span>
          </div>
        </div>
      </div>
    );
  if (view === 'card')
    return (
      <div className="pg-overlay flex flex-col justify-between p-[6%] text-white [text-shadow:0_1px_12px_rgb(0_0_0/0.25)]">
        <div className="flex items-start justify-between">
          <span className="text-[13px] font-semibold">Member</span>
          <span className="h-6 w-8 rounded-md bg-white/35 ring-1 ring-white/30" />
        </div>
        <div>
          <p className="font-mono text-[13px] tracking-[0.12em]">•••• 4821</p>
          <p className="mt-1 text-[11px] opacity-80">Valid thru 11/29</p>
        </div>
      </div>
    );
  if (view === 'phone')
    return (
      <div className="pg-overlay text-center text-white [text-shadow:0_1px_16px_rgb(0_0_0/0.3)]">
        <span className="absolute top-[3%] left-1/2 h-[3.2%] w-[32%] -translate-x-1/2 rounded-full bg-black" />
        <p className="mt-[24%] text-[11px] font-medium opacity-85">Friday 27 November</p>
        <p className="text-[clamp(2.2rem,4.2vw,3.4rem)] leading-none font-medium tracking-[-0.04em]">9:41</p>
      </div>
    );
  return null;
}
