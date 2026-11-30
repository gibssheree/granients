import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { highlight, type Lang } from '../lib/highlight';
import { CopyButton } from './Copy';

/** `shown` limits how many characters are displayed (for a typing effect); copying always gives the whole code. */
export function CodeBlock({ code, lang, title, className = '', shown }: { code: string; lang: Lang; title?: ReactNode; className?: string; shown?: number }) {
  const visible = shown === undefined ? code : code.slice(0, shown);
  const typing = shown !== undefined && shown < code.length;
  return (
    <div className={`code ${className}`}>
      <div className="flex min-h-11 items-center justify-between gap-4 border-b border-white/8 pr-2 pl-[22px]">
        <span className="font-mono text-[12px] text-[#8f8e89]">{title ?? lang}</span>
        <CopyButton text={code} className="text-[#b4b3ae] hover:bg-white/6 hover:text-white" />
      </div>
      <pre>
        <code>
          {highlight(visible, lang)}
          {typing && <span className="caret" aria-hidden="true" />}
          {/* The rest of the code, invisible, so the block is its full height from the start and
              the page never moves while it types. */}
          {typing && (
            <span aria-hidden="true" className="invisible">
              {code.slice(shown)}
            </span>
          )}
        </code>
      </pre>
    </div>
  );
}

export interface CodeTab {
  key: string;
  label: string;
  code: string;
  lang: Lang;
}

/** Code with tabs (HTML, React, JavaScript …). Arrow keys move between tabs. */
/** `bodyHeight` fixes the code area's height (it scrolls inside), so switching tabs never changes the layout. */
export function CodeTabs({ tabs, initial, className = '', label = 'Code', chrome = false, bodyHeight }: { tabs: CodeTab[]; initial?: string; className?: string; label?: string; chrome?: boolean; bodyHeight?: string }) {
  const [active, setActive] = useState(initial ?? tabs[0].key);
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = tabs.find((t) => t.key === active) ?? tabs[0];

  const onKey = (e: KeyboardEvent, i: number) => {
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const next = (n + tabs.length) % tabs.length;
    setActive(tabs[next].key);
    refs.current[next]?.focus();
  };

  return (
    <div className={`code ${className}`}>
      <div className="flex min-h-11 items-center justify-between gap-4 border-b border-white/8 pr-2 pl-[22px]">
        {chrome && (
          <span className="-mr-1 flex shrink-0 gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-white/18" />
            <span className="size-2.5 rounded-full bg-white/18" />
            <span className="size-2.5 rounded-full bg-white/18" />
          </span>
        )}
        <div role="tablist" aria-label={label} className="no-scrollbar -mb-px flex min-w-0 flex-1 gap-5 overflow-x-auto">
          {tabs.map((t, i) => (
            <button
              key={t.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="tab"
              id={`${id}-tab-${t.key}`}
              aria-selected={t.key === current.key}
              aria-controls={`${id}-panel`}
              tabIndex={t.key === current.key ? 0 : -1}
              onClick={() => setActive(t.key)}
              onKeyDown={(e) => onKey(e, i)}
              className={`relative py-3 text-[13px] font-medium whitespace-nowrap transition-colors ${t.key === current.key ? 'text-[#f2f1ec] after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-current' : 'text-[#8f8e89] hover:text-[#d6d5d0]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <CopyButton text={current.code} className="shrink-0 text-[#b4b3ae] hover:bg-white/6 hover:text-white" />
      </div>
      <pre role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${current.key}`} tabIndex={0} style={bodyHeight ? { height: bodyHeight, overflowY: 'auto' } : undefined}>
        <code>{highlight(current.code, current.lang)}</code>
      </pre>
    </div>
  );
}
