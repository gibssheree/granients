import { useEffect, useRef } from 'react';
import { getStyle, styleHref, thumb } from '../lib/catalogue';
import { WALL_ROWS } from '../lib/picks';
import { Link } from '../lib/router';

/**
 * Two rows of still thumbnails drifting in opposite directions. Pure CSS motion on images, so it
 * costs almost nothing; it stops off screen, on hover, and for reduced motion (where it scrolls).
 */
export function StyleWall() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([r]) => (el.dataset.running = String(r.isIntersecting)), { rootMargin: '100px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className="wall" data-running="false">
      {WALL_ROWS.map((row, r) => (
        <div key={r} className="wall-row" data-reverse={r % 2 === 1}>
          <ul className="wall-track">
            {[...row, ...row].map((id, i) => {
              const s = getStyle(id)!;
              const copy = i >= row.length;
              return (
                <li key={`${id}-${i}`} aria-hidden={copy || undefined}>
                  <Link href={styleHref(id)} tabIndex={copy ? -1 : undefined} className="wall-tile group">
                    <img src={thumb(id)} alt="" width={640} height={400} loading="lazy" decoding="async" />
                    <span className="wall-label">
                      <span className="font-medium">{s.name}</span>
                      <span className="opacity-60"> · {s.categoryTitle}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
