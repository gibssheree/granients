import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ColorFormat } from '@/engine/color';

export type Quality = 'draft' | 'balanced' | 'high';

/** Render-resolution multiplier (on top of the display's pixel ratio) and the shader quality hint. */
export const QUALITY: Record<Quality, { label: string; hint: number; note: string }> = {
  draft: { label: 'Draft', hint: 0.5, note: 'Half resolution. Fastest.' },
  balanced: { label: 'Balanced', hint: 1, note: 'Sharp on most screens.' },
  high: { label: 'High', hint: 2, note: 'Full display resolution.' },
};

/** Render pixels per CSS pixel for a quality level on this display. */
export function renderScale(quality: Quality, dpr: number): number {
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
  /** Collapsed library categories. */
  collapsed: Record<string, boolean>;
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
      quality: 'balanced',
      showGrid: false,
      showSafeArea: false,
      favorites: [],
      recents: [],
      collapsed: {},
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
      version: 1,
      storage: createJSONStorage(() => localStorage),
    },
  ),
);
