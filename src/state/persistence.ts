import type { Project } from '@/engine/types';
import { uid } from '@/engine/rng';
import { ensureRenderers } from '@/registry';
import { newProject, reviveProject } from './project';
import { usePrefs } from './prefs';
import { useStudio } from './store';

const DB_NAME = 'generative-studio';
const DB_VERSION = 2;
const PROJECTS = 'projects';
const THUMBS = 'thumbs';
const PRESETS = 'presets';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('This browser has no local database (IndexedDB).'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(THUMBS)) db.createObjectStore(THUMBS);
      if (!db.objectStoreNames.contains(PRESETS)) db.createObjectStore(PRESETS, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      // Let a newer version of the app (in another tab) upgrade the database.
      req.result.onversionchange = () => {
        req.result.close();
        dbPromise = null;
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not open the local database.'));
    req.onblocked = () => reject(new Error('Close other Generative Studio tabs so the local database can be updated, then reload.'));
  });
  return dbPromise;
}

/** Database errors in plain words; the browser's own messages are terse. */
function explain(error: DOMException | Error | null): Error {
  if (error?.name === 'QuotaExceededError') {
    return new Error('This device has run out of space for saved work. Delete old projects or presets (Projects menu, Mine in the library), or keep this one as a project file.');
  }
  if (error?.name === 'InvalidStateError' || error?.name === 'UnknownError') {
    return new Error('The browser’s local storage is not available (private browsing can turn it off). Keep your work as a project file from the Projects menu.');
  }
  return error instanceof Error ? error : new Error('The local database could not save this.');
}

function request<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let tx: IDBTransaction;
        try {
          tx = db.transaction(store, mode);
        } catch (e) {
          reject(explain(e as DOMException));
          return;
        }
        const req = run(tx.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(explain(req.error));
        // A full disk is often reported on the transaction rather than the request.
        tx.onabort = () => reject(explain(tx.error));
      }),
  );
}

/* ---------------------------------------------------------------- projects */

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  layers: number;
  width: number;
  height: number;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await request<Project[]>(PROJECTS, 'readonly', (s) => s.getAll());
  return all
    .map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, layers: p.layers?.length ?? 0, width: p.canvas?.width ?? 0, height: p.canvas?.height ?? 0 }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveNow(): Promise<void> {
  const state = useStudio.getState();
  const project: Project = { ...state.project, updatedAt: Date.now() };
  state.setSaveStatus('saving');
  try {
    await request(PROJECTS, 'readwrite', (s) => s.put(project));
    usePrefs.getState().set({ lastProjectId: project.id });
    // Only report "saved" if nothing changed while the write was in flight.
    if (useStudio.getState().project === state.project) useStudio.getState().setSaveStatus('saved');
    else useStudio.getState().setSaveStatus('unsaved');
  } catch (e) {
    useStudio.getState().setSaveStatus('error', e instanceof Error ? e.message : String(e));
  }
}

export async function openProject(id: string): Promise<boolean> {
  const raw = await request<Project | undefined>(PROJECTS, 'readonly', (s) => s.get(id));
  if (!raw) return false;
  // Load the styles this project uses before checking its layers, or they would be dropped as unknown.
  await ensureRenderers((raw.layers ?? []).map((l) => l.generatorId));
  useStudio.getState().load(reviveProject(raw));
  usePrefs.getState().set({ lastProjectId: id });
  return true;
}

export async function createProject(): Promise<void> {
  await saveNow();
  useStudio.getState().load(newProject());
  await saveNow();
}

export async function duplicateProject(): Promise<void> {
  await saveNow();
  const current = useStudio.getState().project;
  useStudio.getState().load({ ...current, id: uid('P'), name: `${current.name} copy`, createdAt: Date.now() });
  await saveNow();
}

export async function deleteProject(id: string): Promise<void> {
  await request(PROJECTS, 'readwrite', (s) => s.delete(id));
  if (usePrefs.getState().lastProjectId === id) usePrefs.getState().set({ lastProjectId: null });
}

/** A project as a file someone can keep or pass on. */
export const PROJECT_FILE_FORMAT = 'generative-studio-project';

export function projectFile(project: Project): Blob {
  return new Blob([JSON.stringify({ format: PROJECT_FILE_FORMAT, version: 1, project }, null, 1)], { type: 'application/json' });
}

/**
 * Open a project file as a new project (it never overwrites one already here).
 * Returns a warning when part of it could not be used.
 */
export async function importProjectFile(file: File): Promise<string | null> {
  let data: { format?: string; project?: Project };
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error(`“${file.name}” is not a project file (it is not valid JSON).`);
  }
  if (data?.format !== PROJECT_FILE_FORMAT || !data.project || !Array.isArray(data.project.layers)) throw new Error(`“${file.name}” is not a Generative Studio project file.`);
  await ensureRenderers(data.project.layers.map((l) => l?.generatorId).filter((id): id is string => typeof id === 'string'));
  const revived = reviveProject(data.project);
  const dropped = data.project.layers.length - revived.layers.length;
  await saveNow();
  useStudio.getState().load({ ...revived, id: uid('P'), createdAt: Date.now() });
  await saveNow();
  return dropped > 0 ? `${dropped} layer${dropped > 1 ? 's use styles' : ' uses a style'} this version does not have, so ${dropped > 1 ? 'they were' : 'it was'} left out.` : null;
}

/* ----------------------------------------------------------------- presets */

export interface StoredPreset {
  id: string;
  name: string;
  createdAt: number;
  /** One layer, or a whole composition (every layer plus the background and adjustments). */
  kind: 'layer' | 'composition';
  layers: Project['layers'];
  background?: string;
  adjust?: Project['adjust'];
  duration?: number;
  thumb?: Blob;
}

export function listPresetRecords(): Promise<StoredPreset[]> {
  return request<StoredPreset[]>(PRESETS, 'readonly', (s) => s.getAll());
}

export function putPresetRecord(preset: StoredPreset): Promise<void> {
  return request(PRESETS, 'readwrite', (s) => s.put(preset)).then(() => undefined);
}

export function deletePresetRecord(id: string): Promise<void> {
  return request(PRESETS, 'readwrite', (s) => s.delete(id)).then(() => undefined);
}

/* -------------------------------------------------------------- thumbnails */

export function getThumb(key: string): Promise<Blob | undefined> {
  return request<Blob | undefined>(THUMBS, 'readonly', (s) => s.get(key)).catch(() => undefined);
}

export function putThumb(key: string, blob: Blob): Promise<void> {
  return request(THUMBS, 'readwrite', (s) => s.put(blob, key)).then(
    () => undefined,
    () => undefined,
  );
}

/* ---------------------------------------------------------------- autosave */

let started = false;

/** Load the last project (or keep the fresh one) and save automatically after changes settle. */
export async function startPersistence(): Promise<void> {
  if (started) return;
  started = true;

  const last = usePrefs.getState().lastProjectId;
  try {
    if (!last || !(await openProject(last))) await saveNow();
  } catch (e) {
    useStudio.getState().setSaveStatus('error', e instanceof Error ? e.message : String(e));
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let seen = useStudio.getState().project;
  useStudio.subscribe((state) => {
    // Wait for a drag to finish; the change is picked up when the gesture ends.
    if (state.txBase || state.project === seen) return;
    seen = state.project;
    clearTimeout(timer);
    timer = setTimeout(() => void saveNow(), 900);
  });
  addEventListener('pagehide', () => {
    if (useStudio.getState().saveStatus === 'unsaved') void saveNow();
  });
}
