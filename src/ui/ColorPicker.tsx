import { useEffect, useMemo, useRef, useState } from 'react';
import { Pipette } from 'lucide-react';
import { formatColor, hexToOklch, maxChroma, oklchToHex, parseColor, type ColorFormat, type Oklch } from '@/engine/color';
import { usePrefs } from '@/state/prefs';
import { IconButton, NumberField, Popover, Segmented, Slider, usePopover, cx } from './controls';

const FORMATS: { value: ColorFormat; label: string }[] = [
  { value: 'hex', label: 'HEX' },
  { value: 'rgb', label: 'RGB' },
  { value: 'hsl', label: 'HSL' },
  { value: 'oklch', label: 'OKLCH' },
];

const MAX_C = 0.37;

interface EyeDropperCtor {
  new (): { open(): Promise<{ sRGBHex: string }> };
}

interface ColorPickerProps {
  value: string;
  onChange(hex: string): void;
  /** A slider drag started / ended, so the host can group it into one undo step. */
  onBegin?(): void;
  onEnd?(): void;
}

/** OKLCH sliders (lightness, chroma, hue) plus a text field that reads HEX, RGB, HSL or OKLCH. */
export function ColorPicker({ value, onChange, onBegin, onEnd }: ColorPickerProps) {
  const format = usePrefs((s) => s.colorFormat);
  const setPrefs = usePrefs((s) => s.set);
  // Kept in OKLCH locally so hue survives while chroma or lightness passes through grey.
  const [lch, setLch] = useState<Oklch>(() => hexToOklch(value));
  const emitted = useRef(value);
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value;
      setLch(hexToOklch(value));
    }
  }, [value]);

  const update = (patch: Partial<Oklch>) => {
    const next = { ...lch, ...patch };
    setLch(next);
    const hex = oklchToHex(next);
    emitted.current = hex;
    onChange(hex);
  };

  const tracks = useMemo(() => {
    const stops = (fn: (t: number) => Oklch, n: number) =>
      `linear-gradient(to right, ${Array.from({ length: n }, (_, i) => oklchToHex(fn(i / (n - 1)))).join(', ')})`;
    return {
      l: stops((t) => ({ l: t, c: Math.min(lch.c, maxChroma(t, lch.h)), h: lch.h }), 9),
      c: stops((t) => ({ l: lch.l, c: t * MAX_C, h: lch.h }), 7),
      h: stops((t) => ({ l: lch.l, c: Math.max(lch.c, 0.08), h: t * 360 }), 13),
    };
  }, [lch.l, lch.c, lch.h]);

  const commitText = (raw: string) => {
    const hex = parseColor(raw);
    if (hex) {
      emitted.current = hex;
      setLch(hexToOklch(hex));
      onChange(hex);
    }
    setDraft(null);
  };

  const EyeDropper = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;

  return (
    <div className="flex w-[232px] flex-col gap-2 p-1.5">
      <div className="flex items-center gap-2">
        <div className="size-[26px] flex-none rounded-[6px] ring-1 ring-line-2" style={{ background: value }} />
        <input
          aria-label="Colour value"
          className="field font-mono text-[11px]"
          spellCheck={false}
          value={draft ?? formatColor(value, format)}
          onFocus={() => setDraft(formatColor(value, format))}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onBlur={(e) => commitText(e.currentTarget.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        {EyeDropper && (
          <IconButton
            label="Pick a colour from the screen"
            small
            onClick={() =>
              new EyeDropper()
                .open()
                .then((r) => commitText(r.sRGBHex))
                .catch(() => undefined)
            }
          >
            <Pipette size={13} />
          </IconButton>
        )}
      </div>
      <Segmented label="Colour format" value={format} options={FORMATS} onChange={(colorFormat) => setPrefs({ colorFormat })} />

      {(
        [
          { key: 'l', name: 'Lightness', short: 'L', min: 0, max: 1, step: 0.005, digits: 0, scale: 100 },
          { key: 'c', name: 'Chroma', short: 'C', min: 0, max: MAX_C, step: 0.002, digits: 3, scale: 1 },
          { key: 'h', name: 'Hue', short: 'H', min: 0, max: 360, step: 1, digits: 0, scale: 1 },
        ] as const
      ).map((row) => (
        <div key={row.key} className="flex items-center gap-2">
          <span className="w-2.5 text-[11px] font-semibold text-fg-3" title={row.name}>
            {row.short}
          </span>
          <Slider
            label={row.name}
            value={lch[row.key]}
            min={row.min}
            max={row.max}
            step={row.step}
            track={tracks[row.key]}
            onBegin={onBegin}
            onEnd={onEnd}
            onChange={(v) => update({ [row.key]: v })}
          />
          <NumberField
            label={row.name}
            className="!w-[46px]"
            value={lch[row.key] * row.scale}
            min={row.min * row.scale}
            max={row.max * row.scale}
            step={row.step * row.scale * (row.key === 'c' ? 5 : 1)}
            digits={row.digits}
            onChange={(v) => update({ [row.key]: v / row.scale })}
          />
        </div>
      ))}
    </div>
  );
}

/** A swatch that opens the colour picker. */
export function ColorSwatch({
  value,
  onChange,
  onBegin,
  onEnd,
  label,
  className,
  selected,
  onOpen,
}: ColorPickerProps & { label: string; className?: string; selected?: boolean; onOpen?(): void }) {
  const pop = usePopover();
  return (
    <>
      <button
        ref={pop.anchor}
        type="button"
        aria-label={`${label}: ${value}`}
        title={`${label} · ${value}`}
        onClick={() => {
          onOpen?.();
          pop.toggle();
        }}
        className={cx('flex-none rounded-[6px] ring-1 ring-line-2 transition-shadow hover:ring-fg-3', selected && '!ring-2 !ring-fg', className ?? 'size-[24px]')}
        style={{ background: value }}
      />
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} placement="left-start" label={`${label} colour`}>
        <ColorPicker value={value} onChange={onChange} onBegin={onBegin} onEnd={onEnd} />
      </Popover>
    </>
  );
}
