import { create } from 'zustand';
import type { Project } from '@/engine/types';
import { newProject } from './project';

const HISTORY_LIMIT = 120;
const COALESCE_MS = 700;

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error';

interface StudioState {
  project: Project;
  selectedId: string | null;
  past: Project[];
  future: Project[];
  /** Snapshot taken when a drag began; while set, edits do not add undo steps. */
  txBase: Project | null;
  lastCommit: { key: string; at: number } | null;
  saveStatus: SaveStatus;
  saveError: string | null;

  /** Replace the whole document (open, new). Clears undo history. */
  load(project: Project): void;
  /**
   * Change the document. Returning the same object means "no change".
   * Edits sharing a `coalesceKey` within a short time merge into one undo step (typing, arrow keys).
   */
  edit(fn: (p: Project) => Project, coalesceKey?: string): void;
  /** Start a gesture (pointer down on a slider). Everything until `endTx` is one undo step. */
  beginTx(): void;
  endTx(): void;
  undo(): void;
  redo(): void;
  select(id: string | null): void;
  setSaveStatus(status: SaveStatus, error?: string | null): void;
}

function fixSelection(project: Project, selectedId: string | null): string | null {
  if (selectedId && project.layers.some((l) => l.id === selectedId)) return selectedId;
  return project.layers.length ? project.layers[project.layers.length - 1].id : null;
}

export const useStudio = create<StudioState>()((set) => {
  const initial = newProject();
  return {
    project: initial,
    selectedId: fixSelection(initial, null),
    past: [],
    future: [],
    txBase: null,
    lastCommit: null,
    saveStatus: 'saved',
    saveError: null,

    load: (project) =>
      set({ project, selectedId: fixSelection(project, null), past: [], future: [], txBase: null, lastCommit: null, saveStatus: 'saved', saveError: null }),

    edit: (fn, coalesceKey) =>
      set((s) => {
        const next = fn(s.project);
        if (next === s.project) return s;
        if (s.txBase) return { project: next, saveStatus: 'unsaved' };
        const now = performance.now();
        const merge = !!coalesceKey && s.lastCommit?.key === coalesceKey && now - s.lastCommit.at < COALESCE_MS && s.past.length > 0;
        return {
          project: next,
          past: merge ? s.past : [...s.past, s.project].slice(-HISTORY_LIMIT),
          future: [],
          lastCommit: coalesceKey ? { key: coalesceKey, at: now } : null,
          selectedId: fixSelection(next, s.selectedId),
          saveStatus: 'unsaved',
        };
      }),

    beginTx: () => set((s) => (s.txBase ? s : { txBase: s.project })),

    endTx: () =>
      set((s) => {
        if (!s.txBase) return s;
        const changed = s.txBase !== s.project;
        return {
          txBase: null,
          lastCommit: null,
          past: changed ? [...s.past, s.txBase].slice(-HISTORY_LIMIT) : s.past,
          future: changed ? [] : s.future,
        };
      }),

    undo: () =>
      set((s) => {
        if (s.txBase || s.past.length === 0) return s;
        const previous = s.past[s.past.length - 1];
        return {
          project: previous,
          past: s.past.slice(0, -1),
          future: [s.project, ...s.future],
          lastCommit: null,
          selectedId: fixSelection(previous, s.selectedId),
          saveStatus: 'unsaved',
        };
      }),

    redo: () =>
      set((s) => {
        if (s.txBase || s.future.length === 0) return s;
        const next = s.future[0];
        return {
          project: next,
          past: [...s.past, s.project],
          future: s.future.slice(1),
          lastCommit: null,
          selectedId: fixSelection(next, s.selectedId),
          saveStatus: 'unsaved',
        };
      }),

    select: (id) => set({ selectedId: id }),
    setSaveStatus: (saveStatus, error = null) => set({ saveStatus, saveError: error }),
  };
});

export const getProject = () => useStudio.getState().project;
