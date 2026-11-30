import { forwardRef, useEffect, useImperativeHandle, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { createGradient } from './core';
import type { GradientController, GradientOptions } from '../types/index';
import type { GradientHandle } from '../types/react';

export type GradientProps = GradientOptions & Omit<HTMLAttributes<HTMLDivElement>, keyof GradientOptions | 'children' | 'onError'> & { children?: ReactNode };

const OPTION_KEYS = ['preset', 'colors', 'effects', 'seed', 'speed', 'paused', 'time', 'duration', 'background', 'transparent', 'params', 'quality', 'fps', 'interactive', 'reducedMotion', 'gpu'] as const;

/** A `<div>` filled with a live style. Give it a size with `className` or `style`; children are shown on top. */
export const Gradient = forwardRef<GradientHandle, GradientProps>(function Gradient(props, ref) {
  const options: GradientOptions = {};
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if ((OPTION_KEYS as readonly string[]).includes(k)) (options as Record<string, unknown>)[k] = v;
    else if (k !== 'children' && k !== 'onError' && k !== 'style') rest[k] = v;
  }
  // Every option key is passed on each update, so removing a prop resets it.
  const full = Object.fromEntries(OPTION_KEYS.map((k) => [k, options[k]])) as GradientOptions;
  const key = JSON.stringify(full);

  const box = useRef<HTMLDivElement>(null);
  const ctl = useRef<GradientController | null>(null);
  const onError = useRef(props.onError);
  onError.current = props.onError;
  const latest = useRef(full);
  latest.current = full;

  useEffect(() => {
    // The controller adds its own canvas (a fresh one per mount: a destroyed canvas cannot draw again).
    const c = createGradient(box.current!, { ...latest.current, onError: (m) => (onError.current ? onError.current(m) : console.warn(`[granients] ${m}`)) });
    ctl.current = c;
    return () => {
      c.destroy();
      ctl.current = null;
    };
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void ctl.current?.update(latest.current);
  }, [key]);

  useImperativeHandle(
    ref,
    () => ({
      get controller() {
        return ctl.current;
      },
      play: () => ctl.current?.play(),
      pause: () => ctl.current?.pause(),
      snapshot: (o) => (ctl.current ? ctl.current.snapshot(o) : Promise.reject(new Error('The gradient is not on the page.'))),
    }),
    [],
  );

  return (
    <div {...rest} ref={box} style={{ position: 'relative', overflow: 'hidden', isolation: 'isolate', ...props.style }}>
      {props.children}
    </div>
  );
});
