import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { GradientController } from 'granients';
import { useReducedMotion } from '../lib/hooks';

// Loaded on the first hover, not with the page.
let core: Promise<typeof import('granients')> | null = null;
const loadCore = () => (core ??= import('granients'));

/** Optional settings for the first layer and effects on top, as the still was rendered with. */
export interface LiveExtra {
  params?: Record<string, number>;
  effects?: string[];
}

interface HoverLive {
  /** `colors` is always given (the style's own, or custom ones), so one hover's palette never carries into the next. */
  enter(slot: HTMLElement, id: string, colors: string[], extra?: LiveExtra): void;
  leave(slot: HTMLElement): void;
}

const Ctx = createContext<HoverLive>({ enter() {}, leave() {} });

/**
 * One live canvas for a whole grid of still thumbnails. Whichever card is hovered or focused
 * borrows it: the canvas moves into that card and switches style. One WebGL context in total.
 */
export function HoverLiveProvider({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const s = useRef({
    canvas: null as HTMLCanvasElement | null,
    ctl: null as GradientController | null,
    preset: '',
    colors: '',
    extra: '',
    owner: null as HTMLElement | null,
    timer: 0,
    token: 0,
  });

  useEffect(() => {
    const state = s.current;
    return () => {
      clearTimeout(state.timer);
      state.token++;
      state.ctl?.destroy();
      state.canvas?.remove();
      state.ctl = null;
      state.canvas = null;
      state.preset = '';
      state.colors = '';
    };
  }, []);

  const enter = useCallback(
    (slot: HTMLElement, id: string, colors: string[], extra: LiveExtra = {}) => {
      if (reduced) return;
      const st = s.current;
      clearTimeout(st.timer);
      // A short delay, so sweeping the pointer across the grid does not start every style on the way.
      st.timer = window.setTimeout(async () => {
        const token = ++st.token;
        if (!st.canvas) {
          st.canvas = document.createElement('canvas');
          st.canvas.className = 'live-visitor';
          st.canvas.setAttribute('aria-hidden', 'true');
        }
        st.canvas.dataset.on = 'false';
        slot.append(st.canvas);
        st.owner = slot;
        if (!st.ctl) {
          const { createGradient } = await loadCore();
          if (token !== st.token || st.ctl || !st.canvas) return;
          st.ctl = createGradient(st.canvas, { preset: id, colors, params: extra.params, effects: extra.effects, quality: 1.25, onError: () => {} });
          st.preset = id;
          st.colors = colors.join();
          st.extra = JSON.stringify(extra);
        } else if (st.preset !== id || st.extra !== JSON.stringify(extra)) {
          st.preset = id;
          st.colors = colors.join();
          st.extra = JSON.stringify(extra);
          // `time: NaN` returns to the style's own preview moment, which is the frame its thumbnail shows.
          // (Only with a new preset: on the same preset it would leave the clock at NaN.) Settings and
          // effects are always passed, so one hover's never carry into the next.
          void st.ctl.update({ preset: id, colors, params: extra.params, effects: extra.effects, time: NaN });
        } else if (st.colors !== colors.join()) {
          st.colors = colors.join();
          void st.ctl.update({ colors });
        }
        st.ctl.play();
        try {
          await st.ctl.ready;
        } catch {
          return; // Keep the still.
        }
        if (token !== st.token) return;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (token === st.token && st.canvas) st.canvas.dataset.on = 'true';
          }),
        );
      }, 110);
    },
    [reduced],
  );

  const leave = useCallback((slot: HTMLElement) => {
    const st = s.current;
    clearTimeout(st.timer);
    if (st.owner !== slot) return;
    st.token++;
    if (st.canvas) st.canvas.dataset.on = 'false';
    st.ctl?.pause();
  }, []);

  const value = useMemo(() => ({ enter, leave }), [enter, leave]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useHoverLive = () => useContext(Ctx);
