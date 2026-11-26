import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BookmarkPlus, ChevronRight, Copy, Dices, Eye, EyeOff, GripVertical, Lock, LockOpen, RotateCcw, SkipBack, Trash2 } from 'lucide-react';
import { CATALOG_BY_ID } from '@/catalog/spec';
import { scatterPoints } from '@/engine/randomize';
import { createRng, randomSeed } from '@/engine/rng';
import { TRANSFORM_KEYS, TRANSFORM_PARAMS, hasLayerTransform, keyframeValue, tfKey } from '@/engine/motion';
import { controlLabels } from '@/engine/playground';
import { BLEND_MODES, GROUP_LABELS, type BlendMode, type Generator, type Layer, type ParamDef, type ParamGroup, type ParamValue, type Vec2 } from '@/engine/types';
import { getEntry, getGenerator, isEffectRenderer } from '@/registry';
import {
  clearBehaviours,
  duplicateLayer,
  moveLayer,
  removeLayer,
  resetParam,
  setAdjust,
  setCanvas,
  setCode,
  setKeyframeAt,
  setParam,
  setTransform,
  toggleLock,
  updateLayer,
} from '@/state/actions';
import { useStudio } from '@/state/store';
import { useView } from '@/state/view';
import { clock } from '@/state/clock';
import { CodeEditor } from '@/ui/CodeEditor';
import { MotionButton, usePlayhead } from '@/ui/MotionEditor';
import { ColorSwatch } from '@/ui/ColorPicker';
import { PaletteEditor } from '@/ui/PaletteEditor';
import { IconButton, NumberField, Popover, Segmented, Slider, Toggle, usePopover, cx } from '@/ui/controls';
import { savePreset } from '@/state/presets';
import { renderLayersThumbnail } from './thumbnails';
import { stage } from './stage';

const begin = () => useStudio.getState().beginTx();
const end = () => useStudio.getState().endTx();

/* ------------------------------------------------------------------- layers */

const ROW_H = 32;

function LayerRow({ layer, index, count, selected }: { layer: Layer; index: number; count: number; selected: boolean }) {
  const select = useStudio((s) => s.select);
  const [renaming, setRenaming] = useState(false);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const effect = isEffectRenderer(layer.generatorId);

  // The list shows the top layer first, so moving down the screen means a lower stack index.
  const targetIndex = (dy: number) => Math.max(0, Math.min(count - 1, index - Math.round(dy / ROW_H)));

  return (
    <div
      role="option"
      aria-selected={selected}
      className={cx(
        'group relative flex h-[32px] items-center gap-0.5 rounded-[7px] pl-0.5 pr-1 transition-colors',
        selected ? 'bg-active' : 'hover:bg-hover',
        !layer.visible && 'text-fg-3',
      )}
      onClick={() => select(layer.id)}
    >
      {dropAt !== null && dropAt !== index && (
        <div className="pointer-events-none absolute inset-x-1 h-[2px] rounded bg-accent" style={{ top: (index - dropAt) * ROW_H + (dropAt > index ? -1 : ROW_H - 1) }} />
      )}
      <button
        type="button"
        aria-label={`Reorder ${layer.name}. Drag, or use [ and ] to move.`}
        title="Drag to reorder"
        className="flex h-full w-[16px] flex-none cursor-grab touch-none items-center justify-center text-fg-3 opacity-0 active:cursor-grabbing group-hover:opacity-100 focus-visible:opacity-100"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { y: e.clientY, moved: false };
          select(layer.id);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dy = e.clientY - drag.current.y;
          if (Math.abs(dy) > 4) drag.current.moved = true;
          setDropAt(drag.current.moved ? targetIndex(dy) : null);
        }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          const to = targetIndex(e.clientY - drag.current.y);
          const moved = drag.current.moved;
          drag.current = null;
          setDropAt(null);
          if (moved && to !== index) moveLayer(layer.id, to);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDropAt(null);
        }}
      >
        <GripVertical size={12} />
      </button>

      <span
        className={cx('flex size-[18px] flex-none items-center justify-center rounded-[5px] text-[9px] font-bold', effect ? 'bg-accent-dim text-accent' : 'bg-raised text-fg-2 ring-1 ring-line-2')}
        title={effect ? 'Effect: changes everything beneath it' : 'Picture layer'}
      >
        {effect ? 'fx' : index + 1}
      </span>

      {renaming ? (
        <input
          autoFocus
          aria-label="Layer name"
          className="field mx-1 !h-[22px] min-w-0 flex-1"
          defaultValue={layer.name}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            const name = e.currentTarget.value.trim();
            if (name && name !== layer.name) updateLayer(layer.id, { name });
            setRenaming(false);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setRenaming(false);
          }}
        />
      ) : (
        <span className="mx-1.5 min-w-0 flex-1 truncate" title="Double-click to rename" onDoubleClick={() => setRenaming(true)}>
          {layer.name}
        </span>
      )}

      <div className={cx('flex items-center', !selected && 'opacity-0 focus-within:opacity-100 group-hover:opacity-100')}>
        <IconButton
          label="Duplicate layer (⌘D)"
          small
          onClick={(e) => {
            e.stopPropagation();
            duplicateLayer(layer.id);
          }}
        >
          <Copy size={12} />
        </IconButton>
        <IconButton
          label={layer.locked ? 'Unlock to delete' : 'Delete layer'}
          small
          disabled={layer.locked}
          onClick={(e) => {
            e.stopPropagation();
            removeLayer(layer.id);
          }}
        >
          <Trash2 size={12} />
        </IconButton>
      </div>
      <IconButton
        label={layer.locked ? 'Unlock layer' : 'Lock layer (Randomise and the canvas handles will skip it)'}
        small
        on={layer.locked}
        className={cx(!layer.locked && !selected && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100')}
        onClick={(e) => {
          e.stopPropagation();
          updateLayer(layer.id, { locked: !layer.locked });
        }}
      >
        {layer.locked ? <Lock size={12} /> : <LockOpen size={12} />}
      </IconButton>
      <IconButton
        label={layer.visible ? 'Hide layer' : 'Show layer'}
        small
        onClick={(e) => {
          e.stopPropagation();
          updateLayer(layer.id, { visible: !layer.visible });
        }}
      >
        {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
      </IconButton>
    </div>
  );
}

function SavePresetButton() {
  const pop = usePopover();
  const selected = useStudio((s) => s.project.layers.find((l) => l.id === s.selectedId));
  const projectName = useStudio((s) => s.project.name);
  const count = useStudio((s) => s.project.layers.length);
  const [kind, setKind] = useState<'layer' | 'composition'>('layer');
  const [name, setName] = useState('');
  const [state, setState] = useState<{ status: 'idle' | 'saving' | 'error'; message?: string }>({ status: 'idle' });
  const which = selected ? kind : 'composition';

  useEffect(() => {
    if (!pop.open) return;
    setState({ status: 'idle' });
    setKind(selected ? 'layer' : 'composition');
    setName(selected ? selected.name : projectName);
    // Only when the popover opens: typing a name must not be overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pop.open]);

  const save = async () => {
    setState({ status: 'saving' });
    try {
      await savePreset(name, which, renderLayersThumbnail);
      pop.close();
    } catch (e) {
      setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <>
      <IconButton ref={pop.anchor} label="Save as preset" small on={pop.open} disabled={count === 0} onClick={pop.toggle}>
        <BookmarkPlus size={13} />
      </IconButton>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} placement="bottom-end" label="Save as preset" className="w-[264px] !p-3">
        <div className="flex flex-col gap-2.5">
          <span className="text-[12.5px] font-semibold">Save as preset</span>
          <Segmented<'layer' | 'composition'>
            label="What to save"
            value={which}
            onChange={(k) => {
              setKind(k);
              setName(k === 'layer' && selected ? selected.name : projectName);
            }}
            options={[
              ...(selected ? [{ value: 'layer' as const, label: 'This layer' }] : []),
              { value: 'composition', label: count > 1 ? `All ${count} layers` : 'Composition' },
            ]}
          />
          <input
            aria-label="Preset name"
            className="field"
            value={name}
            autoFocus
            spellCheck={false}
            onChange={(e) => setName(e.currentTarget.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') void save();
            }}
          />
          <p className="text-[11px] leading-snug text-fg-3">
            {which === 'layer'
              ? 'Keeps the style, settings, colours, seed and motion of this layer.'
              : 'Keeps every layer with its blend mode, plus the background, adjustments and loop length.'}{' '}
            Find it under Mine in the library.
          </p>
          {state.status === 'error' && <p className="text-[11.5px] text-danger">{state.message}</p>}
          <button type="button" className="tbtn primary justify-center" disabled={state.status === 'saving'} onClick={() => void save()}>
            {state.status === 'saving' ? 'Saving…' : 'Save preset'}
          </button>
        </div>
      </Popover>
    </>
  );
}

function LayersPanel() {
  const layers = useStudio((s) => s.project.layers);
  const selectedId = useStudio((s) => s.selectedId);
  const select = useStudio((s) => s.select);
  const selected = layers.find((l) => l.id === selectedId);

  return (
    <section aria-label="Layers" className="flex-none border-b border-line p-2.5 pb-3">
      <div className="flex h-[22px] items-center justify-between gap-1 px-1">
        <span className="section-title flex-1">Layers</span>
        <SavePresetButton />
        <button
          type="button"
          className="tbtn !h-[22px] !px-2 text-[11px]"
          data-on={!selectedId}
          title="Edit the canvas size, background and overall adjustments"
          onClick={() => select(null)}
        >
          Canvas
        </button>
      </div>
      <div
        role="listbox"
        aria-label="Layer stack, top first"
        className="mt-1 flex max-h-[232px] flex-col overflow-y-auto"
        onClick={(e) => {
          if (e.target === e.currentTarget) select(null);
        }}
      >
        {layers.length === 0 && <div className="px-2 py-5 text-center text-fg-3">No layers yet. Pick a style from the library.</div>}
        {[...layers].reverse().map((layer) => (
          <LayerRow key={layer.id} layer={layer} index={layers.indexOf(layer)} count={layers.length} selected={layer.id === selectedId} />
        ))}
      </div>

      {selected && (
        <div className="mt-2.5 flex flex-col gap-1.5 px-1">
          <div className="flex items-center gap-2">
            <span className="label w-[64px] flex-none">Opacity</span>
            <Slider
              label="Layer opacity"
              value={selected.opacity}
              min={0}
              max={1}
              step={0.01}
              onBegin={begin}
              onEnd={end}
              onReset={() => updateLayer(selected.id, { opacity: 1 })}
              onChange={(opacity) => updateLayer(selected.id, { opacity }, `opacity:${selected.id}`)}
            />
            <NumberField label="Layer opacity" className="!w-[50px]" value={selected.opacity * 100} min={0} max={100} digits={0} suffix="%" onChange={(v) => updateLayer(selected.id, { opacity: v / 100 })} />
          </div>
          <div className="flex items-center gap-2">
            <span className="label w-[64px] flex-none">Blend</span>
            <select aria-label="Blend mode" className="field" value={selected.blend} onChange={(e) => updateLayer(selected.id, { blend: e.currentTarget.value as BlendMode })}>
              {BLEND_MODES.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </section>
  );
}

/* --------------------------------------------------------------- properties */

function Row({ label, hint, locked, onLock, onReset, motion, children }: { label: string; hint?: string; locked?: boolean; onLock?(): void; onReset?(): void; motion?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="group flex min-h-[26px] items-center gap-2">
      <span className="label w-[80px] flex-none" title={[hint, onReset && 'Double-click to reset.'].filter(Boolean).join(' ')} onDoubleClick={onReset}>
        {label}
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
      {motion}
      {onLock && (
        <IconButton
          label={locked ? `Unlock ${label} for Randomise` : `Keep ${label} when randomising`}
          small
          on={locked}
          className={cx('-mr-1 !w-[18px]', !locked && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100')}
          onClick={onLock}
        >
          {locked ? <Lock size={11} /> : <LockOpen size={11} />}
        </IconButton>
      )}
    </div>
  );
}

/**
 * One control. `target` says where the value lives: the renderer's parameters, or the shared layer
 * controls. A keyframed control shows its value at the playhead and edits the keyframe there.
 */
function ParamControl({ layer, name, def: rawDef, labelOverride, target = 'params' }: { layer: Layer; name: string; def: ParamDef; labelOverride?: string; target?: 'params' | 'transform' }) {
  const def = labelOverride ? ({ ...rawDef, label: labelOverride } as ParamDef) : rawDef;
  const motionKey = target === 'transform' ? tfKey(name) : name;
  const keyframes = layer.motion?.[motionKey]?.keyframes;
  const keyed = !!keyframes?.length;
  const time = usePlayhead(keyed);
  const stored = (target === 'transform' ? layer.transform?.[name] : layer.params[name]) ?? def.default;
  const value = keyed ? (keyframeValue(def, keyframes, time) ?? stored) : stored;
  const key = `param:${layer.id}:${motionKey}`;
  const set = (v: ParamValue, coalesce: string | undefined = key) => {
    if (keyed) setKeyframeAt(layer.id, motionKey, clock.time, v, coalesce);
    else if (target === 'transform') setTransform(layer.id, name, v, coalesce);
    else setParam(layer.id, name, v, coalesce);
  };
  const common = {
    label: def.label,
    hint: def.hint,
    locked: target === 'params' ? !!layer.locks[name] : undefined,
    onLock: target === 'params' ? () => toggleLock(layer.id, name) : undefined,
    onReset: () => (target === 'transform' ? setTransform(layer.id, name, def.default) : resetParam(layer.id, name)),
    motion: <MotionButton layer={layer} motionKey={motionKey} def={def} label={def.label} value={value} />,
  };

  switch (def.type) {
    case 'float':
    case 'int': {
      const step = def.type === 'int' ? 1 : (def.step ?? (def.max - def.min <= 2 ? 0.01 : def.max - def.min <= 12 ? 0.05 : 0.5));
      const digits = def.type === 'int' ? 0 : step >= 1 ? 0 : step >= 0.05 ? 2 : 2;
      return (
        <Row {...common}>
          <Slider label={def.label} value={value as number} min={def.min} max={def.max} step={step} onBegin={begin} onEnd={end} onReset={common.onReset} onChange={(v) => set(v)} />
          <NumberField
            label={def.label}
            className={def.type === 'float' && def.unit ? '!w-[64px]' : '!w-[50px]'}
            value={value as number}
            min={def.min}
            max={def.max}
            step={step}
            digits={digits}
            suffix={def.type === 'float' && def.unit ? ` ${def.unit}` : ''}
            onChange={(v) => set(def.type === 'int' ? Math.round(v) : v)}
          />
        </Row>
      );
    }
    case 'angle':
      return (
        <Row {...common}>
          <Slider label={def.label} value={(((value as number) % 360) + 360) % 360} min={0} max={360} step={1} onBegin={begin} onEnd={end} onReset={common.onReset} onChange={(v) => set(v)} />
          <NumberField label={def.label} className="!w-[50px]" value={value as number} min={-3600} max={3600} step={1} digits={0} suffix="°" onChange={(v) => set(v)} />
        </Row>
      );
    case 'bool':
      return (
        <Row {...common}>
          <span className="flex-1" />
          <Toggle label={def.label} checked={value as boolean} onChange={(v) => set(v, undefined)} />
        </Row>
      );
    case 'select':
      return (
        <Row {...common}>
          {def.options.length <= 3 ? (
            <Segmented label={def.label} value={value as string} options={def.options} onChange={(v) => set(v, undefined)} />
          ) : (
            <select aria-label={def.label} className="field" value={value as string} onChange={(e) => set(e.currentTarget.value, undefined)}>
              {def.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
        </Row>
      );
    case 'color':
      return (
        <Row {...common}>
          <ColorSwatch label={def.label} value={value as string} onChange={(v) => set(v)} onBegin={begin} onEnd={end} className="size-[22px]" />
          <span className="label flex-1 font-mono text-[11px]">{value as string}</span>
        </Row>
      );
    case 'point': {
      const [x, y] = value as Vec2;
      return (
        <Row {...common} hint={[def.hint, 'You can also drag the handle on the canvas.'].filter(Boolean).join(' ')}>
          <NumberField label={`${def.label} X`} value={x * 100} min={0} max={100} step={1} digits={1} suffix="%" onChange={(v) => set([v / 100, y])} />
          <NumberField label={`${def.label} Y`} value={y * 100} min={0} max={100} step={1} digits={1} suffix="%" onChange={(v) => set([x, v / 100])} />
        </Row>
      );
    }
    case 'text':
      return (
        <Row {...common}>
          <TextInput label={def.label} value={value as string} multiline={def.multiline} maxLength={def.maxLength} onChange={(v) => set(v, undefined)} />
        </Row>
      );
    case 'points': {
      const count = (value as Vec2[]).length;
      return (
        <Row {...common} motion={undefined}>
          <span className="flex-1 text-fg-3">{count} on the canvas</span>
          <IconButton label="Scatter the points again" small onClick={() => setParam(layer.id, name, scatterPoints(createRng(randomSeed()), count))}>
            <Dices size={13} />
          </IconButton>
          <IconButton label="Reset the points" small onClick={common.onReset}>
            <RotateCcw size={12} />
          </IconButton>
        </Row>
      );
    }
  }
}

/** Text that applies when you pause typing, press Enter (single line) or leave the field. */
function TextInput({ label, value, multiline, maxLength, onChange }: { label: string; value: string; multiline?: boolean; maxLength?: number; onChange(v: string): void }) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (v: string) => {
    setDraft(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(v), 350);
  };
  const props = {
    'aria-label': label,
    value: draft,
    maxLength: maxLength ?? 200,
    spellCheck: false,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(e.currentTarget.value),
    onBlur: () => {
      clearTimeout(timer.current);
      if (draft !== value) onChange(draft);
    },
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  };
  return multiline ? <textarea {...props} rows={2} className="field !h-auto min-h-[48px] resize-y py-1 leading-snug" /> : <input {...props} className="field" />;
}

/** The shared controls every layer has, with their motion. Behaviours from the library set these. */
function LayerMotionSection({ layer }: { layer: Layer }) {
  const used = hasLayerTransform(layer);
  const [open, setOpen] = useState(used);
  useEffect(() => {
    if (used) setOpen(true);
  }, [used]);
  return (
    <section aria-label="Layer motion" className="border-b border-line px-3.5 py-3">
      <button type="button" aria-expanded={open} className="flex w-full items-center gap-1 text-left" onClick={() => setOpen(!open)}>
        <ChevronRight size={12} className={cx('flex-none text-fg-3 transition-transform', open && 'rotate-90')} />
        <span className="section-title flex-1">Layer motion</span>
        {used && <span className="badge variant">In use</span>}
      </button>
      {open && (
        <div className="flex flex-col gap-1 pt-2">
          <p className="pb-1 text-[11px] leading-snug text-fg-3">Move, turn and distort the whole layer. Behaviours from the Motion & Interaction library set these; the motion button beside each one makes it follow the pointer, scroll, sound or time.</p>
          {TRANSFORM_KEYS.map((name) => (
            <ParamControl key={name} layer={layer} name={name} def={TRANSFORM_PARAMS[name]} target="transform" />
          ))}
          {used && (
            <button type="button" className="tbtn outline-btn mt-1.5 !h-[26px] justify-center text-[11.5px]" onClick={() => clearBehaviours(layer.id)}>
              <RotateCcw size={12} /> Reset layer motion
            </button>
          )}
        </div>
      )}
    </section>
  );
}

const GROUP_ORDER: ParamGroup[] = ['color', 'shape', 'distort', 'texture', 'light', 'motion', 'render'];

/** The code the layer started with: its library entry's recipe, or the renderer's template. */
export function originalCode(layer: Layer, gen: Generator): string {
  const recipe = layer.entryId ? getEntry(layer.entryId)?.layers.find((r) => r.generator === layer.generatorId) : undefined;
  return recipe?.code ?? gen.playground?.template ?? '';
}

export function useLayerError(layerId: string): string | null {
  useSyncExternalStore(stage.subscribe, stage.getVersion);
  return stage.engine?.errors.get(layerId) ?? null;
}

/** Shader code for playground layers: compact here, or larger under the canvas. */
function CodeSection({ layer, gen }: { layer: Layer; gen: Generator }) {
  const codeOpen = useView((s) => s.codeOpen);
  const setView = useView((s) => s.set);
  const error = useLayerError(layer.id);
  const code = layer.code ?? gen.playground!.template;
  const original = originalCode(layer, gen);
  return (
    <section aria-label="Code" className="border-b border-line px-3.5 py-3">
      <div className="section-title pb-2">Code</div>
      {codeOpen ? (
        <div className="flex items-center gap-2 rounded-[7px] bg-raised px-2.5 py-2 text-[11.5px] text-fg-2">
          <span className="flex-1">Editing in the larger editor under the canvas.</span>
          <button type="button" className="tbtn !h-[24px] !px-2 text-[11.5px]" onClick={() => setView({ codeOpen: false })}>
            Edit here
          </button>
        </div>
      ) : (
        <CodeEditor
          className="h-[300px]"
          code={code}
          error={error}
          onApply={(next) => setCode(layer.id, next)}
          onReset={() => setCode(layer.id, original)}
          canReset={code !== original}
          onToggleExpand={() => setView({ codeOpen: true })}
        />
      )}
    </section>
  );
}

/** The larger editor docked under the canvas, for the selected playground layer. */
export function CodePanel() {
  const layer = useStudio((s) => s.project.layers.find((l) => l.id === s.selectedId) ?? null);
  const setView = useView((s) => s.set);
  const gen = layer ? getGenerator(layer.generatorId) : undefined;
  const error = useLayerError(layer?.id ?? '');
  if (!layer || !gen?.playground) return null;
  const code = layer.code ?? gen.playground.template;
  const original = originalCode(layer, gen);
  return (
    <div className="flex h-[44%] min-h-[220px] flex-none flex-col border-t border-line bg-panel px-3 pb-3 pt-2">
      <div className="flex items-center gap-2 pb-1">
        <span className="text-[12px] font-semibold">{layer.name}</span>
        <span className="text-fg-3">· {gen.name}</span>
      </div>
      <CodeEditor
        className="min-h-0 flex-1"
        code={code}
        error={error}
        expanded
        onApply={(next) => setCode(layer.id, next)}
        onReset={() => setCode(layer.id, original)}
        canReset={code !== original}
        onToggleExpand={() => setView({ codeOpen: false })}
      />
    </div>
  );
}

function LayerProperties({ layer }: { layer: Layer }) {
  const gen = getGenerator(layer.generatorId);
  if (!gen) return <div className="p-4 text-fg-3">This layer's renderer is not available.</div>;
  const entry = layer.entryId ? getEntry(layer.entryId) : undefined;
  const entryName = layer.entryId ? CATALOG_BY_ID.get(layer.entryId)?.name : undefined;
  const visible = Object.entries(gen.params).filter(([, def]) => !def.when || def.when(layer.params));
  const labels: Record<string, string | undefined> = gen.playground ? controlLabels(layer.code ?? gen.playground.template) : {};

  return (
    <div className="flex flex-col">
      <div className="border-b border-line px-3.5 py-3">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{entryName ?? gen.name}</span>
          {entry && <span className={cx('badge', entry.fidelity)}>{entry.fidelity === 'native' ? 'Native' : entry.fidelity === 'variant' ? 'Variant' : 'Approximation'}</span>}
        </div>
        {entry && (
          <p className="mt-1 text-[11.5px] leading-[1.45] text-fg-3">
            {entry.fidelity === 'variant' && entry.variantOf ? `A tuned variant of ${entry.variantOf}. ` : ''}
            {entry.fidelity === 'approximation' && entry.note ? `${entry.note} ` : ''}
            {entry.description}
          </p>
        )}
        <div className="mt-2.5 flex items-center gap-2">
          <span className="label w-[80px] flex-none" title="The same seed always gives the same result.">
            Seed
          </span>
          <NumberField label="Seed" className="font-mono !text-[11px]" value={layer.seed} min={0} max={0x7fffffff} step={1} digits={0} onChange={(v) => updateLayer(layer.id, { seed: Math.round(v) })} />
          <IconButton label="New seed" small disabled={!!layer.locks['@seed']} onClick={() => updateLayer(layer.id, { seed: randomSeed() })}>
            <Dices size={13} />
          </IconButton>
          <IconButton label={layer.locks['@seed'] ? 'Unlock the seed for Randomise' : 'Keep this seed when randomising'} small on={!!layer.locks['@seed']} className="-mr-1 !w-[18px]" onClick={() => toggleLock(layer.id, '@seed')}>
            {layer.locks['@seed'] ? <Lock size={11} /> : <LockOpen size={11} />}
          </IconButton>
        </div>
        {gen.caps.stateful && (
          <div className="mt-2 flex items-center gap-2 rounded-[7px] bg-raised px-2 py-1.5">
            <span className="min-w-0 flex-1 text-[11px] leading-snug text-fg-3">A simulation: it builds up over time and starts again at the loop point.</span>
            <IconButton
              label="Run the simulation again from the start"
              small
              onClick={() => {
                stage.engine?.restart(layer.id);
                stage.requestRender();
              }}
            >
              <SkipBack size={12} />
            </IconButton>
          </div>
        )}
      </div>

      {gen.playground && <CodeSection layer={layer} gen={gen} />}

      {GROUP_ORDER.map((group) => {
        const params = visible.filter(([, def]) => def.group === group);
        const showPalette = group === 'color' && gen.palette && layer.palette;
        if (params.length === 0 && !showPalette) return null;
        return (
          <section key={group} aria-label={GROUP_LABELS[group]} className="border-b border-line px-3.5 py-3">
            <div className="section-title pb-2">{GROUP_LABELS[group]}</div>
            <div className="flex flex-col gap-1">
              {showPalette && (
                <div className="pb-1.5">
                  <PaletteEditor layerId={layer.id} palette={layer.palette!} spec={gen.palette!} locked={!!layer.locks['@palette']} />
                </div>
              )}
              {params.map(([name, def]) => (
                <ParamControl key={name} layer={layer} name={name} def={def} labelOverride={labels[name]} />
              ))}
            </div>
          </section>
        );
      })}

      <LayerMotionSection layer={layer} />
    </div>
  );
}

function CanvasProperties() {
  const canvas = useStudio((s) => s.project.canvas);
  const adjust = useStudio((s) => s.project.adjust);
  const rows = [
    { key: 'temperature', label: 'Temperature', hint: 'Cooler to warmer.' },
    { key: 'saturation', label: 'Saturation' },
    { key: 'brightness', label: 'Brightness' },
    { key: 'contrast', label: 'Contrast' },
  ] as const;
  const changed = rows.some((r) => adjust[r.key] !== 0);

  return (
    <div className="flex flex-col">
      <section aria-label="Canvas" className="border-b border-line px-3.5 py-3">
        <div className="section-title pb-2">Canvas</div>
        <div className="flex flex-col gap-1">
          <Row label="Size">
            <NumberField label="Width in pixels" value={canvas.width} min={16} max={16384} step={10} digits={0} onChange={(v) => setCanvas({ width: Math.round(v) })} />
            <span className="text-fg-3">×</span>
            <NumberField label="Height in pixels" value={canvas.height} min={16} max={16384} step={10} digits={0} onChange={(v) => setCanvas({ height: Math.round(v) })} />
          </Row>
          <Row label="Transparent" hint="No background colour. The checkerboard shows what will be see-through.">
            <span className="flex-1" />
            <Toggle label="Transparent background" checked={canvas.transparent} onChange={(transparent) => setCanvas({ transparent })} />
          </Row>
          {!canvas.transparent && (
            <Row label="Background" hint="Shown where layers are see-through or hidden.">
              <ColorSwatch label="Background" value={canvas.background} onChange={(background) => setCanvas({ background }, 'canvas:bg')} onBegin={begin} onEnd={end} className="size-[22px]" />
              <span className="label flex-1 font-mono text-[11px]">{canvas.background}</span>
            </Row>
          )}
        </div>
      </section>

      <section aria-label="Adjustments" className="border-b border-line px-3.5 py-3">
        <div className="flex items-center justify-between pb-2">
          <span className="section-title">Adjustments</span>
          {changed && (
            <IconButton label="Reset adjustments" small onClick={() => setAdjust({ temperature: 0, saturation: 0, brightness: 0, contrast: 0 })}>
              <RotateCcw size={12} />
            </IconButton>
          )}
        </div>
        <div className="flex flex-col gap-1">
          {rows.map((r) => (
            <Row key={r.key} label={r.label} hint={'hint' in r ? r.hint : undefined} onReset={() => setAdjust({ [r.key]: 0 })}>
              <Slider label={r.label} value={adjust[r.key]} min={-1} max={1} step={0.01} onBegin={begin} onEnd={end} onReset={() => setAdjust({ [r.key]: 0 })} onChange={(v) => setAdjust({ [r.key]: v }, `adjust:${r.key}`)} />
              <NumberField label={r.label} className="!w-[50px]" value={adjust[r.key] * 100} min={-100} max={100} digits={0} onChange={(v) => setAdjust({ [r.key]: v / 100 })} />
            </Row>
          ))}
        </div>
        <p className="pt-2 text-[11px] leading-snug text-fg-3">Applied to the whole composition, after every layer.</p>
      </section>
    </div>
  );
}

export function Inspector() {
  const layer = useStudio((s) => s.project.layers.find((l) => l.id === s.selectedId) ?? null);
  return (
    <aside aria-label="Layers and properties" className="flex h-full w-[304px] flex-none flex-col border-l border-line bg-panel">
      <LayersPanel />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {layer ? <LayerProperties key={layer.id} layer={layer} /> : <CanvasProperties />}
        {layer && (
          <p className="px-3.5 py-3 text-[11px] leading-snug text-fg-3">Double-click a label to reset it. The lock keeps a property unchanged when you randomise.</p>
        )}
      </div>
    </aside>
  );
}
