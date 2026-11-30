import { Fragment, type ElementType } from 'react';

/**
 * Text split into characters for staggered animation. Words stay unbroken; each line is a mask
 * the characters can rise into. Screen readers get the plain text once.
 */
export function SplitChars({ text, as: Tag = 'span', className = '', lines }: { text: string; as?: ElementType; className?: string; lines?: string[] }) {
  const rows = lines ?? [text];
  return (
    <Tag className={className} aria-label={rows.join(' ')}>
      {rows.map((row, r) => (
        <span key={r} className="split-line" aria-hidden="true">
          {row.split(' ').map((word, w, words) => (
            <Fragment key={w}>
              <span className="split-word">
                {[...word].map((ch, c) => (
                  <span key={c} className="split-char">
                    {ch}
                  </span>
                ))}
              </span>
              {w < words.length - 1 ? ' ' : null}
            </Fragment>
          ))}
        </span>
      ))}
    </Tag>
  );
}

/** Text split into words, for scroll-linked reveals. */
export function SplitWords({ text, as: Tag = 'p', className = '' }: { text: string; as?: ElementType; className?: string }) {
  const words = text.split(' ');
  return (
    <Tag className={className} aria-label={text}>
      {words.map((word, i) => (
        <Fragment key={i}>
          <span className="split-w" aria-hidden="true">
            {word}
          </span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </Tag>
  );
}
