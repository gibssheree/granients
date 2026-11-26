import { useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleHelp, Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import { PLAYGROUND_HELP } from '@/engine/playground';
import { IconButton, Popover, usePopover, cx } from './controls';

interface Props {
  /** The code the layer is using now. */
  code: string;
  /** Apply new code (called while typing, after a short pause, and on Cmd/Ctrl+Enter). */
  onApply(code: string): void;
  /** Compile error for this layer, if any. */
  error: string | null;
  /** Put back the code the layer started with. */
  onReset(): void;
  canReset: boolean;
  expanded?: boolean;
  onToggleExpand(): void;
  className?: string;
}

const APPLY_DELAY = 450;

/** A plain-text GLSL editor with line numbers, live apply and readable compile errors. */
export function CodeEditor({ code, onApply, error, onReset, canReset, expanded, onToggleExpand, className }: Props) {
  const [draft, setDraft] = useState(code);
  const applied = useRef(code);
  const area = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const help = usePopover();

  // Follow outside changes (undo, reset, another editor) unless the user has unapplied typing.
  useEffect(() => {
    if (code !== applied.current) {
      applied.current = code;
      setDraft(code);
    }
  }, [code]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const apply = (text: string) => {
    clearTimeout(timer.current);
    if (text === applied.current) return;
    applied.current = text;
    onApply(text);
  };

  const change = (text: string) => {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(text), APPLY_DELAY);
  };

  const goToLine = (line: number) => {
    const el = area.current;
    if (!el) return;
    const lines = draft.split('\n');
    const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
    el.focus();
    el.setSelectionRange(start, start + (lines[line - 1]?.length ?? 0));
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 16;
    el.scrollTop = Math.max(0, (line - 4) * lineHeight);
  };

  const lineCount = draft.split('\n').length;
  const errorLines = new Set([...(error ?? '').matchAll(/Line (\d+):/g)].map((m) => Number(m[1])));

  return (
    <div className={cx('flex min-h-0 flex-col gap-1.5', className)}>
      <div className="flex items-center gap-0.5">
        <span className="min-w-0 flex-1 truncate text-[11px] text-fg-3">GLSL · applies as you type · ⌘↵ to apply now</span>
        <IconButton ref={help.anchor} label="What the code can use" small on={help.open} onClick={help.toggle}>
          <CircleHelp size={13} />
        </IconButton>
        <IconButton label="Put back the starting code" small disabled={!canReset} onClick={onReset}>
          <RotateCcw size={12} />
        </IconButton>
        <IconButton label={expanded ? 'Back to the side panel' : 'Edit in a larger editor under the canvas'} small onClick={onToggleExpand}>
          {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
        </IconButton>
      </div>

      <div className={cx('relative flex min-h-0 flex-1 overflow-hidden rounded-[7px] bg-bg ring-1', error ? 'ring-danger/60' : 'ring-line-2')}>
        <div ref={gutter} aria-hidden="true" className="w-[34px] flex-none select-none overflow-hidden border-r border-line py-2 pr-1.5 text-right font-mono text-[11px] leading-[16px] text-fg-3">
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className={cx(errorLines.has(i + 1) && 'text-danger')}>
              {i + 1}
            </div>
          ))}
        </div>
        <textarea
          ref={area}
          aria-label="Shader code"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          value={draft}
          className="min-h-0 flex-1 resize-none bg-transparent px-2 py-2 font-mono text-[11px] leading-[16px] text-fg outline-none [tab-size:2]"
          onScroll={(e) => {
            if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
          }}
          onChange={(e) => change(e.currentTarget.value)}
          onBlur={() => apply(draft)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              apply(draft);
              return;
            }
            if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
              e.preventDefault();
              const el = e.currentTarget;
              const { selectionStart: s, selectionEnd: end } = el;
              if (e.shiftKey) {
                const lineStart = draft.lastIndexOf('\n', s - 1) + 1;
                if (draft.startsWith('  ', lineStart)) {
                  const next = draft.slice(0, lineStart) + draft.slice(lineStart + 2);
                  change(next);
                  requestAnimationFrame(() => el.setSelectionRange(Math.max(lineStart, s - 2), Math.max(lineStart, end - 2)));
                }
                return;
              }
              const next = `${draft.slice(0, s)}  ${draft.slice(end)}`;
              change(next);
              requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
            } else if (e.key === 'Enter' && !e.shiftKey) {
              // Keep the current line's indentation.
              const el = e.currentTarget;
              const { selectionStart: s, selectionEnd: end } = el;
              const lineStart = draft.lastIndexOf('\n', s - 1) + 1;
              const indent = /^[ \t]*/.exec(draft.slice(lineStart))![0];
              const extra = draft.slice(lineStart, s).trimEnd().endsWith('{') ? '  ' : '';
              if (!indent && !extra) return;
              e.preventDefault();
              const insert = `\n${indent}${extra}`;
              change(draft.slice(0, s) + insert + draft.slice(end));
              requestAnimationFrame(() => el.setSelectionRange(s + insert.length, s + insert.length));
            }
          }}
        />
      </div>

      {error && (
        <div role="alert" className="flex max-h-[96px] flex-none gap-1.5 overflow-auto rounded-[7px] bg-danger/10 px-2 py-1.5 text-[11px] leading-snug text-danger">
          <CircleAlert size={13} className="mt-px flex-none" />
          <div className="min-w-0">
            <div className="text-fg-2">Not compiled; the last working version is still showing.</div>
            {error.split('\n').map((line, i) => {
              const m = /^Line (\d+): (.*)$/.exec(line);
              return m ? (
                <button key={i} type="button" className="block text-left font-mono hover:underline" onClick={() => goToLine(Number(m[1]))}>
                  Line {m[1]}: {m[2]}
                </button>
              ) : (
                <div key={i} className="font-mono">
                  {line}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Popover open={help.open} onClose={help.close} anchor={help.anchor} placement="left-start" label="Shader reference" className="w-[340px] !p-3">
        <div className="section-title pb-2">What the code can use</div>
        <ul className="flex flex-col gap-1.5 text-[11.5px] leading-snug text-fg-2">
          {PLAYGROUND_HELP.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Popover>
    </div>
  );
}
