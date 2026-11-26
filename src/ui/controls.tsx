import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ------------------------------------------------------------------ buttons */

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Shown as the tooltip and read by screen readers. */
  label: string;
  on?: boolean;
  small?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, on, small, className, children, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on === undefined ? undefined : on}
      data-on={on ? 'true' : undefined}
      className={cx('ibtn', small && 'sm', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------- slider */

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange(value: number): void;
  /** Pointer went down: start one undo step. */
  onBegin?(): void;
  /** Pointer released: finish the undo step. */
  onEnd?(): void;
  /** Double-click. */
  onReset?(): void;
  /** Custom track background (colour sliders). Hides the fill. */
  track?: string;
  disabled?: boolean;
}

export function Slider({ label, value, min, max, step, onChange, onBegin, onEnd, onReset, track, disabled }: SliderProps) {
  const inner = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [active, setActive] = useState(false);
  const s0 = step ?? (max - min) / 200;
  const decimals = Math.min(3, Math.max(0, Math.ceil(-Math.log10(s0) - 1e-9)));
  const t = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;

  const snap = useCallback(
    (v: number) => {
      const s = step ?? (max - min) / 200;
      return Number(clamp(Math.round(v / s) * s, min, max).toFixed(5));
    },
    [min, max, step],
  );

  const fromPointer = (e: ReactPointerEvent) => {
    const r = inner.current!.getBoundingClientRect();
    onChange(snap(min + clamp((e.clientX - r.left) / r.width, 0, 1) * (max - min)));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const s = (step ?? (max - min) / 100) * (e.shiftKey ? 10 : 1);
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + s;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - s;
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    onChange(snap(next));
  };

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-disabled={disabled}
      data-active={active}
      className={cx('slider group relative h-[20px] min-w-0 flex-1 touch-none px-[6px]', disabled ? 'opacity-40' : 'cursor-ew-resize')}
      onKeyDown={disabled ? undefined : onKeyDown}
      onDoubleClick={disabled ? undefined : onReset}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
        setActive(true);
        onBegin?.();
        fromPointer(e);
      }}
      onPointerMove={(e) => dragging.current && fromPointer(e)}
      onPointerUp={() => {
        if (!dragging.current) return;
        dragging.current = false;
        setActive(false);
        onEnd?.();
      }}
      onPointerCancel={() => {
        if (!dragging.current) return;
        dragging.current = false;
        setActive(false);
        onEnd?.();
      }}
    >
      <div ref={inner} className="relative h-full">
        <div
          className={cx('absolute top-1/2 -translate-y-1/2 overflow-hidden rounded-full', track ? '-inset-x-[6px] h-[10px]' : 'inset-x-0 h-[3px] bg-active')}
          style={track ? { background: track } : undefined}
        >
          {!track && <div className="slider-fill h-full" style={{ width: `${t * 100}%` }} />}
        </div>
        <div
          className={cx(
            'slider-thumb absolute top-1/2 rounded-full bg-fg shadow-[0_0_0_1px_rgb(0_0_0/0.35),0_1px_3px_rgb(0_0_0/0.5)]',
            track ? 'size-[12px] ring-2 ring-white' : 'size-[10px]',
          )}
          style={track ? { left: `${t * 100}%`, background: 'transparent' } : { left: `${t * 100}%` }}
        />
        {!track && (
          <div aria-hidden className="slider-bubble pointer-events-none absolute bottom-full mb-[5px] rounded-[5px] bg-fg px-1.5 py-[1px] text-[10.5px] font-semibold tabular-nums text-bg" style={{ left: `${t * 100}%` }}>
            {Number(value.toFixed(decimals))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- number field */

interface NumberFieldProps {
  label: string;
  value: number;
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  /** Decimal places to show. */
  digits?: number;
  suffix?: string;
  className?: string;
  disabled?: boolean;
}

export function NumberField({ label, value, onChange, min = -Infinity, max = Infinity, step = 1, digits = 2, suffix = '', className, disabled }: NumberFieldProps) {
  const format = (v: number) => `${Number(v.toFixed(digits))}${suffix}`;
  // Only holds text while the field is being typed in; otherwise the value is shown directly.
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (raw: string) => {
    const parsed = parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      const next = clamp(parsed, min, max);
      if (next !== value) onChange(next);
    }
    setDraft(null);
  };

  return (
    <input
      aria-label={label}
      title={label}
      className={cx('field text-right', className)}
      inputMode="decimal"
      disabled={disabled}
      value={draft ?? format(value)}
      onFocus={(e) => {
        setDraft(format(value));
        const el = e.currentTarget;
        requestAnimationFrame(() => document.activeElement === el && el.select());
      }}
      onBlur={(e) => commit(e.currentTarget.value)}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') e.currentTarget.blur();
        else if (e.key === 'Escape') {
          const el = e.currentTarget;
          el.value = format(value);
          el.blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const next = clamp(Number((value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)).toFixed(5)), min, max);
          onChange(next);
          setDraft(format(next));
        }
      }}
    />
  );
}

/* ------------------------------------------------------------------- toggle */

export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange(v: boolean): void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      data-on={checked}
      className={cx('toggle relative h-[16px] w-[28px] flex-none rounded-full', disabled && 'opacity-40')}
    >
      <span className="toggle-knob absolute left-[2px] top-[2px] h-[12px] w-[12px] rounded-full bg-white shadow" />
    </button>
  );
}

/* ---------------------------------------------------------------- segmented */

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; title?: string }[]; onChange(v: T): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const index = options.findIndex((o) => o.value === value);

  // The highlight slides to the chosen option instead of jumping.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const button = el.children[index + 1] as HTMLElement | undefined;
      setPill(button ? { left: button.offsetLeft, width: button.offsetWidth } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, options.length]);

  return (
    <div ref={box} role="radiogroup" aria-label={label} className="relative flex min-w-0 flex-1 rounded-[7px] bg-raised p-[2px]">
      <span aria-hidden className="segmented-pill absolute bottom-[2px] top-[2px] rounded-[5px] bg-active shadow-[0_0_0_1px_var(--color-line-2)]" style={pill ? { transform: `translateX(${pill.left}px)`, width: pill.width, left: 0 } : { opacity: 0 }} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx('segmented-option relative h-[22px] min-w-0 flex-1 truncate rounded-[5px] px-1.5 text-[11.5px] font-medium', o.value === value ? 'text-fg' : 'text-fg-2 hover:text-fg')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ popover */

/** Open popovers, oldest first. A click inside a newer popover must not close an older one. */
const popoverStack: HTMLElement[] = [];

type Placement = 'bottom-start' | 'bottom-end' | 'top-start' | 'left-start' | 'right-start';

interface PopoverProps {
  open: boolean;
  onClose(): void;
  anchor: RefObject<HTMLElement | null>;
  placement?: Placement;
  className?: string;
  style?: CSSProperties;
  /** Arrow keys move between `[role=menuitem]` children. */
  menu?: boolean;
  label: string;
  children: ReactNode;
}

export function Popover(props: PopoverProps) {
  // Stay on screen for a moment after closing, so the popover can fade out.
  const [present, setPresent] = useState(props.open);
  useEffect(() => {
    if (props.open) return setPresent(true);
    const t = setTimeout(() => setPresent(false), 130);
    return () => clearTimeout(t);
  }, [props.open]);
  if (!props.open && !present) return null;
  return <PopoverBody {...props} closing={!props.open} />;
}

function PopoverBody({ open: requested, closing, onClose, anchor, placement = 'bottom-start', className, style, menu, label, children }: PopoverProps & { closing: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const open = requested || closing;

  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const el = ref.current;
      if (!a || !el) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const gap = 6;
      let left = a.left;
      let top = a.bottom + gap;
      if (placement === 'bottom-end') left = a.right - w;
      if (placement === 'top-start') top = a.top - h - gap;
      if (placement === 'left-start') {
        left = a.left - w - gap;
        top = a.top;
      }
      if (placement === 'right-start') {
        left = a.right + gap;
        top = a.top;
      }
      // Flip vertically if there is no room, then keep fully on screen.
      if (top + h > innerHeight - 8 && placement.startsWith('bottom') && a.top - h - gap > 8) top = a.top - h - gap;
      if (left < 8 && placement === 'left-start') left = a.right + gap;
      const x = clamp(left, 8, Math.max(8, innerWidth - w - 8));
      const y = clamp(top, 8, Math.max(8, innerHeight - h - 8));
      // Grow out of the button that opened it.
      const ox = clamp(a.left + a.width / 2 - x, 0, w);
      const oy = clamp(a.top + a.height / 2 - y, 0, h);
      setPos({ left: x, top: y, origin: `${ox}px ${oy}px` });
    };
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [open, anchor, placement]);

  useEffect(() => {
    if (!requested || !ref.current) return;
    const el = ref.current;
    popoverStack.push(el);
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const index = popoverStack.indexOf(el);
      const insideSelfOrNewer = popoverStack.slice(index).some((p) => p.contains(target));
      if (insideSelfOrNewer || anchor.current?.contains(target)) return;
      close.current();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || popoverStack[popoverStack.length - 1] !== el) return;
      e.stopPropagation();
      close.current();
      anchor.current?.focus();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      popoverStack.splice(popoverStack.indexOf(el), 1);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [requested, anchor]);

  useEffect(() => {
    if (!open || !pos || !menu) return;
    ref.current?.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus();
  }, [open, pos !== null, menu]); // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (e: KeyboardEvent) => {
    if (!menu || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return createPortal(
    <div
      ref={ref}
      role={menu ? 'menu' : 'dialog'}
      aria-label={label}
      onKeyDown={onKeyDown}
      data-closing={closing}
      className={cx('surface popover fixed z-50 max-h-[calc(100vh-16px)] overflow-auto p-1.5', className)}
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', transformOrigin: pos?.origin, ...style }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** State and anchor ref for a popover opened by a button. */
export function usePopover<T extends HTMLElement = HTMLButtonElement>() {
  const [open, setOpen] = useState(false);
  const anchor = useRef<T>(null);
  return { open, anchor, toggle: () => setOpen((o) => !o), close: () => setOpen(false), show: () => setOpen(true) };
}

export function MenuItem({ children, hint, icon, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { hint?: ReactNode; icon?: ReactNode }) {
  return (
    <button type="button" role="menuitem" className="menu-item" {...rest}>
      {icon !== undefined && <span className="flex w-4 flex-none justify-center text-fg-2">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="hint">{hint}</span>}
    </button>
  );
}

export const MenuSeparator = () => <div role="separator" className="-mx-1.5 my-1.5 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <div className="section-title px-2 pb-1 pt-1.5">{children}</div>;

/* ------------------------------------------------------------------- dialog */

export function Dialog({ open, onClose, label, className, children }: { open: boolean; onClose(): void; label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Keep the content while the dialog animates closed.
  const [present, setPresent] = useState(open);
  useEffect(() => {
    if (open) return setPresent(true);
    const t = setTimeout(() => setPresent(false), 280);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      onPointerDown={(e) => {
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === ref.current) onClose();
      }}
      className={cx('surface m-auto max-h-[min(720px,calc(100vh-32px))] max-w-[calc(100vw-24px)] overflow-hidden p-0 text-fg', className)}
    >
      {(open || present) && children}
    </dialog>
  );
}
