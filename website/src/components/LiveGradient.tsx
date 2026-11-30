import { forwardRef, lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react';
import type { GradientHandle, GradientProps } from 'granients/react';

// The package (about 107 kB gzipped) loads after the first paint; the poster shows until then.
const Gradient = lazy(() => import('granients/react').then((m) => ({ default: m.Gradient })));

interface Props extends GradientProps {
  /** A still of the same style, shown until the live canvas has drawn (and if it never can). */
  poster?: string;
  /** Fade the canvas in again when this changes. Defaults to the preset. */
  fadeKey?: string;
  /** Told when the style has drawn, or could not be drawn (the poster stays). */
  onStatus?: (status: 'live' | 'failed') => void;
}

/**
 * The package's own React `<Gradient>`, with a poster image underneath so nothing pops in.
 * The canvas fades in once the style's code has loaded and drawn its first frame.
 */
export const LiveGradient = forwardRef<GradientHandle | null, Props>(function LiveGradient({ poster, fadeKey, onStatus, className = '', style, children, onError, ...options }, ref) {
  const inner = useRef<GradientHandle | null>(null);
  const [mounted, setMounted] = useState(false);
  useImperativeHandle(ref, () => inner.current as GradientHandle, [mounted]);
  const [shown, setShown] = useState(false);
  const key = fadeKey ?? options.preset ?? '';
  const status = useRef(onStatus);
  status.current = onStatus;

  // Called once the lazy component has mounted and its controller exists.
  const attach = useCallback((handle: GradientHandle | null) => {
    inner.current = handle;
    if (handle) setMounted(true);
  }, []);

  useEffect(() => {
    const c = inner.current?.controller;
    if (!c) return;
    let live = true;
    setShown(false);
    c.ready.then(
      () =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!live) return;
            setShown(true);
            status.current?.('live');
          }),
        ),
      () => {
        // The style could not be drawn: keep the poster.
        if (live) status.current?.('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [key, mounted]);

  const boxStyle: CSSProperties = {
    ...(poster ? { backgroundImage: `url(${poster})`, backgroundSize: 'cover', backgroundPosition: 'center' } : null),
    ...style,
  };

  // Until the package arrives: the same box, with the poster and the children.
  const fallback = (
    <div id={options.id} role={options.role} aria-label={options['aria-label']} className={`live ${className}`} style={{ position: 'relative', overflow: 'hidden', isolation: 'isolate', ...boxStyle }}>
      {children}
    </div>
  );

  // Rendered to HTML at build time: the poster and the children; the live canvas comes in the browser.
  if (typeof window === 'undefined') return fallback;

  return (
    <Suspense fallback={fallback}>
      <Gradient
        ref={attach}
        {...options}
        onError={(message) => {
          if (onError) onError(message);
          else if (import.meta.env.DEV) console.debug(`[granients] ${message}`);
        }}
        className={`live ${className}`}
        data-shown={shown}
        style={boxStyle}
      >
        {children}
      </Gradient>
    </Suspense>
  );
});
