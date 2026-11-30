import { useRef } from 'react';
import { Link } from '../lib/router';
import { plateNo, styleHref, thumb, type StyleInfo } from '../lib/catalogue';
import { useHoverLive } from './HoverLive';

/** A still thumbnail that plays live while hovered or focused (through HoverLiveProvider). */
export function StyleCard({ style, size = 'md', eager = false }: { style: StyleInfo; size?: 'sm' | 'md'; eager?: boolean }) {
  const slot = useRef<HTMLDivElement>(null);
  const { enter, leave } = useHoverLive();
  const on = () => slot.current && enter(slot.current, style.id, style.colors);
  const off = () => slot.current && leave(slot.current);

  return (
    <Link
      href={styleHref(style.id)}
      className="group block rounded-[10px] focus-visible:outline-offset-4"
      onPointerEnter={(e) => e.pointerType === 'mouse' && on()}
      onPointerLeave={off}
      onFocus={on}
      onBlur={off}
    >
      <div ref={slot} className="plate aspect-[16/10]">
        <img src={thumb(style.id)} alt="" width={640} height={400} loading={eager ? 'eager' : 'lazy'} decoding="async" className="transition-transform duration-700 ease-[var(--ease-out)] group-hover:scale-[1.015]" />
      </div>
      <div className={`flex items-baseline justify-between gap-3 ${size === 'sm' ? 'mt-2.5' : 'mt-3'}`}>
        <span className={`min-w-0 truncate font-medium tracking-[-0.01em] ${size === 'sm' ? 'text-[14px]' : 'text-[15px]'}`}>{style.name}</span>
        <span className="label tnum shrink-0">{plateNo(style.id)}</span>
      </div>
      {size === 'md' && (
        <div className="label mt-0.5 flex items-center gap-2">
          <span className="truncate">{style.id}</span>
          {style.kind !== 'picture' && <span className="shrink-0 rounded-full border border-[var(--line)] px-1.5 leading-[18px]">{style.kind}</span>}
        </div>
      )}
    </Link>
  );
}
