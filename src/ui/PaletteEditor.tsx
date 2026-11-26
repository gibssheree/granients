import { useRef, useState } from 'react';
import { ArrowLeftRight, Dices, Lock, LockOpen, Minus, Palette as PaletteIcon, Plus, SwatchBook } from 'lucide-react';
import { hexToOklch, maxChroma, oklchToHex, paletteFromColors, sampleRamp, sortedStops } from '@/engine/color';
import { HARMONIES, PALETTES, harmonize, randomPalette } from '@/engine/palettes';
import { createRng, randomSeed } from '@/engine/rng';
import type { Palette, PaletteSpec } from '@/engine/types';
import { setPalette, toggleLock } from '@/state/actions';
import { useStudio } from '@/state/store';
import { ColorPicker, ColorSwatch } from './ColorPicker';
import { IconButton, MenuItem, MenuLabel, NumberField, Popover, usePopover, cx } from './controls';

const cssRamp = (p: Palette) =>
  `linear-gradient(to right in oklab, ${sortedStops(p)
    .map((s) => `${s.color} ${(s.pos * 100).toFixed(1)}%`)
    .join(', ')})`;

interface Props {
  layerId: string;
  palette: Palette;
  spec: PaletteSpec;
  locked: boolean;
}

export function PaletteEditor({ layerId, palette, spec, locked }: Props) {
  const [selected, setSelected] = useState(0);
  const sel = Math.min(selected, palette.stops.length - 1);
  const stop = palette.stops[sel];
  const canAdd = palette.stops.length < spec.max;
  const canRemove = palette.stops.length > spec.min;
  const presets = usePopover();
  const harmony = usePopover();
  const stopPicker = usePopover<HTMLDivElement>();
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<{ index: number; moved: boolean; startX: number } | null>(null);

  const begin = () => useStudio.getState().beginTx();
  const end = () => useStudio.getState().endTx();
  const apply = (next: Palette, key?: string) => setPalette(layerId, next, key);
  const setStop = (index: number, patch: Partial<Palette['stops'][number]>, key?: string) =>
    apply({ stops: palette.stops.map((s, i) => (i === index ? { ...s, ...patch } : s)) }, key);

  const removeStop = (index: number) => {
    if (!canRemove) return;
    apply({ stops: palette.stops.filter((_, i) => i !== index) });
    setSelected(Math.max(0, index - 1));
  };

  const addDiscrete = () => {
    if (!canAdd) return;
    // A neighbour of the selected colour, turned a little in hue, so the set stays related.
    const o = hexToOklch(stop.color);
    const h = (o.h + 32) % 360;
    const color = oklchToHex({ l: o.l, c: Math.min(o.c, maxChroma(o.l, h)), h });
    const stops = [...palette.stops];
    stops.splice(sel + 1, 0, { color, pos: 0 });
    apply({ stops: stops.map((s, i) => ({ ...s, pos: stops.length > 1 ? i / (stops.length - 1) : 0 })) });
    setSelected(sel + 1);
  };

  const applyColors = (colors: string[]) => {
    const fitted = colors.slice(0, spec.max);
    while (fitted.length < spec.min) fitted.push(fitted[fitted.length - 1] ?? '#888888');
    apply(paletteFromColors(fitted));
    setSelected(0);
  };

  return (
    <div className="flex flex-col gap-2">
      {spec.mode === 'ramp' ? (
        <div className="px-[7px]">
          <div
            ref={bar}
            role="presentation"
            title={canAdd ? 'Click to add a colour stop' : `At most ${spec.max} stops`}
            className={cx('h-[26px] rounded-[6px] ring-1 ring-line-2', canAdd && 'cursor-copy')}
            style={{ background: cssRamp(palette) }}
            onPointerDown={(e) => {
              if (!canAdd || e.button !== 0) return;
              const r = e.currentTarget.getBoundingClientRect();
              const pos = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
              apply({ stops: [...palette.stops, { color: sampleRamp(palette, pos), pos: Number(pos.toFixed(3)) }] });
              setSelected(palette.stops.length);
            }}
          />
          <div ref={stopPicker.anchor} className="relative h-[18px]">
            {palette.stops.map((s, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Colour stop ${i + 1} at ${Math.round(s.pos * 100)}%: ${s.color}`}
                title="Drag to move. Click to edit. Drag away to remove."
                className={cx(
                  'absolute top-[3px] size-[13px] -translate-x-1/2 touch-none rounded-full ring-1 ring-black/60',
                  i === sel ? 'z-10 shadow-[0_0_0_2px_var(--color-fg)]' : 'shadow-[0_0_0_1.5px_var(--color-fg-3)]',
                )}
                style={{ left: `${s.pos * 100}%`, background: s.color }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { index: i, moved: false, startX: e.clientX };
                  setSelected(i);
                  begin();
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || !bar.current) return;
                  if (!d.moved && Math.abs(e.clientX - d.startX) < 3) return;
                  d.moved = true;
                  const r = bar.current.getBoundingClientRect();
                  setStop(d.index, { pos: Number(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)).toFixed(3)) });
                }}
                onPointerUp={(e) => {
                  const d = drag.current;
                  drag.current = null;
                  if (!d) return;
                  const r = bar.current?.getBoundingClientRect();
                  const pulledAway = d.moved && r && Math.abs(e.clientY - (r.top + r.height / 2)) > 46;
                  if (pulledAway && canRemove) removeStop(d.index);
                  end();
                  if (!d.moved) stopPicker.show();
                }}
                onPointerCancel={() => {
                  drag.current = null;
                  end();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    e.preventDefault();
                    e.stopPropagation();
                    const step = (e.shiftKey ? 0.1 : 0.01) * (e.key === 'ArrowRight' ? 1 : -1);
                    setStop(i, { pos: Number(Math.min(1, Math.max(0, s.pos + step)).toFixed(3)) }, `stop:${layerId}:${i}`);
                  } else if (e.key === 'Delete' || e.key === 'Backspace') {
                    e.preventDefault();
                    e.stopPropagation();
                    removeStop(i);
                  }
                }}
              />
            ))}
          </div>
          <Popover open={stopPicker.open} onClose={stopPicker.close} anchor={stopPicker.anchor} placement="left-start" label="Stop colour">
            {stop && <ColorPicker value={stop.color} onChange={(color) => setStop(sel, { color }, `stopc:${layerId}:${sel}`)} onBegin={begin} onEnd={end} />}
          </Popover>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-[6px]">
          {palette.stops.map((s, i) => (
            <ColorSwatch
              key={i}
              label={`Colour ${i + 1}`}
              value={s.color}
              selected={i === sel}
              onOpen={() => setSelected(i)}
              onChange={(color) => setStop(i, { color }, `stopc:${layerId}:${i}`)}
              onBegin={begin}
              onEnd={end}
            />
          ))}
          <IconButton label={canAdd ? 'Add a colour' : `At most ${spec.max} colours`} small disabled={!canAdd} onClick={addDiscrete}>
            <Plus size={13} />
          </IconButton>
          <IconButton label={canRemove ? 'Remove the selected colour' : `At least ${spec.min} colours`} small disabled={!canRemove} onClick={() => removeStop(sel)}>
            <Minus size={13} />
          </IconButton>
        </div>
      )}

      {spec.mode === 'ramp' && stop && (
        <div className="flex items-center gap-2">
          <ColorSwatch label="Selected stop" value={stop.color} onChange={(color) => setStop(sel, { color }, `stopc:${layerId}:${sel}`)} onBegin={begin} onEnd={end} className="size-[22px]" />
          <span className="label flex-1 font-mono text-[11px]">{stop.color}</span>
          <NumberField label="Stop position" className="!w-[54px]" value={stop.pos * 100} min={0} max={100} step={1} digits={1} suffix="%" onChange={(v) => setStop(sel, { pos: v / 100 })} />
          <IconButton label={canRemove ? 'Remove this stop' : `At least ${spec.min} stops`} small disabled={!canRemove} onClick={() => removeStop(sel)}>
            <Minus size={13} />
          </IconButton>
        </div>
      )}

      <div className="flex items-center gap-0.5">
        <button ref={presets.anchor} type="button" className="tbtn !h-[24px] !px-2 text-[11.5px]" data-on={presets.open} onClick={presets.toggle}>
          <SwatchBook size={13} /> Palettes
        </button>
        <button ref={harmony.anchor} type="button" className="tbtn !h-[24px] !px-2 text-[11.5px]" data-on={harmony.open} onClick={harmony.toggle}>
          <PaletteIcon size={13} /> Harmony
        </button>
        <span className="flex-1" />
        <IconButton label="Reverse the order" small onClick={() => applyColorsReversed()}>
          <ArrowLeftRight size={13} />
        </IconButton>
        <IconButton
          label={locked ? 'Colours are locked for Randomise' : 'New colours'}
          small
          disabled={locked}
          onClick={() => {
            const keep = spec.mode === 'discrete' ? palette.stops.length : undefined;
            apply(randomPalette(createRng(randomSeed()), spec, keep));
            setSelected(0);
          }}
        >
          <Dices size={13} />
        </IconButton>
        <IconButton label={locked ? 'Unlock colours for Randomise' : 'Keep these colours when randomising'} small on={locked} onClick={() => toggleLock(layerId, '@palette')}>
          {locked ? <Lock size={12} /> : <LockOpen size={12} />}
        </IconButton>
      </div>

      <Popover open={presets.open} onClose={presets.close} anchor={presets.anchor} placement="left-start" label="Palettes" menu className="w-[232px]">
        <MenuLabel>Curated palettes</MenuLabel>
        {PALETTES.filter((p) => p.colors.length >= spec.min).map((p) => (
          <MenuItem
            key={p.id}
            onClick={() => {
              applyColors(p.colors);
              presets.close();
            }}
          >
            <span className="flex items-center gap-2">
              <span className="flex h-[14px] w-[86px] flex-none overflow-hidden rounded-[3px] ring-1 ring-line-2">
                {p.colors.map((c, i) => (
                  <span key={i} className="flex-1" style={{ background: c }} />
                ))}
              </span>
              <span className="truncate">{p.name}</span>
            </span>
          </MenuItem>
        ))}
      </Popover>

      <Popover open={harmony.open} onClose={harmony.close} anchor={harmony.anchor} placement="left-start" label="Colour harmony" menu className="w-[232px]">
        <MenuLabel>Build from the selected colour</MenuLabel>
        {HARMONIES.map((h) => {
          const colors = harmonize(stop?.color ?? '#8888ff', h.value, palette.stops.length);
          return (
            <MenuItem
              key={h.value}
              onClick={() => {
                applyColors(colors);
                harmony.close();
              }}
            >
              <span className="flex items-center gap-2">
                <span className="flex h-[14px] w-[86px] flex-none overflow-hidden rounded-[3px] ring-1 ring-line-2">
                  {colors.map((c, i) => (
                    <span key={i} className="flex-1" style={{ background: c }} />
                  ))}
                </span>
                <span className="truncate">{h.label}</span>
              </span>
            </MenuItem>
          );
        })}
      </Popover>
    </div>
  );

  function applyColorsReversed() {
    if (spec.mode === 'ramp') apply({ stops: palette.stops.map((s) => ({ ...s, pos: Number((1 - s.pos).toFixed(3)) })) });
    else {
      const colors = palette.stops.map((s) => s.color).reverse();
      apply({ stops: palette.stops.map((s, i) => ({ ...s, color: colors[i] })) });
    }
  }
}
