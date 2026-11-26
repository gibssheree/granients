import { beforeEach, describe, expect, it } from 'vitest';
import { newProject } from './project';
import { useStudio } from './store';

const rename = (name: string, key?: string) => useStudio.getState().edit((p) => ({ ...p, name }), key);
const name = () => useStudio.getState().project.name;

describe('undo history', () => {
  beforeEach(() => useStudio.getState().load(newProject('start')));

  it('starts a new project with a mesh gradient layer selected', () => {
    const { project, selectedId } = useStudio.getState();
    expect(project.layers).toHaveLength(1);
    expect(project.layers[0].generatorId).toBe('gradient.mesh');
    expect(selectedId).toBe(project.layers[0].id);
    expect(project.canvas).toMatchObject({ width: 1920, height: 1080 });
  });

  it('undoes and redoes edits, and a new edit clears redo', () => {
    rename('one');
    rename('two');
    useStudio.getState().undo();
    expect(name()).toBe('one');
    useStudio.getState().undo();
    expect(name()).toBe('start');
    useStudio.getState().undo();
    expect(name()).toBe('start');
    useStudio.getState().redo();
    expect(name()).toBe('one');
    rename('three');
    expect(useStudio.getState().future).toHaveLength(0);
    useStudio.getState().redo();
    expect(name()).toBe('three');
  });

  it('ignores edits that change nothing', () => {
    useStudio.getState().edit((p) => p);
    expect(useStudio.getState().past).toHaveLength(0);
    expect(useStudio.getState().saveStatus).toBe('saved');
  });

  it('turns a whole drag into one undo step', () => {
    const s = useStudio.getState();
    s.beginTx();
    for (const n of ['a', 'b', 'c', 'd']) rename(n);
    expect(useStudio.getState().past).toHaveLength(0);
    useStudio.getState().endTx();
    expect(useStudio.getState().past).toHaveLength(1);
    useStudio.getState().undo();
    expect(name()).toBe('start');
  });

  it('adds no step for a drag that changed nothing', () => {
    useStudio.getState().beginTx();
    useStudio.getState().endTx();
    expect(useStudio.getState().past).toHaveLength(0);
  });

  it('merges quick edits that share a key, but not different keys', () => {
    rename('a', 'typing');
    rename('ab', 'typing');
    rename('abc', 'typing');
    expect(useStudio.getState().past).toHaveLength(1);
    rename('other', 'something-else');
    expect(useStudio.getState().past).toHaveLength(2);
    useStudio.getState().undo();
    useStudio.getState().undo();
    expect(name()).toBe('start');
  });

  it('keeps the selection valid after undoing a layer change', () => {
    const first = useStudio.getState().project.layers[0];
    useStudio.getState().edit((p) => ({ ...p, layers: [...p.layers, { ...first, id: 'second' }] }));
    useStudio.getState().select('second');
    useStudio.getState().undo();
    expect(useStudio.getState().selectedId).toBe(first.id);
    useStudio.getState().edit((p) => ({ ...p, layers: [] }));
    expect(useStudio.getState().selectedId).toBeNull();
  });

  it('marks the project unsaved after a change', () => {
    rename('changed');
    expect(useStudio.getState().saveStatus).toBe('unsaved');
  });
});
