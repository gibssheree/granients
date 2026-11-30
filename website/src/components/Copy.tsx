import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from './icons';

async function write(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and insecure contexts: fall back to a hidden textarea.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function useCopy(ms = 1600) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (text: string) => {
    if (await write(text)) {
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), ms);
    }
  };
  return { copied, copy };
}

/** Icon button that copies `text`. Announces the result to screen readers. */
export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const { copied, copy } = useCopy();
  return (
    <button type="button" onClick={() => copy(text)} className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors ${className}`}>
      {copied ? <Check /> : <Copy />}
      <span>{copied ? 'Copied' : label}</span>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied to clipboard' : ''}
      </span>
    </button>
  );
}

/** The install command as a single pill: the whole pill copies. */
export function CopyCommand({ command, tone = 'light', className = '' }: { command: string; tone?: 'light' | 'dark' | 'outline' | 'glass' | 'subtle'; className?: string }) {
  const { copied, copy } = useCopy();
  const tones = {
    light: 'bg-snow text-ink hover:bg-white',
    dark: 'bg-ink text-paper hover:bg-[#2a2a2e]',
    outline: 'border border-[var(--line-strong)] hover:border-current',
    // A quiet grey pill, for white sections.
    subtle: 'bg-[#f3f3f1] text-ink shadow-[inset_0_0_0_1px_rgb(14_14_16/0.06)] hover:bg-[#ececea]',
    // Frosted white, for sitting on a gradient.
    glass: 'bg-white/60 text-ink backdrop-blur-xl backdrop-saturate-150 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.65),0_10px_30px_-14px_rgb(20_20_40/0.4)] hover:bg-white/80',
  };
  return (
    <button
      type="button"
      onClick={() => copy(command)}
      className={`group inline-flex min-h-11 min-w-0 items-center gap-3 rounded-[22px] py-2 pr-2 pl-4 text-left font-mono text-[13.5px] transition-colors sm:text-[14px] ${tones[tone]} ${className}`}
      aria-label={`Copy command: ${command}`}
    >
      <span className="opacity-45 select-none" aria-hidden="true">
        $
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{command}</span>
      <span className="ml-1 grid size-7 shrink-0 place-items-center rounded-full opacity-60 transition-opacity group-hover:opacity-100" aria-hidden="true">
        {copied ? <Check /> : <Copy />}
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied' : ''}
      </span>
    </button>
  );
}
