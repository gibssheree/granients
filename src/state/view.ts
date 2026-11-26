import { create } from 'zustand';

interface ViewState {
  /** `fit` scales the artwork to the stage; a number is artwork pixels to screen points. */
  zoom: number | 'fit';
  panX: number;
  panY: number;
  /** Hide the interface and show only the artwork. */
  preview: boolean;
  exportOpen: boolean;
  variationsOpen: boolean;
  /** The larger shader-code editor under the canvas is open. */
  codeOpen: boolean;
  /** Which side panel is open as a drawer on narrow screens. */
  drawer: 'none' | 'library' | 'inspector';
  /** Library entry whose renderer code is downloading after a click. */
  loadingEntry: string | null;
  /** A download of style code that failed (offline, for example). */
  loadError: string | null;
  set(patch: Partial<Omit<ViewState, 'set'>>): void;
}

/** Transient interface state. Not saved, not part of undo. */
export const useView = create<ViewState>()((set) => ({
  zoom: 'fit',
  panX: 0,
  panY: 0,
  preview: false,
  exportOpen: false,
  variationsOpen: false,
  codeOpen: false,
  drawer: 'none',
  loadingEntry: null,
  loadError: null,
  set: (patch) => set(patch),
}));

export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;
