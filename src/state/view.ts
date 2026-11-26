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
  /** Bumped just before a big change to the picture, so the canvas can cross-fade into it. */
  crossfade: number;
  /** True for a moment after a zoom button: the artwork eases to its new size instead of jumping. */
  easeZoom: boolean;
  /** Playback was paused automatically after a long time without input. */
  idlePaused: boolean;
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
  crossfade: 0,
  easeZoom: false,
  idlePaused: false,
  set: (patch) => set(patch),
}));

export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;

/** Ask the canvas to keep the current picture for a moment and fade it into what comes next. Call before the change. */
export function crossfadeNext() {
  const view = useView.getState();
  view.set({ crossfade: view.crossfade + 1 });
}

let easeTimer: ReturnType<typeof setTimeout> | undefined;
/** Zoom or fit with an eased transition (buttons and keys; wheel and pinch stay direct). */
export function zoomTo(patch: Pick<Partial<ViewState>, 'zoom' | 'panX' | 'panY'>) {
  clearTimeout(easeTimer);
  useView.getState().set({ ...patch, easeZoom: true });
  easeTimer = setTimeout(() => useView.getState().set({ easeZoom: false }), 320);
}
