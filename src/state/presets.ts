import { create } from 'zustand';
import { uid } from '@/engine/rng';
import type { Layer } from '@/engine/types';
import { ensureRenderers, isEffectRenderer } from '@/registry';
import { deletePresetRecord, listPresetRecords, putPresetRecord, type StoredPreset } from './persistence';
import { reviveLayers } from './project';
import { useStudio } from './store';
import { crossfadeNext } from './view';

/**
 * The user's own presets: a single layer, or a whole composition. Kept in IndexedDB on this device,
 * each with a real thumbnail rendered when it is saved.
 */
export interface UserPreset extends StoredPreset {
  /** Object URL of the thumbnail, while the preset is listed. */
  url: string | null;
}

interface PresetState {
  presets: UserPreset[];
  loaded: boolean;
  error: string | null;
  refresh(): Promise<void>;
}

export const usePresets = create<PresetState>((set, get) => ({
  presets: [],
  loaded: false,
  error: null,
  async refresh() {
    try {
      const records = await listPresetRecords();
      for (const old of get().presets) if (old.url) URL.revokeObjectURL(old.url);
      const presets = records.sort((a, b) => b.createdAt - a.createdAt).map((r) => ({ ...r, url: r.thumb ? URL.createObjectURL(r.thumb) : null }));
      set({ presets, loaded: true, error: null });
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : String(e) });
    }
  },
}));

/** Save the selected layer, or every layer with the background and adjustments, as a preset. */
export async function savePreset(name: string, kind: 'layer' | 'composition', render: (layers: Layer[], look: { background?: string; adjust?: StoredPreset['adjust']; duration?: number }) => Promise<Blob | null>): Promise<void> {
  const { project, selectedId } = useStudio.getState();
  const layers = kind === 'layer' ? project.layers.filter((l) => l.id === selectedId) : project.layers;
  if (layers.length === 0) throw new Error(kind === 'layer' ? 'Select a layer to save.' : 'There are no layers to save.');
  const copy = structuredClone(layers);
  const look = kind === 'composition' ? { background: project.canvas.background, adjust: { ...project.adjust }, duration: project.timeline.duration } : {};
  const thumb = await render(copy, look).catch(() => null);
  await putPresetRecord({ id: uid('S'), name: name.trim() || 'Untitled preset', createdAt: Date.now(), kind, layers: copy, ...look, ...(thumb ? { thumb } : {}) });
  await usePresets.getState().refresh();
}

export async function renamePreset(id: string, name: string): Promise<void> {
  const preset = usePresets.getState().presets.find((p) => p.id === id);
  if (!preset || !name.trim() || name.trim() === preset.name) return;
  const { url: _url, ...record } = preset;
  void _url;
  await putPresetRecord({ ...record, name: name.trim() });
  await usePresets.getState().refresh();
}

export async function deletePreset(id: string): Promise<void> {
  await deletePresetRecord(id);
  await usePresets.getState().refresh();
}

/** Layers ready to insert: checked against this version's styles, with fresh ids. */
function freshLayers(preset: StoredPreset): Layer[] {
  return reviveLayers(structuredClone(preset.layers)).map((l) => ({ ...l, id: uid('L') }));
}

/**
 * Use a preset. A layer preset replaces the selected layer (or is added above it); a composition
 * replaces every layer and takes its background, adjustments and loop length (or adds its layers on top).
 * Returns a warning when part of it could not be used. Loads the renderer code it needs first.
 */
export async function applyPreset(preset: StoredPreset, mode: 'replace' | 'add'): Promise<string | null> {
  await ensureRenderers(preset.layers.map((l) => l.generatorId));
  const fresh = freshLayers(preset);
  const missing = preset.layers.length - fresh.length;
  const warning = missing > 0 ? `${missing} layer${missing > 1 ? 's use styles' : ' uses a style'} this version does not have.` : null;
  if (fresh.length === 0) return warning ?? 'This preset is empty.';
  const store = useStudio.getState();
  const { selectedId } = store;
  crossfadeNext();
  store.edit((p) => {
    const layers = [...p.layers];
    const at = layers.findIndex((l) => l.id === selectedId);
    if (preset.kind === 'composition' && mode === 'replace') {
      return {
        ...p,
        layers: fresh,
        canvas: { ...p.canvas, background: preset.background ?? p.canvas.background },
        adjust: preset.adjust ? { ...preset.adjust } : p.adjust,
        timeline: { ...p.timeline, duration: preset.duration ?? p.timeline.duration },
      };
    }
    if (preset.kind === 'layer' && mode === 'replace' && at >= 0 && !layers[at].locked && !isEffectRenderer(layers[at].generatorId)) {
      layers.splice(at, 1, ...fresh);
    } else {
      layers.splice(at < 0 ? layers.length : at + 1, 0, ...fresh);
    }
    return { ...p, layers };
  });
  useStudio.getState().select(fresh[fresh.length - 1].id);
  return warning;
}
