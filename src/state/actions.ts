import { randomizeLayer, syncLinkedPoints, type RandomScope } from '@/engine/randomize';
import { randomSeed, uid } from '@/engine/rng';
import type { ParamMotion } from '@/engine/motion';
import type { Adjustments, Entry, Layer, Palette, ParamValue, Project } from '@/engine/types';
import { ensureEntry, getEntry, getGenerator, isEffectRenderer } from '@/registry';
import { crossfadeNext, useView } from './view';
import { layersFromEntry } from './project';
import { usePrefs } from './prefs';
import { useStudio } from './store';

const edit = (fn: (p: Project) => Project, key?: string) => useStudio.getState().edit(fn, key);

function mapLayer(p: Project, id: string, fn: (l: Layer) => Layer): Project {
  let changed = false;
  const layers = p.layers.map((l) => {
    if (l.id !== id) return l;
    const next = fn(l);
    if (next !== l) changed = true;
    return next;
  });
  return changed ? { ...p, layers } : p;
}

/* ------------------------------------------------------------------ layers */

export function updateLayer(id: string, patch: Partial<Layer>, key?: string) {
  edit((p) => mapLayer(p, id, (l) => ({ ...l, ...patch })), key);
}

export function setParam(id: string, name: string, value: ParamValue, key?: string) {
  edit(
    (p) => mapLayer(p, id, (l) => (l.params[name] === value ? l : { ...l, params: { ...l.params, [name]: value } })),
    key ?? `param:${id}:${name}`,
  );
}

export function setPalette(id: string, palette: Palette, key?: string) {
  edit(
    (p) =>
      mapLayer(p, id, (l) => {
        const gen = getGenerator(l.generatorId);
        const next = { ...l, palette };
        return gen ? syncLinkedPoints(next, gen) : next;
      }),
    key,
  );
}

/** Set one of the shared layer controls (move, scale, rotate…). */
export function setTransform(id: string, name: string, value: ParamValue, key?: string) {
  edit(
    (p) => mapLayer(p, id, (l) => (l.transform?.[name] === value ? l : { ...l, transform: { ...(l.transform ?? {}), [name]: value } })),
    key ?? `tf:${id}:${name}`,
  );
}

/** Replace (or with `null`, remove) the keyframes and motion of one control. */
export function setMotion(id: string, motionKey: string, motion: ParamMotion | null, coalesce?: string) {
  edit(
    (p) =>
      mapLayer(p, id, (l) => {
        const next = { ...(l.motion ?? {}) };
        if (motion && ((motion.keyframes?.length ?? 0) > 0 || (motion.modulators?.length ?? 0) > 0)) next[motionKey] = motion;
        else delete next[motionKey];
        return { ...l, motion: next };
      }),
    coalesce,
  );
}

/** Set a keyframed control's value at a time: changes the keyframe there, or adds one. */
export function setKeyframeAt(id: string, motionKey: string, time: number, value: ParamValue, coalesce?: string) {
  edit(
    (p) =>
      mapLayer(p, id, (l) => {
        const motion = l.motion?.[motionKey] ?? {};
        const keyframes = [...(motion.keyframes ?? [])];
        const i = keyframes.findIndex((k) => Math.abs(k.t - time) < 1 / 120);
        if (i >= 0) keyframes[i] = { ...keyframes[i], value };
        else keyframes.push({ t: Number(time.toFixed(3)), value, ease: 'inOut' });
        keyframes.sort((a, b) => a.t - b.t);
        return { ...l, motion: { ...(l.motion ?? {}), [motionKey]: { ...motion, keyframes } } };
      }),
    coalesce,
  );
}

/** Replace a playground layer's GLSL. Typing in one layer's code merges into a single undo step. */
export function setCode(id: string, code: string) {
  edit((p) => mapLayer(p, id, (l) => (l.code === code ? l : { ...l, code })), `code:${id}`);
}

export function toggleLock(id: string, name: string) {
  edit((p) => mapLayer(p, id, (l) => ({ ...l, locks: { ...l.locks, [name]: !l.locks[name] } })));
}

export function resetParam(id: string, name: string) {
  edit((p) =>
    mapLayer(p, id, (l) => {
      const def = getGenerator(l.generatorId)?.params[name];
      if (!def) return l;
      const value = def.type === 'points' ? def.default.map((v) => [v[0], v[1]] as [number, number]) : def.type === 'point' ? ([def.default[0], def.default[1]] as [number, number]) : def.default;
      return { ...l, params: { ...l.params, [name]: value } };
    }),
  );
}

export function removeLayer(id: string) {
  edit((p) => ({ ...p, layers: p.layers.filter((l) => l.id !== id) }));
}

export function duplicateLayer(id: string) {
  const newId = uid('L');
  edit((p) => {
    const i = p.layers.findIndex((l) => l.id === id);
    if (i < 0) return p;
    const src = p.layers[i];
    const copy: Layer = { ...src, id: newId, name: `${src.name} copy`, params: { ...src.params }, locks: { ...src.locks } };
    const layers = [...p.layers];
    layers.splice(i + 1, 0, copy);
    return { ...p, layers };
  });
  useStudio.getState().select(newId);
}

/** Move a layer to a new position in the stack (0 = bottom). */
export function moveLayer(id: string, toIndex: number) {
  edit((p) => {
    const from = p.layers.findIndex((l) => l.id === id);
    if (from < 0) return p;
    const to = Math.max(0, Math.min(p.layers.length - 1, toIndex));
    if (to === from) return p;
    const layers = [...p.layers];
    const [layer] = layers.splice(from, 1);
    layers.splice(to, 0, layer);
    return { ...p, layers };
  });
}

/* ----------------------------------------------------------------- library */

function noteRecent(entryId: string) {
  const prefs = usePrefs.getState();
  prefs.set({ recents: [entryId, ...prefs.recents.filter((r) => r !== entryId)].slice(0, 12) });
}

/**
 * Use a library entry.
 *  - `replace`: swap the selected picture layer for the entry (effects above it stay).
 *  - `add`: put the entry's layers on top of the stack.
 * Effect entries always add, just above the selected layer.
 */
/** Merge a behaviour's controls and motion into a layer. */
export function withBehaviour(layer: Layer, entry: Entry): Layer {
  const b = entry.behaviour;
  if (!b) return layer;
  return {
    ...layer,
    transform: { ...(layer.transform ?? {}), ...(b.transform ?? {}) },
    motion: { ...(layer.motion ?? {}), ...structuredClone(b.motion) },
  };
}

/** Take every behaviour off a layer: its shared controls go back to normal and their motion is removed. */
export function clearBehaviours(id: string) {
  edit((p) =>
    mapLayer(p, id, (l) => {
      const motion = Object.fromEntries(Object.entries(l.motion ?? {}).filter(([k]) => !k.startsWith('tf:')));
      return { ...l, transform: undefined, motion };
    }),
  );
}

function applyBehaviour(entry: Entry) {
  const { selectedId, project } = useStudio.getState();
  // The selected picture layer, or the top one.
  const target =
    project.layers.find((l) => l.id === selectedId && !isEffectRenderer(l.generatorId) && !l.locked) ??
    [...project.layers].reverse().find((l) => !isEffectRenderer(l.generatorId) && !l.locked);
  const overlays = layersFromEntry(entry);
  if (!target) {
    // Nothing to move yet: start from the mesh gradient.
    const base = getEntry('gradients/mesh-gradient');
    if (!base) return;
    const fresh = layersFromEntry(base).map((l, i) => (i === 0 ? withBehaviour(l, entry) : l));
    edit((p) => ({ ...p, layers: [...p.layers, ...fresh, ...overlays] }));
    useStudio.getState().select(fresh[0].id);
  } else {
    edit((p) => {
      const layers = p.layers.map((l) => (l.id === target.id ? withBehaviour(l, entry) : l));
      const at = layers.findIndex((l) => l.id === target.id);
      layers.splice(at + 1, 0, ...overlays);
      return { ...p, layers };
    });
    useStudio.getState().select(target.id);
  }
  noteRecent(entry.id);
}

/**
 * An art direction builds a whole composition. Replacing swaps every unlocked layer for the
 * direction's layers and takes its background and adjustments (one undo step); adding puts its
 * layers on top of what is there.
 */
function applyDirection(entry: Entry, fresh: Layer[], mode: 'replace' | 'add') {
  crossfadeNext();
  edit((p) => {
    if (mode === 'add') return { ...p, layers: [...p.layers, ...fresh] };
    const kept = p.layers.filter((l) => l.locked);
    const look = entry.look ?? {};
    return {
      ...p,
      layers: [...fresh, ...kept],
      canvas: { ...p.canvas, background: look.background ?? p.canvas.background, transparent: false },
      adjust: { temperature: 0, saturation: 0, brightness: 0, contrast: 0, ...look.adjust },
    };
  });
  // A direction lists its main picture first.
  useStudio.getState().select(fresh[0].id);
  noteRecent(entry.id);
}

let applying = 0;

/**
 * Use a library entry. Its renderer code is loaded first if needed, so the first click on a
 * category may take a moment; a later click replaces an earlier one that is still loading.
 */
export function applyEntry(entryOrId: Entry | string, mode: 'replace' | 'add'): Promise<void> {
  const entry = typeof entryOrId === 'string' ? getEntry(entryOrId) : entryOrId;
  if (!entry) return Promise.resolve();
  const ticket = ++applying;
  useView.getState().set({ loadingEntry: entry.id });
  return ensureEntry(entry).then(
    () => {
      if (ticket !== applying && mode === 'replace') return;
      applyLoadedEntry(entry, mode);
    },
    (e) => {
      useView.getState().set({ loadError: `Could not load “${entry.id}”: ${e instanceof Error ? e.message : String(e)}` });
    },
  ).finally(() => {
    if (ticket === applying) useView.getState().set({ loadingEntry: null });
  });
}

function applyLoadedEntry(entry: Entry, mode: 'replace' | 'add') {
  if (entry.role === 'behaviour') return applyBehaviour(entry);
  const fresh = layersFromEntry(entry);
  if (fresh.length === 0) return;
  if (entry.role === 'direction') return applyDirection(entry, fresh, mode);
  const { selectedId } = useStudio.getState();
  const selectId = entry.role === 'effect' ? fresh[fresh.length - 1].id : fresh[0].id;

  crossfadeNext();
  edit((p) => {
    const layers = [...p.layers];
    const at = layers.findIndex((l) => l.id === selectedId);
    if (entry.role === 'effect') {
      layers.splice(at < 0 ? layers.length : at + 1, 0, ...fresh);
    } else if (mode === 'replace' && at >= 0 && !isEffectRenderer(layers[at].generatorId) && !layers[at].locked) {
      // Keep the old layer's stacking settings so browsing styles does not reset them.
      const old = layers[at];
      fresh[0] = { ...fresh[0], opacity: old.opacity, blend: old.blend };
      layers.splice(at, 1, ...fresh);
    } else if (mode === 'replace' && layers.length === 0) {
      layers.push(...fresh);
    } else {
      layers.splice(at < 0 ? layers.length : at + 1, 0, ...fresh);
    }
    return { ...p, layers };
  });
  useStudio.getState().select(selectId);
  noteRecent(entry.id);
}

/* --------------------------------------------------------------- randomise */

/** Re-roll the selected layer, or every unlocked layer when nothing is selected or `everyLayer` is set. */
export function randomize(scope: RandomScope, everyLayer = false) {
  const { selectedId } = useStudio.getState();
  const base = randomSeed();
  crossfadeNext();
  edit((p) => {
    const targets = everyLayer || !selectedId ? p.layers.map((l) => l.id) : [selectedId];
    let i = 0;
    const layers = p.layers.map((l) => {
      if (!targets.includes(l.id) || l.locked) return l;
      const gen = getGenerator(l.generatorId);
      return gen ? randomizeLayer(l, gen, scope, base + 7919 * i++) : l;
    });
    return { ...p, layers };
  });
}

/** A variation of one layer from a specific seed (used by the variations grid). */
export function variationOf(layer: Layer, scope: RandomScope, seed: number): Layer {
  const gen = getGenerator(layer.generatorId);
  return gen ? randomizeLayer(layer, gen, scope, seed) : layer;
}

export function replaceLayer(id: string, next: Layer) {
  crossfadeNext();
  edit((p) => mapLayer(p, id, () => ({ ...next, id })));
}

/* ---------------------------------------------------------------- document */

export function renameProject(name: string) {
  edit((p) => (p.name === name ? p : { ...p, name }), 'project:name');
}

export function setCanvas(patch: Partial<Project['canvas']>, key?: string) {
  edit((p) => ({ ...p, canvas: { ...p.canvas, ...patch } }), key);
}

export function setTimeline(patch: Partial<Project['timeline']>, key?: string) {
  edit((p) => ({ ...p, timeline: { ...p.timeline, ...patch } }), key);
}

export function setAdjust(patch: Partial<Adjustments>, key?: string) {
  edit((p) => ({ ...p, adjust: { ...p.adjust, ...patch } }), key);
}
