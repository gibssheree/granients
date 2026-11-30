import { useLayoutEffect, type DependencyList, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

gsap.registerPlugin(ScrollTrigger);
gsap.config({ nullTargetWarn: false });

export { gsap, ScrollTrigger };

/** Media queries the animations are written against. */
export const MOTION = '(prefers-reduced-motion: no-preference)';
export const WIDE = '(min-width: 900px)';

export const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis: Lenis | null = null;

/** Smooth, eased wheel scrolling, driven by GSAP's ticker so ScrollTrigger stays in step. */
export function startSmoothScroll(): () => void {
  if (prefersReducedMotion() || lenis) return () => {};
  const instance = new Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 1 });
  lenis = instance;
  instance.on('scroll', ScrollTrigger.update);
  const tick = (time: number) => instance.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  return () => {
    gsap.ticker.remove(tick);
    instance.destroy();
    lenis = null;
  };
}

/** Scroll to an element or a position, smoothly when Lenis is running. */
export function scrollTo(target: HTMLElement | number, { immediate = false, offset = 0 } = {}) {
  if (lenis) {
    lenis.scrollTo(target, { immediate, offset, duration: 1.2 });
    return;
  }
  const y = typeof target === 'number' ? target : target.getBoundingClientRect().top + window.scrollY + offset;
  window.scrollTo({ top: y, behavior: immediate ? 'auto' : 'smooth' });
}

let refreshTimer = 0;
/** Re-measure every ScrollTrigger soon (after lazy content or images change the page height). */
export function refreshSoon(ms = 120) {
  clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), ms);
}

/**
 * GSAP in React: everything created inside `setup` is scoped to `scope` and reverted on unmount
 * or when `deps` change. `setup` receives a matchMedia instance; animations should be added through
 * it, so reduced motion and small screens get their own (usually static) versions.
 */
export function useGsap(scope: RefObject<HTMLElement | null>, setup: (mm: gsap.MatchMedia) => void | (() => void), deps: DependencyList = []) {
  useLayoutEffect(() => {
    if (!scope.current) return;
    const mm = gsap.matchMedia(scope.current);
    const ctx = gsap.context(() => setup(mm), scope.current);
    refreshSoon();
    return () => {
      mm.revert();
      ctx.revert();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Elements with `data-magnetic` lean towards the pointer a little. Returns a cleanup. */
export function magnetic(root: HTMLElement, strength = 0.28): () => void {
  if (prefersReducedMotion() || matchMedia('(hover: none)').matches) return () => {};
  const items = [...root.querySelectorAll<HTMLElement>('[data-magnetic]')];
  const offs = items.map((el) => {
    const x = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.5)' });
    const y = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.5)' });
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      x((e.clientX - (r.left + r.width / 2)) * strength);
      y((e.clientY - (r.top + r.height / 2)) * strength);
    };
    const leave = () => {
      x(0);
      y(0);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      gsap.set(el, { x: 0, y: 0 });
    };
  });
  return () => offs.forEach((off) => off());
}
