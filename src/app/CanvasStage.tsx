import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, CircleAlert, Grid3x3, Maximize, Mic, MousePointer2, Music, Scan, Square, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { Layer, ParamDef, Project, Vec2 } from '@/engine/types';
import { getGenerator } from '@/registry';
import { setCanvas, setParam } from '@/state/actions';
import { usePrefs } from '@/state/prefs';
import { SIZE_PRESETS } from '@/state/project';
import { useStudio } from '@/state/store';
import { useView, zoomTo, ZOOM_MAX, ZOOM_MIN } from '@/state/view';
import { IconButton, MenuItem, MenuLabel, MenuSeparator, NumberField, Popover, Segmented, Slider, usePopover, cx } from '@/ui/controls';
import { CodePanel } from './Inspector';
import { inputs, type InputMode } from './inputs';
import { setCurrentFitZoom, toggleFullscreen, zoomBy } from './shortcuts';
import { clock } from '@/state/clock';
import { stage } from './stage';
import { drawableLayers, fallbackKind, hiddenLayers, layerCss, layerSvg } from './vectorFallback';
import { CSS_BLEND } from '@/export/svg';

const PAD = 28;

/** Without WebGL2: the drawable layers stacked where the canvas would be (vectors as live SVG, gradients as CSS). */
function VectorFallback({ width, height }: { width: number; height: number }) {
  const project = useStudio((s) => s.project);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 isolate overflow-hidden" style={{ background: project.canvas.transparent ? undefined : project.canvas.background }}>
      {project.layers.map((layer) => {
        const kind = layer.visible && layer.opacity > 0 ? fallbackKind(layer) : null;
        if (!kind) return null;
        const style = { opacity: layer.opacity, mixBlendMode: CSS_BLEND[layer.blend] as React.CSSProperties['mixBlendMode'] };
        return kind === 'svg' ? <SvgLayer key={layer.id} project={project} layer={layer} width={width} height={height} style={style} /> : <CssLayer key={layer.id} project={project} layer={layer} style={style} />;
      })}
    </div>
  );
}

function SvgLayer({ project, layer, width, height, style }: { project: Project; layer: Layer; width: number; height: number; style: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let last = 0;
    const draw = () => {
      if (ref.current) ref.current.innerHTML = layerSvg(project, layer, clock.time, width, height);
    };
    draw();
    // About 20 frames a second is plenty for a fallback and keeps the page responsive.
    return clock.onTime(() => {
      const now = performance.now();
      if (now - last < 50) return;
      last = now;
      draw();
    });
  }, [project, layer, width, height]);
  return <div ref={ref} className="absolute inset-0 [&>svg]:block [&>svg]:size-full" style={style} />;
}

function CssLayer({ project, layer, style }: { project: Project; layer: Layer; style: React.CSSProperties }) {
  const className = `fb-${layer.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <>
      <style>{layerCss(project, layer, className)}</style>
      <div className={`absolute inset-0 ${className}`} style={style} />
    </>
  );
}

/** A failed save is shown where it will be noticed, not only on the save button. */
function SaveErrorNotice() {
  const status = useStudio((s) => s.saveStatus);
  const message = useStudio((s) => s.saveError);
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (status !== 'error' || !message || dismissed === message) return null;
  return (
    <div role="alert" className="surface absolute bottom-3 left-3 right-3 z-10 mx-auto flex max-w-[560px] items-start gap-2 px-3 py-2 text-[11.5px] leading-snug text-fg-2">
      <CircleAlert size={14} className="mt-px flex-none text-danger" />
      <span className="min-w-0 flex-1">
        <span className="font-medium text-fg">Your latest changes are not saved.</span> {message}
      </span>
      <IconButton label="Dismiss" small onClick={() => setDismissed(message)}>
        <X size={12} />
      </IconButton>
    </div>
  );
}

/** Shown when playback paused itself after a long time without input. */
function IdleNotice() {
  const idle = useView((s) => s.idlePaused);
  if (!idle) return null;
  return (
    <div role="status" className="surface absolute left-3 right-3 top-3 z-10 mx-auto flex max-w-[460px] items-center gap-2 px-3 py-2 text-[11.5px] leading-snug text-fg-2">
      <span className="min-w-0 flex-1">Paused to save power after 5 minutes without input.</span>
      <button
        type="button"
        className="tbtn primary !h-[24px] !px-2.5 text-[11.5px]"
        onClick={() => {
          useView.getState().set({ idlePaused: false });
          clock.play();
        }}
      >
        Play
      </button>
    </div>
  );
}

function FallbackNotice() {
  const layers = useStudio((s) => s.project.layers);
  const drawn = drawableLayers(layers).length;
  const hidden = hiddenLayers(layers);
  if (drawn === 0) {
    return (
      <div className="absolute inset-0 flex items-center justify-center p-6">
        <div className="surface max-w-[400px] p-4 text-center">
          <CircleAlert size={18} className="mx-auto mb-2 text-danger" />
          <div className="font-medium">The preview cannot start</div>
          <div className="mt-1 text-fg-2">
            {stage.unavailable} Vector styles and the linear, radial and conic gradients still work without it; other styles need WebGL2. Try a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is turned on.
          </div>
        </div>
      </div>
    );
  }
  return (
    <div role="status" className="surface absolute left-3 right-3 top-3 mx-auto max-w-[560px] px-3 py-2 text-[11.5px] leading-snug text-fg-2">
      <CircleAlert size={13} className="mr-1.5 inline align-[-2px] text-danger" />
      WebGL2 is not available, so only vector styles and the linear, radial and conic gradients are drawn. They can still be exported, vector styles as SVG and gradients as CSS.
      {hidden.length > 0 && ` Not shown: ${hidden.map((l) => l.name).join(', ')}.`}
    </div>
  );
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ------------------------------------------------------------ point handles */

interface HandleSpec {
  key: string;
  param: string;
  /** Index within a `points` parameter, or -1 for a single point. */
  index: number;
  pos: Vec2;
  color: string | null;
  label: string;
}

function useHandles(): { layerId: string | null; handles: HandleSpec[] } {
  const layer = useStudio((s) => s.project.layers.find((l) => l.id === s.selectedId) ?? null);
  if (!layer || layer.locked || !layer.visible) return { layerId: null, handles: [] };
  const gen = getGenerator(layer.generatorId);
  if (!gen) return { layerId: null, handles: [] };
  const handles: HandleSpec[] = [];
  for (const [name, def] of Object.entries(gen.params) as [string, ParamDef][]) {
    if (def.when && !def.when(layer.params)) continue;
    if (def.type === 'point') {
      handles.push({ key: name, param: name, index: -1, pos: (layer.params[name] as Vec2) ?? def.default, color: null, label: def.label });
    } else if (def.type === 'points') {
      const pts = (layer.params[name] as Vec2[]) ?? def.default;
      pts.forEach((pos, i) =>
        handles.push({
          key: `${name}:${i}`,
          param: name,
          index: i,
          pos,
          color: def.linkPalette ? (layer.palette?.stops[i]?.color ?? null) : null,
          label: `${def.label} ${i + 1}`,
        }),
      );
    }
  }
  return { layerId: layer.id, handles };
}

function Handles({ width, height }: { width: number; height: number }) {
  const { layerId, handles } = useHandles();
  const drag = useRef<string | null>(null);
  if (!layerId) return null;

  const move = (h: HandleSpec, clientX: number, clientY: number, box: DOMRect, key?: string) => {
    const next: Vec2 = [Number(clamp((clientX - box.left) / box.width, 0, 1).toFixed(4)), Number(clamp((clientY - box.top) / box.height, 0, 1).toFixed(4))];
    update(h, next, key);
  };
  const update = (h: HandleSpec, next: Vec2, key?: string) => {
    if (h.index < 0) return setParam(layerId, h.param, next, key);
    const layer = useStudio.getState().project.layers.find((l) => l.id === layerId);
    const pts = [...((layer?.params[h.param] as Vec2[]) ?? [])];
    pts[h.index] = next;
    setParam(layerId, h.param, pts, key);
  };

  return (
    <div className="pointer-events-none absolute inset-0">
      {handles.map((h) => (
        <button
          key={h.key}
          type="button"
          aria-label={`${h.label}: drag, or use the arrow keys, to move`}
          title={`${h.label} · drag to move (arrow keys nudge it)`}
          className="touch-hit pointer-events-auto absolute size-[18px] -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.55),0_2px_6px_rgb(0_0_0/0.5)] transition-transform hover:scale-110 active:scale-95 active:cursor-grabbing"
          style={{ left: h.pos[0] * width, top: h.pos[1] * height, background: h.color ?? 'rgb(255 255 255 / 0.18)' }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = h.key;
            useStudio.getState().beginTx();
          }}
          onPointerMove={(e) => {
            if (drag.current !== h.key) return;
            const box = e.currentTarget.parentElement!.getBoundingClientRect();
            move(h, e.clientX, e.clientY, box);
          }}
          onPointerUp={() => {
            if (drag.current !== h.key) return;
            drag.current = null;
            useStudio.getState().endTx();
          }}
          onPointerCancel={() => {
            drag.current = null;
            useStudio.getState().endTx();
          }}
          onKeyDown={(e) => {
            const d = e.shiftKey ? 0.05 : 0.01;
            const delta: Vec2 | null =
              e.key === 'ArrowLeft' ? [-d, 0] : e.key === 'ArrowRight' ? [d, 0] : e.key === 'ArrowUp' ? [0, -d] : e.key === 'ArrowDown' ? [0, d] : null;
            if (!delta) return;
            e.preventDefault();
            e.stopPropagation();
            update(h, [Number(clamp(h.pos[0] + delta[0], 0, 1).toFixed(4)), Number(clamp(h.pos[1] + delta[1], 0, 1).toFixed(4))], `handle:${layerId}:${h.key}`);
          }}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- guides */

function Guides({ grid, safe }: { grid: boolean; safe: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {grid && (
        <>
          {[1 / 3, 2 / 3].map((t) => (
            <div key={`v${t}`} className="absolute inset-y-0 w-px bg-white/25 mix-blend-difference" style={{ left: `${t * 100}%` }} />
          ))}
          {[1 / 3, 2 / 3].map((t) => (
            <div key={`h${t}`} className="absolute inset-x-0 h-px bg-white/25 mix-blend-difference" style={{ top: `${t * 100}%` }} />
          ))}
          <div className="absolute left-1/2 top-1/2 h-3 w-px -translate-x-1/2 -translate-y-1/2 bg-white/60 mix-blend-difference" />
          <div className="absolute left-1/2 top-1/2 h-px w-3 -translate-x-1/2 -translate-y-1/2 bg-white/60 mix-blend-difference" />
        </>
      )}
      {safe && (
        <>
          <div className="absolute inset-[5%] border border-dashed border-white/45 mix-blend-difference" title="Action safe (5%)" />
          <div className="absolute inset-[10%] border border-dashed border-white/30 mix-blend-difference" title="Title safe (10%)" />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- stage toolbar */

function SizeMenu() {
  const { width, height } = useStudio((s) => s.project.canvas);
  const pop = usePopover();
  const groups = ['Ratio', 'Screen', 'Social', 'Other'] as const;
  return (
    <>
      <button ref={pop.anchor} type="button" className="tbtn !h-[26px] !px-2 tabular-nums" data-on={pop.open} title="Canvas size" onClick={pop.toggle}>
        {width} × {height}
        <ChevronDown size={12} className="text-fg-3" />
      </button>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} label="Canvas size" menu className="w-[250px]">
        <div className="flex items-center gap-1.5 px-1.5 pb-1 pt-1">
          <NumberField label="Width in pixels" value={width} min={16} max={16384} step={10} digits={0} onChange={(v) => setCanvas({ width: Math.round(v) })} />
          <span className="text-fg-3">×</span>
          <NumberField label="Height in pixels" value={height} min={16} max={16384} step={10} digits={0} onChange={(v) => setCanvas({ height: Math.round(v) })} />
          <IconButton label="Swap width and height" small onClick={() => setCanvas({ width: height, height: width })}>
            <Scan size={13} className="rotate-90" />
          </IconButton>
        </div>
        {groups.map((group) => (
          <div key={group}>
            <MenuSeparator />
            <MenuLabel>{group === 'Ratio' ? 'Aspect ratios' : group === 'Screen' ? 'Screens' : group === 'Social' ? 'Social media' : 'More'}</MenuLabel>
            {SIZE_PRESETS.filter((p) => p.group === group).map((p) => (
              <MenuItem
                key={p.label}
                hint={`${p.width} × ${p.height}`}
                onClick={() => {
                  setCanvas({ width: p.width, height: p.height });
                  pop.close();
                }}
              >
                {p.label}
              </MenuItem>
            ))}
          </div>
        ))}
      </Popover>
    </>
  );
}

function ZoomMenu({ zoom }: { zoom: number }) {
  const mode = useView((s) => s.zoom);
  const pop = usePopover();
  return (
    <div className="flex items-center">
      <IconButton label="Zoom out (−)" small onClick={() => zoomBy(0.8)}>
        <ZoomOut size={14} />
      </IconButton>
      <button ref={pop.anchor} type="button" className="tbtn !h-[26px] !w-[58px] justify-center !px-1 tabular-nums" data-on={pop.open} title="Zoom" onClick={pop.toggle}>
        {mode === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`}
      </button>
      <IconButton label="Zoom in (+)" small onClick={() => zoomBy(1.25)}>
        <ZoomIn size={14} />
      </IconButton>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} label="Zoom" menu className="w-[170px]">
        <MenuItem
          hint={<span className="kbd">0</span>}
          onClick={() => {
            zoomTo({ zoom: 'fit', panX: 0, panY: 0 });
            pop.close();
          }}
        >
          Fit to screen
        </MenuItem>
        {[0.25, 0.5, 1, 2, 4].map((z) => (
          <MenuItem
            key={z}
            hint={z === 1 ? <span className="kbd">1</span> : undefined}
            onClick={() => {
              zoomTo({ zoom: z, panX: 0, panY: 0 });
              pop.close();
            }}
          >
            {z * 100}%
          </MenuItem>
        ))}
      </Popover>
    </div>
  );
}

/* ------------------------------------------------------------------- inputs */

/** Where pointer, scroll, sound, clicks and drags come from, for styles and behaviours that react to them. */
function InputsMenu() {
  const pop = usePopover();
  useSyncExternalStore(inputs.subscribe, inputs.getVersion);
  const meter = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pop.open) return;
    let raf = 0;
    const tick = () => {
      const level = inputs.at(clock.time).audio.level;
      if (meter.current) meter.current.style.width = `${Math.round(level * 100)}%`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [pop.open]);

  const run = (task: Promise<void>) => {
    setError(null);
    task.catch((e) => setError(e instanceof Error ? e.message : String(e)));
  };

  return (
    <>
      <IconButton ref={pop.anchor} label="Inputs: pointer, scroll, sound, clicks" small on={pop.open || !!inputs.audioLabel} onClick={pop.toggle}>
        <MousePointer2 size={14} />
      </IconButton>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} placement="bottom-end" label="Inputs" className="w-[300px] !p-3">
        <div className="section-title pb-2">Inputs</div>
        <Segmented<InputMode>
          label="Input source"
          value={inputs.mode}
          onChange={(m) => inputs.setMode(m)}
          options={[
            { value: 'auto', label: 'Auto', title: 'Simulated until you use the pointer, wheel, clicks or sound' },
            { value: 'live', label: 'Live', title: 'Only your own pointer, scrolling, clicks and sound' },
            { value: 'simulated', label: 'Simulated', title: 'A repeatable performance: the same as exports use' },
          ]}
        />
        <p className="pt-1.5 text-[11px] leading-snug text-fg-3">
          {inputs.mode === 'auto'
            ? 'Interactive styles play a simulated performance until you move the pointer over the canvas, scroll the mouse wheel, click or drag on it, or turn on sound.'
            : inputs.mode === 'live'
              ? 'Only your own input moves interactive styles.'
              : 'A repeatable performance of pointer, scrolling, clicks, drags and a beat. Exports always use this.'}
        </p>

        <div className="section-title pb-1.5 pt-3.5">Scroll</div>
        <div className="flex items-center gap-2">
          <Slider label="Scroll position" value={inputs.scroll} min={0} max={1} step={0.005} onChange={(v) => inputs.setScroll(v)} />
          <span className="w-[34px] text-right tabular-nums text-fg-2">{Math.round(inputs.scroll * 100)}%</span>
        </div>
        <p className="pt-1 text-[11px] text-fg-3">The mouse wheel over the canvas scrolls too.</p>

        <div className="section-title pb-1.5 pt-3.5">Sound</div>
        <div className="flex items-center gap-1">
          <button type="button" className="tbtn outline-btn !h-[26px] flex-1 justify-center text-[11.5px]" onClick={() => run(inputs.useMicrophone())}>
            <Mic size={12} /> Microphone
          </button>
          <button type="button" className="tbtn outline-btn !h-[26px] flex-1 justify-center text-[11.5px]" onClick={() => file.current?.click()}>
            <Music size={12} /> Music file
          </button>
          {inputs.audioLabel && (
            <IconButton label="Stop sound" small onClick={() => inputs.stopAudio()}>
              <Square size={11} />
            </IconButton>
          )}
        </div>
        <input
          ref={file}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) run(inputs.useFile(f));
            e.currentTarget.value = '';
          }}
        />
        <div className="mt-2 flex items-center gap-2">
          <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-active">
            <div ref={meter} className="h-full rounded-full bg-accent transition-[width] duration-75" style={{ width: '0%' }} />
          </div>
          <span className="max-w-[120px] truncate text-[11px] text-fg-3">{inputs.audioLabel ?? (inputs.mode === 'live' ? 'No sound' : 'Simulated beat')}</span>
        </div>
        {error && <p className="pt-1.5 text-[11px] text-danger">{error}</p>}

        <p className="pt-3 text-[11px] leading-snug text-fg-3">Click or drag on the picture (at fit size) for click and drag motion.</p>
      </Popover>
    </>
  );
}

/* -------------------------------------------------------------------- stage */

export function CanvasStage() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const canvas = useStudio((s) => s.project.canvas);
  const view = useView();
  const showGrid = usePrefs((s) => s.showGrid);
  const showSafeArea = usePrefs((s) => s.showSafeArea);
  const setPrefs = usePrefs((s) => s.set);
  useSyncExternalStore(stage.subscribe, stage.getVersion);

  useEffect(() => {
    stage.fadeCanvas = fadeRef.current;
    stage.attach(canvasRef.current!);
    return () => {
      stage.detach();
      stage.fadeCanvas = null;
    };
  }, []);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const pad = view.preview ? 0 : PAD;
  const fit = box.w > 0 && box.h > 0 ? Math.max(ZOOM_MIN, Math.min((box.w - pad * 2) / canvas.width, (box.h - pad * 2) / canvas.height)) : 0.5;
  const zoom = view.zoom === 'fit' ? fit : view.zoom;
  const cssW = canvas.width * zoom;
  const cssH = canvas.height * zoom;
  const left = (box.w - cssW) / 2 + (view.zoom === 'fit' ? 0 : view.panX);
  const top = (box.h - cssH) / 2 + (view.zoom === 'fit' ? 0 : view.panY);

  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    setCurrentFitZoom(fit);
  }, [fit]);

  // Pinch / ctrl-wheel zooms about the cursor; plain wheel pans once zoomed.
  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = useView.getState();
      const current = v.zoom === 'fit' ? fitRef.current : v.zoom;
      const panX = v.zoom === 'fit' ? 0 : v.panX;
      const panY = v.zoom === 'fit' ? 0 : v.panY;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        const cx = e.clientX - r.left - r.width / 2;
        const cy = e.clientY - r.top - r.height / 2;
        const next = clamp(current * Math.exp(-e.deltaY * 0.01), ZOOM_MIN, ZOOM_MAX);
        const k = next / current;
        v.set({ zoom: next, panX: cx - (cx - panX) * k, panY: cy - (cy - panY) * k });
      } else if (v.zoom !== 'fit') {
        v.set({ panX: panX - e.deltaX, panY: panY - e.deltaY });
      } else {
        // At fit size the wheel scrolls, for scroll-driven motion.
        inputs.scrollBy(e.deltaY * 0.0012);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const pan = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  // Two-finger pinch on touch screens: zoom about the fingers and pan with them.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null);
  const measurePinch = () => {
    const [a, b] = [...touches.current.values()];
    const r = wrap.current!.getBoundingClientRect();
    return { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2 - r.left - r.width / 2, my: (a.y + b.y) / 2 - r.top - r.height / 2 };
  };
  const endTouch = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
  };
  const layerNames = useStudio((s) => s.project.layers);
  // Shader-playground layers keep drawing their last working code and show errors in their editor.
  const errors = stage.engine
    ? [...stage.engine.errors.entries()].filter(([id]) => !id.startsWith('tmp:') && !getGenerator(layerNames.find((l) => l.id === id)?.generatorId ?? '')?.playground)
    : [];
  const codeOpen = useView((s) => s.codeOpen);

  return (
    <div id="stage" className="relative flex min-h-0 flex-1 flex-col bg-bg">
      {!view.preview && (
        <div className="flex h-[38px] flex-none items-center gap-1 border-b border-line px-2">
          <SizeMenu />
          <span className="flex-1" />
          <ZoomMenu zoom={zoom} />
          <div className="mx-1 h-4 w-px bg-line-2" />
          <InputsMenu />
          <IconButton label="Composition grid" small on={showGrid} onClick={() => setPrefs({ showGrid: !showGrid })}>
            <Grid3x3 size={14} />
          </IconButton>
          <IconButton label="Safe areas" small on={showSafeArea} onClick={() => setPrefs({ showSafeArea: !showSafeArea })}>
            <Scan size={14} />
          </IconButton>
          <IconButton label="Full screen (F)" small onClick={toggleFullscreen}>
            <Maximize size={14} />
          </IconButton>
        </div>
      )}

      <div
        ref={wrap}
        className={cx('relative min-h-0 flex-1 touch-none overflow-hidden', view.zoom !== 'fit' && 'cursor-grab active:cursor-grabbing')}
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) zoomTo({ zoom: 'fit', panX: 0, panY: 0 });
        }}
        onPointerDownCapture={(e) => {
          if (e.pointerType !== 'touch') return;
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (touches.current.size === 2) {
            // A second finger turns a drag into a pinch.
            pan.current = null;
            gesture.current = null;
            pinch.current = measurePinch();
          }
        }}
        onPointerMoveCapture={(e) => {
          if (e.pointerType !== 'touch' || !touches.current.has(e.pointerId)) return;
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const before = pinch.current;
          if (touches.current.size !== 2 || !before) return;
          e.stopPropagation();
          const now = measurePinch();
          const v = useView.getState();
          const current = v.zoom === 'fit' ? fitRef.current : v.zoom;
          const panX = v.zoom === 'fit' ? 0 : v.panX;
          const panY = v.zoom === 'fit' ? 0 : v.panY;
          const next = clamp(current * (now.dist / before.dist), ZOOM_MIN, ZOOM_MAX);
          const k = next / current;
          v.set({ zoom: next, panX: before.mx - (before.mx - panX) * k + now.mx - before.mx, panY: before.my - (before.my - panY) * k + now.my - before.my });
          pinch.current = now;
        }}
        onPointerUpCapture={endTouch}
        onPointerCancelCapture={endTouch}
        onPointerDown={(e) => {
          const v = useView.getState();
          if (v.zoom === 'fit' || (e.button !== 0 && e.button !== 1)) return;
          if (e.button === 0 && e.target !== e.currentTarget) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pan.current = { x: e.clientX, y: e.clientY, panX: v.panX, panY: v.panY };
        }}
        onPointerMove={(e) => {
          if (!pan.current) return;
          view.set({ panX: pan.current.panX + e.clientX - pan.current.x, panY: pan.current.panY + e.clientY - pan.current.y });
        }}
        onPointerUp={() => (pan.current = null)}
        onPointerCancel={() => (pan.current = null)}
      >
        <div
          className={cx('absolute', view.easeZoom && 'ease-zoom', canvas.transparent && 'checker', !view.preview && 'shadow-[0_0_0_1px_var(--color-line-2),0_18px_60px_rgb(0_0_0/0.55)]')}
          style={{ left, top, width: cssW, height: cssH }}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            stage.pointer = [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
            const g = gesture.current;
            if (g && e.pointerId === g.id) {
              const dx = (e.clientX - g.x) / r.width;
              const dy = (e.clientY - g.y) / r.height;
              if (Math.abs(e.clientX - g.startX) + Math.abs(e.clientY - g.startY) > 4) g.moved = true;
              if (g.moved) inputs.dragBy(dx * 2, dy * 2);
              g.x = e.clientX;
              g.y = e.clientY;
            }
          }}
          onPointerDown={(e) => {
            // Clicks and drags on the picture itself (not on handles) feed click and drag motion.
            if (e.button !== 0 || e.target !== canvasRef.current || useView.getState().zoom !== 'fit') return;
            e.currentTarget.setPointerCapture(e.pointerId);
            gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false };
          }}
          onPointerUp={(e) => {
            const g = gesture.current;
            gesture.current = null;
            if (!g || g.moved) return;
            const r = e.currentTarget.getBoundingClientRect();
            inputs.clickAtTime(clock.time, [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]);
          }}
          onPointerCancel={() => (gesture.current = null)}
        >
          <canvas ref={canvasRef} className="block size-full" aria-label="Artwork preview" />
          <canvas ref={fadeRef} aria-hidden className="pointer-events-none absolute inset-0 size-full opacity-0" />
          {stage.unavailable && <VectorFallback width={cssW} height={cssH} />}
          {!view.preview && <Guides grid={showGrid} safe={showSafeArea} />}
          {!view.preview && <Handles width={cssW} height={cssH} />}
        </div>

        {stage.unavailable && <FallbackNotice />}
        <SaveErrorNotice />
        <IdleNotice />

        {errors.length > 0 && !view.preview && (
          <div className="surface absolute bottom-3 left-3 max-h-[40%] max-w-[min(520px,calc(100%-24px))] overflow-auto p-2.5">
            {errors.map(([id, message]) => (
              <div key={id} className="flex gap-2">
                <CircleAlert size={14} className="mt-px flex-none text-danger" />
                <div className="min-w-0">
                  <div className="font-medium">{layerNames.find((l) => l.id === id)?.name ?? 'Layer'} could not render</div>
                  <pre className="mt-1 whitespace-pre-wrap font-mono text-[10.5px] text-fg-2">{message}</pre>
                </div>
              </div>
            ))}
          </div>
        )}

        {view.preview && (
          <button
            type="button"
            className="tbtn surface absolute right-3 top-3 !rounded-full opacity-40 transition-opacity hover:opacity-100 focus-visible:opacity-100"
            onClick={() => view.set({ preview: false })}
          >
            <X size={14} /> Exit preview <span className="kbd">Esc</span>
          </button>
        )}
      </div>
      {codeOpen && !view.preview && <CodePanel />}
    </div>
  );
}
