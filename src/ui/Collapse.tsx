import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { usePrefs } from '@/state/prefs';
import { cx } from './controls';

/** Matches the `.fold` transition in styles.css. */
const DURATION = 280;

/**
 * Mount-and-animate state for things that animate in and out. `present` says whether to render;
 * `shown` flips one frame after mounting (so a CSS transition can start from the closed state) and
 * back on close, `ms` before `present` goes false. `settled` is true once fully open.
 */
export function usePresence(open: boolean, ms = DURATION): { present: boolean; shown: boolean; settled: boolean } {
  const [present, setPresent] = useState(open);
  const [shown, setShown] = useState(open);
  const [settled, setSettled] = useState(open);

  useEffect(() => {
    if (open) {
      setPresent(true);
      // Two frames: one to mount in the closed state, one to start the transition from there.
      let inner = 0;
      const outer = requestAnimationFrame(() => (inner = requestAnimationFrame(() => setShown(true))));
      const t = setTimeout(() => setSettled(true), ms + 40);
      return () => {
        cancelAnimationFrame(outer);
        cancelAnimationFrame(inner);
        clearTimeout(t);
      };
    }
    setSettled(false);
    setShown(false);
    const t = setTimeout(() => setPresent(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);

  return { present, shown, settled };
}

/**
 * Folds its content open and shut with a height animation. The content is mounted only while
 * open (or animating), so a closed category renders nothing: no thumbnails, no controls.
 */
export function Collapse({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  const { present, shown, settled } = usePresence(open);
  if (!present) return null;
  // Once fully open it stops clipping, so things like a slider's value bubble can spill over the edge.
  return (
    <div className={cx('fold', className)} data-open={shown} data-settled={settled}>
      <div className="fold-inner">{children}</div>
    </div>
  );
}

/** The chevron beside a foldable heading. */
export function Chevron({ open, className }: { open: boolean; className?: string }) {
  return <ChevronRight size={12} aria-hidden className={cx('chevron flex-none text-fg-3', open && 'is-open', className)} />;
}

/**
 * A foldable inspector section. Whether it is open is remembered per `id` on this device;
 * `defaultOpen` applies until the person opens or closes it themselves.
 */
export function Section({ id, title, extra, defaultOpen = true, children }: { id: string; title: string; extra?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const remembered = usePrefs((s) => s.closedSections[id]);
  const open = remembered === undefined ? defaultOpen : !remembered;
  const toggle = () => {
    const { closedSections, set } = usePrefs.getState();
    set({ closedSections: { ...closedSections, [id]: open } });
  };

  return (
    <section aria-label={title} className="border-b border-line">
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button type="button" aria-expanded={open} className="section-toggle flex h-[26px] min-w-0 flex-1 items-center gap-1.5 rounded-[6px] px-1.5 text-left" onClick={toggle}>
          <Chevron open={open} />
          <span className="section-title truncate">{title}</span>
        </button>
        {extra}
      </div>
      <Collapse open={open}>
        <div className="px-3.5 pb-3 pt-0.5">{children}</div>
      </Collapse>
    </section>
  );
}
