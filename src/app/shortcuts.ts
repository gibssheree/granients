import { useEffect } from 'react';
import { duplicateLayer, moveLayer, randomize, removeLayer } from '@/state/actions';
import { clock } from '@/state/clock';
import { saveNow } from '@/state/persistence';
import { useStudio } from '@/state/store';
import { useView, zoomTo, ZOOM_MAX, ZOOM_MIN } from '@/state/view';

export const SHORTCUTS: { keys: string; action: string }[] = [
  { keys: 'Space', action: 'Play or pause' },
  { keys: '← →', action: 'Step one frame' },
  { keys: 'R', action: 'Randomise' },
  { keys: 'V', action: 'Variations' },
  { keys: '⌘Z  ⇧⌘Z', action: 'Undo, redo' },
  { keys: '⌘S', action: 'Save' },
  { keys: '⌘E', action: 'Export' },
  { keys: '⌘D', action: 'Duplicate layer' },
  { keys: '⌫', action: 'Delete layer' },
  { keys: '[  ]', action: 'Move layer down, up' },
  { keys: '0  1', action: 'Fit, actual size' },
  { keys: '+  −', action: 'Zoom in, out' },
  { keys: 'P', action: 'Preview (Esc to leave)' },
  { keys: 'F', action: 'Full screen' },
  { keys: '/', action: 'Search styles' },
];

const isTyping = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

export function zoomBy(factor: number) {
  const v = useView.getState();
  const current = v.zoom === 'fit' ? currentFitZoom : v.zoom;
  zoomTo({ zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, current * factor)), ...(v.zoom === 'fit' ? { panX: 0, panY: 0 } : {}) });
}

/** The stage reports its fit zoom here so keyboard zoom can start from it. */
export let currentFitZoom = 1;
export const setCurrentFitZoom = (z: number) => (currentFitZoom = z);

export function toggleFullscreen() {
  const el = document.getElementById('stage');
  if (document.fullscreenElement) void document.exitFullscreen();
  else void el?.requestFullscreen?.().catch(() => undefined);
}

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const studio = useStudio.getState();
      const view = useView.getState();
      const key = e.key.toLowerCase();

      // These work even while typing in a field.
      if (mod && key === 's') {
        e.preventDefault();
        void saveNow();
        return;
      }
      if (mod && key === 'e') {
        e.preventDefault();
        view.set({ exportOpen: true });
        return;
      }
      if (isTyping(e.target) || document.querySelector('dialog[open]')) return;

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) studio.redo();
        else studio.undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        studio.redo();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        if (studio.selectedId) duplicateLayer(studio.selectedId);
        return;
      }
      if (mod || e.altKey) return;

      const { timeline, layers } = studio.project;
      const index = layers.findIndex((l) => l.id === studio.selectedId);
      // Let focused buttons and sliders keep their own keys.
      const onControl = (e.target as HTMLElement | null)?.closest?.('button, [role=slider], [role=menu]');

      switch (key) {
        case ' ':
          if (onControl && (e.target as HTMLElement).tagName === 'BUTTON') return;
          e.preventDefault();
          clock.toggle();
          break;
        case 'arrowleft':
        case 'arrowright':
          if (onControl) return;
          e.preventDefault();
          clock.step(key === 'arrowright' ? 1 : -1, timeline.fps, timeline.duration);
          break;
        case 'r':
          randomize('all');
          break;
        case 'v':
          view.set({ variationsOpen: true });
          break;
        case 'backspace':
        case 'delete':
          if (onControl) return;
          if (studio.selectedId && index >= 0 && !layers[index].locked) removeLayer(studio.selectedId);
          break;
        case '[':
          if (studio.selectedId) moveLayer(studio.selectedId, index - 1);
          break;
        case ']':
          if (studio.selectedId) moveLayer(studio.selectedId, index + 1);
          break;
        case '0':
          zoomTo({ zoom: 'fit', panX: 0, panY: 0 });
          break;
        case '1':
          zoomTo({ zoom: 1, panX: 0, panY: 0 });
          break;
        case '=':
        case '+':
          zoomBy(1.25);
          break;
        case '-':
        case '_':
          zoomBy(0.8);
          break;
        case 'p':
          view.set({ preview: !view.preview });
          break;
        case 'escape':
          if (view.preview) view.set({ preview: false });
          else if (view.drawer !== 'none') view.set({ drawer: 'none' });
          break;
        case 'f':
          toggleFullscreen();
          break;
        case '/':
          e.preventDefault();
          document.getElementById('library-search')?.focus();
          break;
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
}
