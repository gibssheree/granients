import type { Entry, Generator } from '@/engine/types';
import { CATALOG, CATALOG_BY_ID, type CatalogItem } from '@/catalog/spec';

/**
 * Renderer packs are discovered by file name, so adding a pack never edits a shared file.
 * Each `src/packs/<category>/manifest.ts` exports `entries` (the library cards); the other files
 * export `generators` (the renderer code).
 *
 * The cards are small and load with the app. Renderer code is most of the download, so it loads
 * one category at a time, the first time a layer, thumbnail or export needs it. A renderer's
 * category comes from its id: `retro.synthwave` lives in `packs/retro/`, `gradient.mesh` in
 * `packs/gradients/` (the folder may add an "s"). Gradients load up front, for the starting project.
 *
 * Rule for callers: only put a layer into the document once its renderer is loaded
 * (`ensureRenderers`, `ensureEntry`); everything that reads layers can then look renderers up directly.
 */
interface PackModule {
  generators?: Generator[];
  entries?: Entry[];
}

const manifests = import.meta.glob<PackModule>('./packs/*/manifest.ts', { eager: true });
const upFront = import.meta.glob<PackModule>(['./packs/gradients/*.ts', '!./packs/gradients/manifest.ts', '!./packs/**/*.test.ts'], { eager: true });
const later = import.meta.glob<PackModule>(['./packs/*/*.ts', '!./packs/*/manifest.ts', '!./packs/gradients/*.ts', '!./packs/**/*.test.ts']);

const generators = new Map<string, Generator>();
const entries = new Map<string, Entry>();
const problems: string[] = [];
/** Which folder each loaded renderer came from, so QA can check ids match folders. */
const origin = new Map<string, string>();

const folderOf = (path: string) => path.split('/')[2];

function register(path: string, mod: PackModule) {
  for (const gen of mod.generators ?? []) {
    if (generators.has(gen.id)) problems.push(`Duplicate renderer id "${gen.id}" in ${path}`);
    generators.set(gen.id, gen);
    origin.set(gen.id, folderOf(path));
  }
  if (mod.entries?.length && !path.endsWith('/manifest.ts')) problems.push(`${path} exports entries; library entries belong in manifest.ts`);
}

for (const [path, mod] of Object.entries(manifests)) {
  for (const entry of mod.entries ?? []) {
    if (!CATALOG_BY_ID.has(entry.id)) problems.push(`Entry "${entry.id}" in ${path} is not in the catalogue`);
    if (entries.has(entry.id)) problems.push(`Duplicate entry id "${entry.id}" in ${path}`);
    entries.set(entry.id, entry);
  }
  for (const gen of mod.generators ?? []) problems.push(`${path} defines renderer "${gen.id}"; renderers belong in their own files`);
}
for (const [path, mod] of Object.entries(upFront)) register(path, mod);

/* --------------------------------------------------------------- loading */

const loaders = new Map<string, (() => Promise<PackModule>)[]>();
for (const [path, load] of Object.entries(later)) {
  const folder = folderOf(path);
  const list = loaders.get(folder) ?? [];
  list.push(() => load().then((mod) => (register(path, mod), mod)));
  loaders.set(folder, list);
}
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

/** The pack folder a renderer id belongs to, or undefined if no folder matches. */
export function rendererFolder(id: string): string | undefined {
  const prefix = id.split('.')[0];
  if (loaders.has(prefix) || prefix === 'gradients') return prefix;
  if (loaders.has(`${prefix}s`) || prefix === 'gradient') return `${prefix}s`;
  return undefined;
}

function loadFolder(folder: string): Promise<void> {
  let job = loading.get(folder);
  if (!job) {
    job = Promise.all((loaders.get(folder) ?? []).map((load) => load())).then(() => listeners.forEach((fn) => fn()));
    // Let a failed download (offline, say) be tried again next time.
    job.catch(() => loading.delete(folder));
    loading.set(folder, job);
  }
  return job;
}

/** Load the code for these renderers, if it is not loaded yet. */
export function ensureRenderers(ids: Iterable<string>): Promise<void> {
  const folders = new Set<string>();
  for (const id of ids) {
    if (generators.has(id)) continue;
    const folder = rendererFolder(id);
    if (folder && loaders.has(folder)) folders.add(folder);
  }
  return folders.size ? Promise.all([...folders].map(loadFolder)).then(() => undefined) : Promise.resolve();
}

/** Load every renderer an entry (and, for effects and behaviours, its preview picture) needs. */
export function ensureEntry(entry: Entry, extra: string[] = []): Promise<void> {
  return ensureRenderers([...entry.layers.map((l) => l.generator), ...extra]);
}

/** Load all renderer code (QA, and anything that needs the whole library). */
export function loadAllRenderers(): Promise<void> {
  return Promise.all([...loaders.keys()].map(loadFolder)).then(() => undefined);
}

/** Called whenever a category of renderers finishes loading. Returns an unsubscribe function. */
export function onRenderersLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* ---------------------------------------------------------------- lookup */

export const getGenerator = (id: string) => generators.get(id);
/** Whether a layer's renderer works on the picture beneath it (an effect, or a simulation that reads it, like video feedback). */
export const isEffectRenderer = (id: string) => {
  const gen = generators.get(id);
  return !!gen && (gen.kind === 'effect' || !!gen.caps.backdrop);
};
export const getEntry = (id: string) => entries.get(id);
/** Renderers loaded so far (all of them after `loadAllRenderers`). */
export const allGenerators = () => [...generators.values()];
export const allEntries = () => [...entries.values()];

/** Registration mistakes. Complete only after `loadAllRenderers`; reported by the QA page. */
export function registryProblems(): string[] {
  const found = [...problems];
  for (const [id, folder] of origin) {
    if (rendererFolder(id) !== folder) found.push(`Renderer "${id}" is in packs/${folder}/, but its id says ${rendererFolder(id) ? `packs/${rendererFolder(id)}/` : 'no folder'}; ids must start with their folder name`);
  }
  if (loading.size === loaders.size) {
    for (const entry of entries.values()) {
      for (const layer of entry.layers) if (!generators.has(layer.generator)) found.push(`Entry "${entry.id}" uses unknown renderer "${layer.generator}"`);
    }
  }
  return found;
}

export interface LibraryItem extends CatalogItem {
  entry: Entry;
}

/** Built entries in catalogue order. Catalogue items without an entry are not listed anywhere in the app. */
export const LIBRARY: LibraryItem[] = CATALOG.flatMap((item) => {
  const entry = entries.get(item.id);
  return entry ? [{ ...item, entry }] : [];
});

export const COVERAGE = { built: LIBRARY.length, total: CATALOG.length };
