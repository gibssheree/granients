import { useEffect, useState } from 'react';
import { Activity, Diamond, Plus, Trash2, X } from 'lucide-react';
import { EASES, MOD_SOURCES, keyframeValue, type Ease, type Keyframe, type ModSource, type Modulator, type ParamMotion } from '@/engine/motion';
import type { Layer, ParamDef, ParamValue, Vec2 } from '@/engine/types';
import { setKeyframeAt, setMotion } from '@/state/actions';
import { clock, formatTime } from '@/state/clock';
import { useStudio } from '@/state/store';
import { IconButton, NumberField, Popover, Slider, usePopover, cx } from './controls';

const begin = () => useStudio.getState().beginTx();
const end = () => useStudio.getState().endTx();

/** Types of control that can be keyframed. Waves and other motion sources need a number. */
export const canKeyframe = (def: ParamDef) => def.animatable !== false && ['float', 'int', 'angle', 'color', 'point'].includes(def.type);
const canModulate = (def: ParamDef) => def.animatable !== false && ['float', 'int', 'angle'].includes(def.type);

/**
 * The playhead time, for controls that show their keyframed value. Only subscribes when asked, and
 * at most ten times a second, so playback does not re-render the panel.
 */
export function usePlayhead(enabled: boolean): number {
  const [time, setTime] = useState(() => clock.time);
  useEffect(() => {
    if (!enabled) return;
    let last = 0;
    return clock.onTime((t) => {
      const now = performance.now();
      if (clock.playing && now - last < 100) return;
      last = now;
      setTime(t);
    });
  }, [enabled]);
  return time;
}

function describeValue(def: ParamDef, v: ParamValue): string {
  if (def.type === 'color') return String(v);
  if (def.type === 'point') return `${Math.round((v as Vec2)[0] * 100)}%, ${Math.round((v as Vec2)[1] * 100)}%`;
  if (def.type === 'angle') return `${Math.round(v as number)}°`;
  if (typeof v === 'number') return String(Number(v.toFixed(def.type === 'int' ? 0 : 2)));
  return String(v);
}

function ModulatorCard({ mod, onChange, onRemove }: { mod: Modulator; onChange(m: Modulator): void; onRemove(): void }) {
  const source = MOD_SOURCES.find((s) => s.value === mod.source);
  const smoothable = mod.source !== 'lfo' && mod.source !== 'random';
  return (
    <div className="flex flex-col gap-1 rounded-[8px] bg-panel p-2 ring-1 ring-line">
      <div className="flex items-center gap-1.5">
        <select aria-label="Motion source" className="field !h-[24px]" value={mod.source} onChange={(e) => onChange({ ...mod, source: e.currentTarget.value as ModSource })}>
          {MOD_SOURCES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <IconButton label="Remove this motion" small onClick={onRemove}>
          <X size={12} />
        </IconButton>
      </div>
      {source && <div className="text-[10.5px] leading-snug text-fg-3">{source.hint}</div>}
      <div className="flex items-center gap-2">
        <span className="label w-[64px] flex-none">Amount</span>
        <Slider label="Amount" value={mod.amount} min={-1} max={1} step={0.005} onBegin={begin} onEnd={end} onReset={() => onChange({ ...mod, amount: 0.1 })} onChange={(amount) => onChange({ ...mod, amount })} />
        <NumberField label="Amount" className="!w-[52px]" value={mod.amount * 100} min={-100} max={100} step={1} digits={1} suffix="%" onChange={(v) => onChange({ ...mod, amount: v / 100 })} />
      </div>
      {(mod.source === 'lfo' || mod.source === 'random') && (
        <div className="flex items-center gap-2">
          <span className="label w-[64px] flex-none" title="Whole cycles per loop, so the loop stays seamless.">
            Cycles
          </span>
          <NumberField label="Cycles per loop" value={mod.cycles ?? 1} min={1} max={32} step={1} digits={0} onChange={(v) => onChange({ ...mod, cycles: Math.round(v) })} />
          {mod.source === 'lfo' && (
            <select aria-label="Wave shape" className="field" value={mod.shape ?? 'sine'} onChange={(e) => onChange({ ...mod, shape: e.currentTarget.value as Modulator['shape'] })}>
              <option value="sine">Smooth</option>
              <option value="triangle">Zigzag</option>
              <option value="square">Step</option>
              <option value="saw">Ramp</option>
            </select>
          )}
        </div>
      )}
      {mod.source === 'audio' && (
        <div className="flex items-center gap-2">
          <span className="label w-[64px] flex-none">Listen to</span>
          <select aria-label="Audio band" className="field" value={mod.band ?? 'level'} onChange={(e) => onChange({ ...mod, band: e.currentTarget.value as Modulator['band'] })}>
            <option value="level">Loudness</option>
            <option value="bass">Bass</option>
            <option value="mid">Mids</option>
            <option value="treble">Highs</option>
          </select>
        </div>
      )}
      {smoothable && (
        <>
          <div className="flex items-center gap-2">
            <span className="label w-[64px] flex-none" title="0 follows instantly; higher follows softly, like a spring.">
              Softness
            </span>
            <Slider label="Softness" value={mod.smoothing ?? 0} min={0} max={1} step={0.01} onBegin={begin} onEnd={end} onChange={(smoothing) => onChange({ ...mod, smoothing })} />
          </div>
          <div className="flex items-center gap-2">
            <span className="label w-[64px] flex-none" title="How much the spring overshoots and wobbles.">
              Bounce
            </span>
            <Slider label="Bounce" value={mod.bounce ?? 0} min={0} max={1} step={0.01} onBegin={begin} onEnd={end} onChange={(bounce) => onChange({ ...mod, bounce })} />
          </div>
        </>
      )}
    </div>
  );
}

/** The Animate button beside a control, and its popover of keyframes and motion sources. */
export function MotionButton({ layer, motionKey, def, label, value }: { layer: Layer; motionKey: string; def: ParamDef; label: string; value: ParamValue }) {
  const pop = usePopover();
  const motion: ParamMotion = layer.motion?.[motionKey] ?? {};
  const keyframes = motion.keyframes ?? [];
  const modulators = motion.modulators ?? [];
  const active = keyframes.length > 0 || modulators.length > 0;
  const duration = useStudio((s) => s.project.timeline.duration);
  const time = usePlayhead(pop.open);

  if (!canKeyframe(def)) return null;
  const update = (next: ParamMotion, coalesce?: string) => setMotion(layer.id, motionKey, next, coalesce);
  const setKeyframes = (ks: Keyframe[], coalesce?: string) => update({ ...motion, keyframes: ks }, coalesce);
  const setModulators = (ms: Modulator[], coalesce?: string) => update({ ...motion, modulators: ms }, coalesce);
  const current = keyframeValue(def, keyframes, time) ?? value;
  const here = keyframes.some((k) => Math.abs(k.t - time) < 1 / 120);

  return (
    <>
      <IconButton
        ref={pop.anchor}
        label={active ? `${label} is animated: edit its motion` : `Animate ${label}`}
        small
        on={active || pop.open}
        className={cx('!w-[18px]', active ? '!text-accent' : 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100')}
        onClick={pop.toggle}
      >
        <Activity size={11} />
      </IconButton>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} placement="left-start" label={`Animate ${label}`} className="w-[300px] !p-3">
        <div className="flex items-center gap-2 pb-2">
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">Animate {label}</span>
          {active && (
            <button type="button" className="tbtn !h-[22px] !px-2 text-[11px]" onClick={() => setMotion(layer.id, motionKey, null)}>
              Remove all
            </button>
          )}
        </div>

        <div className="section-title pb-1.5">Keyframes</div>
        {keyframes.length === 0 && <p className="pb-2 text-[11px] leading-snug text-fg-3">A keyframe fixes the value at a moment; in between, it travels smoothly. Move the playhead and add another to animate.</p>}
        <div className="flex flex-col gap-1">
          {keyframes.map((k, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <Diamond size={10} className={cx('flex-none', Math.abs(k.t - time) < 1 / 120 ? 'fill-accent text-accent' : 'text-fg-3')} />
              <NumberField
                label="Keyframe time in seconds"
                className="!w-[56px]"
                value={k.t}
                min={0}
                max={duration}
                step={0.1}
                digits={2}
                suffix="s"
                onChange={(t) => setKeyframes(keyframes.map((x, j) => (j === i ? { ...x, t } : x)).sort((a, b) => a.t - b.t))}
              />
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-fg-2" title={describeValue(def, k.value)}>
                {def.type === 'color' && <span className="mr-1 inline-block size-[10px] rounded-[3px] align-[-1px] ring-1 ring-line-2" style={{ background: String(k.value) }} />}
                {describeValue(def, k.value)}
              </span>
              <select aria-label="Easing to the next keyframe" title="How it travels to the next keyframe" className="field !h-[24px] !w-[92px]" value={k.ease} onChange={(e) => setKeyframes(keyframes.map((x, j) => (j === i ? { ...x, ease: e.currentTarget.value as Ease } : x)))}>
                {EASES.map((e) => (
                  <option key={e.value} value={e.value}>
                    {e.label}
                  </option>
                ))}
              </select>
              <IconButton label="Delete keyframe" small onClick={() => setKeyframes(keyframes.filter((_, j) => j !== i))}>
                <Trash2 size={11} />
              </IconButton>
            </div>
          ))}
        </div>
        <button type="button" className="tbtn outline-btn mt-1.5 !h-[26px] w-full justify-center text-[11.5px]" disabled={here} onClick={() => setKeyframeAt(layer.id, motionKey, clock.time, current)}>
          <Plus size={12} /> {here ? 'Keyframe at the playhead' : `Add keyframe at ${formatTime(time, 30)}`}
        </button>
        {keyframes.length > 0 && <p className="pt-1.5 text-[10.5px] leading-snug text-fg-3">While keyframed, changing the control sets the keyframe at the playhead (adding one if needed).</p>}

        {canModulate(def) && (
          <>
            <div className="section-title pb-1.5 pt-3.5">Motion</div>
            {modulators.length === 0 && <p className="pb-2 text-[11px] leading-snug text-fg-3">Make the value move with a wave, random drift, the pointer, scrolling, sound, clicks or dragging.</p>}
            <div className="flex flex-col gap-1.5">
              {modulators.map((m, i) => (
                <ModulatorCard
                  key={i}
                  mod={m}
                  onChange={(next) => setModulators(modulators.map((x, j) => (j === i ? next : x)), `mod:${layer.id}:${motionKey}:${i}`)}
                  onRemove={() => setModulators(modulators.filter((_, j) => j !== i))}
                />
              ))}
            </div>
            <select
              aria-label="Add motion"
              className="field mt-1.5"
              value=""
              onChange={(e) => {
                const source = e.currentTarget.value as ModSource;
                if (source) setModulators([...modulators, { source, amount: source === 'lfo' || source === 'random' ? 0.1 : 0.15, cycles: 1 }]);
              }}
            >
              <option value="">Add motion…</option>
              {MOD_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </>
        )}
      </Popover>
    </>
  );
}
