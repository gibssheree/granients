import type { Entry, Generator } from '@/engine/types';
import { CATALOG, CATALOG_BY_ID, type CatalogItem } from '@/catalog/spec';

/**
 * Renderer packs are discovered by file name, so adding a pack never edits a shared file.
 * Any module under `src/packs/<category>/` may export `generators` and/or `entries`.
 */
interface PackModule {
  generators?: Generator[];
  entries?: Entry[];
}

const modules = import.meta.glob<PackModule>('./packs/*/*.ts', { eager: true });

const generators = new Map<string, Generator>();
const entries = new Map<string, Entry>();
const problems: string[] = [];

for (const [path, mod] of Object.entries(modules)) {
  if (path.endsWith('.test.ts')) continue;
  for (const gen of mod.generators ?? []) {
    if (generators.has(gen.id)) problems.push(`Duplicate renderer id "${gen.id}" in ${path}`);
    generators.set(gen.id, gen);
  }
  for (const entry of mod.entries ?? []) {
    if (!CATALOG_BY_ID.has(entry.id)) problems.push(`Entry "${entry.id}" in ${path} is not in the catalogue`);
    if (entries.has(entry.id)) problems.push(`Duplicate entry id "${entry.id}" in ${path}`);
    entries.set(entry.id, entry);
  }
}
for (const entry of entries.values()) {
  for (const layer of entry.layers) {
    if (!generators.has(layer.generator)) problems.push(`Entry "${entry.id}" uses unknown renderer "${layer.generator}"`);
  }
}

export const getGenerator = (id: string) => generators.get(id);
/** Whether a layer's renderer works on the picture beneath it (an effect, or a simulation that reads it, like video feedback). */
export const isEffectRenderer = (id: string) => {
  const gen = generators.get(id);
  return !!gen && (gen.kind === 'effect' || !!gen.caps.backdrop);
};
export const getEntry = (id: string) => entries.get(id);
export const allGenerators = () => [...generators.values()];
export const allEntries = () => [...entries.values()];
/** Registration mistakes found at start-up. Reported by the QA page. */
export const registryProblems = () => [...problems];

export interface LibraryItem extends CatalogItem {
  entry: Entry;
}

/** Built entries in catalogue order. Catalogue items without an entry are not listed anywhere in the app. */
export const LIBRARY: LibraryItem[] = CATALOG.flatMap((item) => {
  const entry = entries.get(item.id);
  return entry ? [{ ...item, entry }] : [];
});

export const COVERAGE = { built: LIBRARY.length, total: CATALOG.length };
