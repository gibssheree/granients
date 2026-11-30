import { getStyle } from './catalogue';
import { CDN } from './site';

export interface SnippetOptions {
  preset: string;
  colors?: string[];
  effects?: string[];
  speed?: number;
  /** CSS height for the example. */
  height?: string;
}

export type SnippetLang = 'html' | 'react' | 'js';

/** An effect style is written as `effects` over the default picture, the way the docs recommend. */
function normalise(o: SnippetOptions): SnippetOptions {
  const style = getStyle(o.preset);
  if (style?.kind === 'effect') return { ...o, preset: 'gradients/mesh-gradient', effects: [o.preset, ...(o.effects ?? [])] };
  return o;
}

const fmtSpeed = (n: number) => String(Math.round(n * 100) / 100);

export function htmlSnippet(input: SnippetOptions, { cdn = true }: { cdn?: boolean } = {}): string {
  const o = normalise(input);
  const attrs = [`preset="${o.preset}"`];
  if (o.colors?.length) attrs.push(`colors="${o.colors.join(',')}"`);
  if (o.effects?.length) attrs.push(`effects="${o.effects.join(',')}"`);
  if (o.speed !== undefined && o.speed !== 1) attrs.push(`speed="${fmtSpeed(o.speed)}"`);
  attrs.push(`style="height: ${o.height ?? '70vh'}"`);
  const tag =
    attrs.join(' ').length > 64
      ? `<generative-gradient\n  ${attrs.join('\n  ')}\n>\n  <h1>Your headline</h1>\n</generative-gradient>`
      : `<generative-gradient ${attrs.join(' ')}>\n  <h1>Your headline</h1>\n</generative-gradient>`;
  return cdn ? `<script type="module" src="${CDN}"></script>\n\n${tag}` : tag;
}

export function reactSnippet(input: SnippetOptions): string {
  const o = normalise(input);
  const props = [`preset="${o.preset}"`];
  if (o.colors?.length) props.push(`colors={[${o.colors.map((c) => `'${c}'`).join(', ')}]}`);
  if (o.effects?.length) props.push(`effects={[${o.effects.map((c) => `'${c}'`).join(', ')}]}`);
  if (o.speed !== undefined && o.speed !== 1) props.push(`speed={${fmtSpeed(o.speed)}}`);
  props.push(`style={{ height: '${o.height ?? '70vh'}' }}`);
  return `import { Gradient } from 'granients/react';

export function Hero() {
  return (
    <Gradient
      ${props.join('\n      ')}
    >
      <h1>Your headline</h1>
    </Gradient>
  );
}`;
}

export function jsSnippet(input: SnippetOptions): string {
  const o = normalise(input);
  const lines = [`preset: '${o.preset}',`];
  if (o.colors?.length) lines.push(`colors: [${o.colors.map((c) => `'${c}'`).join(', ')}],`);
  if (o.effects?.length) lines.push(`effects: [${o.effects.map((c) => `'${c}'`).join(', ')}],`);
  if (o.speed !== undefined && o.speed !== 1) lines.push(`speed: ${fmtSpeed(o.speed)},`);
  return `import { createGradient } from 'granients';

const gradient = createGradient(document.querySelector('#hero'), {
  ${lines.join('\n  ')}
});

// Later: gradient.update({ speed: 0.5 }), gradient.pause(), gradient.destroy()`;
}

export function snippet(lang: SnippetLang, o: SnippetOptions): string {
  return lang === 'html' ? htmlSnippet(o) : lang === 'react' ? reactSnippet(o) : jsSnippet(o);
}

export const SNIPPET_TABS: { key: SnippetLang; label: string; lang: 'html' | 'tsx' | 'js' }[] = [
  { key: 'html', label: 'HTML', lang: 'html' },
  { key: 'react', label: 'React', lang: 'tsx' },
  { key: 'js', label: 'JavaScript', lang: 'js' },
];
