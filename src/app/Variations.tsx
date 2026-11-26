import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Dices, X } from 'lucide-react';
import type { Scene } from '@/engine/engine';
import { RANDOM_SCOPES, randomizeLayer, type RandomScope } from '@/engine/randomize';
import { randomSeed } from '@/engine/rng';
import type { Layer, Project } from '@/engine/types';
import { getGenerator } from '@/registry';
import { clock } from '@/state/clock';
import { useStudio } from '@/state/store';
import { useView } from '@/state/view';
import { Dialog, IconButton, Segmented, Toggle, cx } from '@/ui/controls';
import { stage } from './stage';

const COUNT = 8;
const THUMB_W = 264;

interface Variant {
  key: string;
  /** The project's layers with this variant's changes applied. */
  layers: Layer[];
  url: string | null;
}

/** New versions of the selected layer (or of every unlocked layer) from `count` seeds. */
function buildVariants(project: Project, selectedId: string | null, scope: RandomScope, everyLayer: boolean, base: number): Variant[] {
  return Array.from({ length: COUNT }, (_, k) => {
    let n = 0;
    const layers = project.layers.map((l) => {
      const target = everyLayer || !selectedId ? !l.locked : l.id === selectedId && !l.locked;
      const gen = getGenerator(l.generatorId);
      return target && gen ? randomizeLayer(l, gen, scope, base + k * 104729 + 7919 * n++) : l;
    });
    return { key: `${base}:${k}:${scope}:${everyLayer}`, layers, url: null };
  });
}

function toUrl(pixels: Uint8Array, w: number, h: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  return canvas.toDataURL('image/jpeg', 0.88);
}

/**
 * A grid of alternatives to pick from. Each tile is a real render of the composition with the
 * target layer re-rolled from its own seed; choosing one replaces the layers in a single undo step.
 */
export function VariationsDialog() {
  const open = useView((s) => s.variationsOpen);
  const setView = useView((s) => s.set);
  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedId);
  const [scope, setScope] = useState<RandomScope>('all');
  const [everyLayer, setEveryLayer] = useState(false);
  const [base, setBase] = useState(() => randomSeed());
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<string | null>(null);
  // Variants are built from the project as it was when the dialog opened or was re-rolled,
  // so choosing one does not reshuffle the grid.
  const source = useRef(project);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) source.current = project;
  wasOpen.current = open;

  const selected = project.layers.find((l) => l.id === selectedId);
  const forAll = everyLayer || !selected;
  const variants = useMemo(
    () => (open ? buildVariants(source.current, selectedId, scope, forAll, base) : []),
    [open, selectedId, scope, forAll, base],
  );

  useEffect(() => {
    if (!open || !stage.engine) return;
    const engine = stage.engine;
    let cancelled = false;
    const { width, height } = source.current.canvas;
    const w = THUMB_W;
    const h = Math.max(2, Math.round((THUMB_W * height) / width));
    const temp: string[] = [];

    (async () => {
      for (const variant of variants) {
        if (cancelled) break;
        await new Promise((r) => setTimeout(r, 0));
        if (cancelled) break;
        // Temporary ids, so previews never disturb the live layers' simulations.
        const layers = variant.layers.map((l, i) => ({ ...l, id: `tmp:var:${variant.key}:${i}` }));
        temp.push(...layers.map((l) => l.id));
        const stateful = layers.some((l) => getGenerator(l.generatorId)?.caps.stateful);
        const scene: Scene = { ...source.current, layers };
        try {
          const pixels = engine.readPixels(scene, { width: w, height: h, time: stateful ? Math.min(clock.time, 1.5) : clock.time });
          const url = toUrl(pixels, w, h);
          if (!cancelled) setUrls((u) => ({ ...u, [variant.key]: url }));
        } catch {
          /* A failed preview simply stays empty. */
        }
        engine.release(layers.map((l) => l.id));
      }
      stage.requestRender();
    })();

    return () => {
      cancelled = true;
      engine.release(temp);
    };
  }, [open, variants]);

  const close = () => {
    setView({ variationsOpen: false });
    setUrls({});
    setApplied(null);
  };

  const apply = (variant: Variant) => {
    useStudio.getState().edit((p) => ({ ...p, layers: variant.layers.filter((l) => p.layers.some((x) => x.id === l.id)) }));
    setApplied(variant.key);
  };

  const aspect = `${project.canvas.width} / ${project.canvas.height}`;

  return (
    <Dialog open={open} onClose={close} label="Variations" className="w-[720px]">
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="text-[13px] font-semibold">Variations</span>
          <span className="min-w-0 flex-1 truncate text-fg-3">{forAll ? 'of every unlocked layer' : `of “${selected?.name}”`}</span>
          <IconButton label="Close" small onClick={close}>
            <X size={14} />
          </IconButton>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3">
          <div className="w-[380px] max-w-full">
            <Segmented<RandomScope> label="What to vary" value={scope} onChange={setScope} options={RANDOM_SCOPES.map((s) => ({ value: s.value, label: s.label.replace(' only', ''), title: s.hint }))} />
          </div>
          <label className="flex items-center gap-2 text-fg-2">
            Every layer
            <Toggle label="Vary every layer" checked={forAll} disabled={!selected} onChange={setEveryLayer} />
          </label>
          <span className="flex-1" />
          <button
            type="button"
            className="tbtn outline-btn"
            title="A fresh set, starting from what is on the canvas now"
            onClick={() => {
              source.current = project;
              setApplied(null);
              setBase(randomSeed());
            }}
          >
            <Dices size={14} /> More
          </button>
        </div>

        <div className="grid min-h-0 grid-cols-4 gap-2.5 overflow-y-auto p-4 max-[640px]:grid-cols-2">
          {variants.map((v) => (
            <button
              key={v.key}
              type="button"
              title="Use this version"
              onClick={() => apply(v)}
              className={cx(
                'group relative overflow-hidden rounded-[9px] bg-raised ring-1 ring-line transition-shadow hover:ring-fg-3',
                applied === v.key && '!ring-2 !ring-accent',
              )}
              style={{ aspectRatio: aspect }}
            >
              {urls[v.key] && <img src={urls[v.key]} alt="" draggable={false} className="size-full object-cover" />}
              {applied === v.key && (
                <span className="absolute right-1.5 top-1.5 flex size-[18px] items-center justify-center rounded-full bg-accent text-bg">
                  <Check size={12} />
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 border-t border-line px-4 py-3">
          <span className="min-w-0 flex-1 text-[11.5px] leading-snug text-fg-3">
            Click a version to use it; undo brings the old one back. Locked properties and locked layers stay as they are.
          </span>
          <button type="button" className="tbtn primary" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </Dialog>
  );
}
