import type { ReactNode } from 'react';

export type Lang = 'html' | 'tsx' | 'js' | 'bash' | 'vue' | 'svelte' | 'astro' | 'ts' | 'text';

const KEYWORDS =
  'import|from|export|default|const|let|var|function|return|await|async|new|if|else|for|of|in|true|false|null|undefined|interface|type|extends|readonly|class|typeof';

/**
 * A deliberately small highlighter: comments, strings, tags, attribute names, keywords and numbers.
 * Enough for the snippets on this site, with no dependency.
 */
function pattern(lang: Lang): RegExp {
  const parts = [
    lang === 'bash' ? String.raw`(?<c>#[^\n]*)` : String.raw`(?<c><!--[\s\S]*?-->|\/\/[^\n]*|\/\*[\s\S]*?\*\/)`,
    String.raw`(?<s>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\x60(?:[^\x60\\]|\\.)*\x60)`,
    lang === 'bash' ? String.raw`(?<k>^\s*(?:npm|npx|pnpm|yarn)\b)` : String.raw`(?<t><\/?[A-Za-z][\w.-]*|\/?>)`,
    String.raw`(?<a>[A-Za-z_:@][\w:.-]*(?==))`,
    lang === 'bash' ? String.raw`(?<f>\s--?[a-z][\w-]*)` : String.raw`(?<k>\b(?:${KEYWORDS})\b)`,
    String.raw`(?<n>\b\d+(?:\.\d+)?\b)`,
  ];
  return new RegExp(parts.join('|'), 'gm');
}

const CLASS: Record<string, string> = { c: 'tok-c', s: 'tok-s', t: 'tok-t', a: 'tok-a', k: 'tok-k', n: 'tok-n', f: 'tok-a' };

export function highlight(code: string, lang: Lang): ReactNode[] {
  if (lang === 'text') return [code];
  const re = pattern(lang);
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of code.matchAll(re)) {
    const start = m.index ?? 0;
    if (start > last) out.push(code.slice(last, start));
    const group = Object.entries(m.groups ?? {}).find(([, v]) => v !== undefined)?.[0];
    out.push(
      <span key={i++} className={group ? CLASS[group] : undefined}>
        {m[0]}
      </span>,
    );
    last = start + m[0].length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}
