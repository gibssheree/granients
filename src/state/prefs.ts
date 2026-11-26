import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ColorFormat } from '@/engine/color';

export type Quality = 'auto' | 'draft' | 'balanced' | 'high';

/** Render-resolution multiplier (on top of the display's pixel ratio) and the shader quality hint. */
export const QUALITY: Record<Quality, { label: string; hint: number; note: string }> = {
  auto: { label: 'Auto', hint: 1, note: 'Sharp while this computer keeps up; softer when it is busy, so playback stays smooth.' },
  draft: { label: 'Draft', hint: 0.5, note: 'Half resolution. Fastest.' },
  balanced: { label: 'Balanced', hint: 1, note: 'Sharp on most screens.' },
  high: { label: 'High', hint: 2, note: 'Full display resolution.' },
};

/**
 * Render pixels per CSS pixel for a quality level on this display. `auto` is the preview's own
 * measure of how much this computer can draw smoothly (0.35–1, see src/app/stage.ts).
 */
export function renderScale(quality: Quality, dpr: number, auto = 1): number {
  if (quality === 'auto') return Math.min(Math.max(dpr, 1), 1.5) * auto;
  if (quality === 'draft') return 0.5;
  if (quality === 'balanced') return Math.min(Math.max(dpr, 1), 1.5);
  return Math.min(Math.max(dpr, 1), 2);
}

interface Prefs {
  quality: Quality;
  showGrid: boolean;
  showSafeArea: boolean;
  favorites: string[];
  recents: string[];
  /** Library categories that are open. Closed ones render nothing, which keeps slower computers quick. */
  openCategories: string[];
  /** Opening a library category closes the others. */
  oneAtATime: boolean;
  /** Inspector sections the person has opened (false) or closed (true). */
  closedSections: Record<string, boolean>;
  /** Pause playback after a few minutes without any input, to save power. */
  idlePause: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  colorFormat: ColorFormat;
  lastProjectId: string | null;
  set(patch: Partial<Omit<Prefs, 'set' | 'toggleFavorite'>>): void;
  toggleFavorite(id: string): void;
}

/** Small, per-browser preferences. Kept in localStorage; projects live in IndexedDB. */
export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      quality: 'auto',
      showGrid: false,
      showSafeArea: false,
      favorites: [],
      recents: [],
      openCategories: ['gradients'],
      oneAtATime: true,
      closedSections: {},
      idlePause: true,
      leftOpen: true,
      rightOpen: true,
      colorFormat: 'hex',
      lastProjectId: null,
      set: (patch) => set(patch),
      toggleFavorite: (id) =>
        set((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((f) => f !== id) : [...s.favorites, id] })),
    }),
    {
      name: 'generative-studio:prefs',
      version: 3,
      storage: createJSONStorage(() => localStorage),
      // Version 1 listed closed categories and opened everything else; start everyone with one open.
      migrate: (old, version) => {
        const prev = (old ?? {}) as Record<string, unknown>;
        let next = prev;
        if (version < 2) {
          delete next.collapsed;
          next = { ...next, openCategories: ['gradients'], oneAtATime: true, closedSections: {} };
        }
        // Balanced was the default before Auto existed.
        if (version < 3 && (next.quality === 'balanced' || next.quality === undefined)) next = { ...next, quality: 'auto' };
        return next;
      },
    },
  ),
);
