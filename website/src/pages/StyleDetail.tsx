import { useRef, useState } from 'react';
import type { GradientHandle } from 'granients/react';
import { LiveGradient } from '../components/LiveGradient';
import { CodeTabs } from '../components/CodeBlock';
import { StyleCard } from '../components/StyleCard';
import { useCopy } from '../components/Copy';
import { ArrowLeft, ArrowRight, Check, Copy, Download, Pause, Play } from '../components/icons';
import { getStyle, KIND_LABEL, KIND_NOTE, plateNo, styleHref, styles, thumb, type StyleInfo } from '../lib/catalogue';
import { SNIPPET_TABS, snippet } from '../lib/snippets';
import { Link } from '../lib/router';
import { usePageMeta, useReducedMotion } from '../lib/hooks';
import { styleMeta } from '../lib/meta';
import { NotFound } from './NotFound';

export function StyleDetail({ id }: { id: string }) {
  const style = getStyle(id);
  return style ? <Detail style={style} /> : <NotFound />;
}

function Detail({ style }: { style: StyleInfo }) {
  const id = style.id;
  usePageMeta(styleMeta(style));
  const reduced = useReducedMotion();
  const ref = useRef<GradientHandle | null>(null);
  const [paused, setPaused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const idCopy = useCopy();

  const siblings = styles.filter((s) => s.category === style.category);
  const index = siblings.findIndex((s) => s.id === id);
  const prev = siblings[(index - 1 + siblings.length) % siblings.length];
  const next = siblings[(index + 1) % siblings.length];
  const more = [1, 2, 3].map((k) => siblings[(index + k) % siblings.length]).filter((s) => s.id !== id);

  const code = SNIPPET_TABS.map((t) => ({ key: t.key, label: t.label, lang: t.lang, code: snippet(t.key, { preset: id }) }));
  const colours = style.colors.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const isEffect = style.kind === 'effect';

  // A still at 2400 px wide, made by the package's own snapshot().
  const download = async () => {
    if (!ref.current) return;
    setSaving(true);
    try {
      const blob = await ref.current.snapshot({ width: 2400 });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${id.replace('/', '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch {
      // Without WebGL2 there is nothing to snapshot.
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="wrap pt-[calc(var(--header)+32px)] pb-32 md:pt-[calc(var(--header)+48px)]">
      <nav aria-label="Breadcrumb" className="label flex items-center gap-2">
        <Link href="/styles" className="hover:text-ink">
          Styles
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={`/styles?category=${style.category}`} className="hover:text-ink">
          {style.categoryTitle}
        </Link>
      </nav>

      <div className="grid-12 mt-6 gap-y-10">
        <div className="col-span-12 lg:col-span-8">
          <LiveGradient
            ref={ref}
            preset={id}
            paused={paused}
            poster={thumb(id)}
            onStatus={(s) => setFailed(s === 'failed')}
            className="plate aspect-[16/10] w-full rounded-xl"
            role="img"
            aria-label={style.name}
          />
          <div className="mt-3 flex items-center justify-between gap-4">
            <p className="label">
              {failed
                ? 'Still image. This style can’t play here.'
                : reduced
                  ? 'Still frame (reduced motion)'
                  : style.interactive
                    ? 'Live · follows the pointer'
                    : 'Live'}
            </p>
            <div className={`flex items-center gap-1 ${failed ? 'invisible' : ''}`}>
              {!reduced && style.animated && (
                <button type="button" onClick={() => setPaused(!paused)} aria-pressed={paused} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium hover:bg-paper-2">
                  {paused ? <Play /> : <Pause />} {paused ? 'Play' : 'Pause'}
                </button>
              )}
              <button type="button" onClick={download} disabled={saving} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium hover:bg-paper-2 disabled:opacity-50">
                <Download /> {saving ? 'Rendering…' : 'PNG'}
              </button>
            </div>
          </div>
        </div>

        <aside className="col-span-12 lg:col-span-4 lg:pl-4">
          <p className="label tnum">No. {plateNo(id)}</p>
          <h1 className="h2 mt-3">{style.name}</h1>
          <p className="lede muted mt-5">{style.description}</p>

          <dl className="mt-8 border-t border-[var(--line)] text-[15px]">
            <Row term="Id">
              <button type="button" onClick={() => idCopy.copy(id)} className="group inline-flex max-w-full items-center gap-2 font-mono text-[13.5px]" aria-label={`Copy id ${id}`}>
                <span className="truncate">{id}</span>
                <span className="opacity-40 transition-opacity group-hover:opacity-100">{idCopy.copied ? <Check /> : <Copy />}</span>
              </button>
            </Row>
            <Row term="Kind">
              {KIND_LABEL[style.kind]} <span className="muted">· {KIND_NOTE[style.kind]}</span>
            </Row>
            <Row term="Motion">{style.animated ? 'Animated' : 'Still'}</Row>
            <Row term="Pointer">{style.interactive ? 'Follows the pointer' : 'No'}</Row>
          </dl>

          {colours.length > 0 && (
            <div className="mt-8">
              <p className="label mb-3">Colours · click to copy</p>
              <ul className="flex flex-wrap gap-2">
                {colours.map((c, i) => (
                  <Swatch key={`${c}-${i}`} color={c} />
                ))}
              </ul>
            </div>
          )}

          {!isEffect && (
            <Link href={`/playground?style=${encodeURIComponent(id)}`} className="btn btn-ink mt-9">
              Open in playground <ArrowRight />
            </Link>
          )}
        </aside>
      </div>

      <section aria-labelledby="use-title" className="grid-12 mt-20 gap-y-6 md:mt-28">
        <div className="col-span-12 lg:col-span-4">
          <h2 id="use-title" className="h3">
            Code
          </h2>
          <p className="muted mt-3 max-w-[34ch] text-[15px] leading-relaxed">
            {isEffect ? 'Effects go on top of another style. ' : ''}
            <Link href="/docs#options" className="underline decoration-[var(--line-strong)] underline-offset-4 hover:decoration-current">
              All options
            </Link>
          </p>
        </div>
        <div className="col-span-12 min-w-0 lg:col-span-8">
          <CodeTabs tabs={code} label={`Code for ${style.name}`} />
        </div>
      </section>

      <nav aria-label="More styles" className="mt-24 border-t border-[var(--line)] pt-10">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="h3">More in {style.categoryTitle}</h2>
          <div className="flex items-center gap-1">
            <Link href={styleHref(prev.id)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium hover:bg-paper-2" aria-label={`Previous: ${prev.name}`}>
              <ArrowLeft /> <span className="max-sm:hidden">Previous</span>
            </Link>
            <Link href={styleHref(next.id)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium hover:bg-paper-2" aria-label={`Next: ${next.name}`}>
              <span className="max-sm:hidden">Next</span> <ArrowRight />
            </Link>
          </div>
        </div>
        <ul className="mt-8 grid grid-cols-1 gap-x-5 gap-y-10 xs:grid-cols-2 md:grid-cols-3">
          {more.map((s) => (
            <li key={s.id}>
              <StyleCard style={s} />
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-3 border-b border-[var(--line)] py-3">
      <dt className="text-ink-3">{term}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Swatch({ color }: { color: string }) {
  const { copied, copy } = useCopy(1200);
  return (
    <li>
      <button type="button" onClick={() => copy(color)} className="group flex items-center gap-2 rounded-full border border-[var(--line)] py-1 pr-3 pl-1 transition-colors hover:border-[var(--line-strong)]" aria-label={`Copy ${color}`}>
        <span className="size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]" style={{ background: color }} />
        <span className="font-mono text-[12px] uppercase">{copied ? 'Copied' : color.slice(1)}</span>
      </button>
    </li>
  );
}
