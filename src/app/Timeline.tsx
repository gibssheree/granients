import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Pause, Play, Repeat, SkipBack, StepBack, StepForward } from 'lucide-react';
import { TRANSFORM_PARAMS, motionLoops } from '@/engine/motion';
import { getGenerator } from '@/registry';
import { setTimeline } from '@/state/actions';
import { clock, formatTime } from '@/state/clock';
import { useStudio } from '@/state/store';
import { IconButton, NumberField } from '@/ui/controls';

const SPEEDS = [0.25, 0.5, 1, 2, 4];
const FPS = [24, 25, 30, 50, 60];

/** Transport, scrubber and timing. The playhead is moved by writing to the DOM, never by React state. */
/** Keyframe times of the selected layer, with the controls keyed at each. */
function useKeyframeMarks(): { t: number; names: string[] }[] {
  const layer = useStudio((s) => s.project.layers.find((l) => l.id === s.selectedId) ?? null);
  const marks = new Map<string, { t: number; names: string[] }>();
  for (const [key, m] of Object.entries(layer?.motion ?? {})) {
    const name = key.startsWith('tf:') ? (TRANSFORM_PARAMS[key.slice(3)]?.label ?? key) : (getGenerator(layer!.generatorId)?.params[key]?.label ?? key);
    for (const k of m.keyframes ?? []) {
      const id = k.t.toFixed(3);
      const mark = marks.get(id) ?? { t: k.t, names: [] };
      mark.names.push(name);
      marks.set(id, mark);
    }
  }
  return [...marks.values()];
}

/** Layers that will not join up seamlessly at the loop point, and why. */
function useLoopBreaks(): string[] {
  const layers = useStudio((s) => s.project.layers);
  const duration = useStudio((s) => s.project.timeline.duration);
  return layers
    .filter((l) => l.visible)
    .flatMap((l) => {
      const gen = getGenerator(l.generatorId);
      if (gen && gen.caps.loop !== 'exact') return [`${l.name} is a simulation and starts again at the loop point.`];
      if (!motionLoops(l, duration)) return [`${l.name} follows live input or has motion that does not return to its start.`];
      return [];
    });
}

export function Timeline() {
  const { duration, fps, loop } = useStudio((s) => s.project.timeline);
  const marks = useKeyframeMarks();
  const breaks = useLoopBreaks();
  const { playing, speed } = useSyncExternalStore(clock.subscribe, clock.getSnapshot);
  const track = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const scrubbing = useRef<{ wasPlaying: boolean } | null>(null);

  useEffect(
    () =>
      clock.onTime((time) => {
        const t = duration > 0 ? Math.min(1, time / duration) : 0;
        if (head.current) head.current.style.left = `${t * 100}%`;
        if (fill.current) fill.current.style.width = `${t * 100}%`;
        if (readout.current) readout.current.textContent = formatTime(time, fps);
        track.current?.setAttribute('aria-valuenow', time.toFixed(2));
      }),
    [duration, fps],
  );

  // Keep the playhead inside a shortened animation.
  useEffect(() => {
    if (clock.time > duration) clock.seek(duration, duration);
  }, [duration]);

  const seekTo = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    clock.seek(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * duration, duration);
  };

  const seconds = Math.max(1, Math.round(duration));
  const tickEvery = seconds <= 12 ? 1 : seconds <= 30 ? 5 : seconds <= 90 ? 10 : 30;
  const ticks = Array.from({ length: Math.floor(duration / tickEvery) + 1 }, (_, i) => i * tickEvery);

  return (
    <footer aria-label="Timeline" className="flex h-[52px] flex-none items-center gap-2 border-t border-line bg-panel px-2.5">
      <div className="flex items-center">
        <IconButton label="Back to the start" onClick={() => clock.seek(0, duration)}>
          <SkipBack size={14} />
        </IconButton>
        <IconButton label="Previous frame (←)" onClick={() => clock.step(-1, fps, duration)}>
          <StepBack size={14} />
        </IconButton>
        <IconButton
          label={playing ? 'Pause (Space)' : 'Play (Space)'}
          className="!bg-active !text-fg"
          onClick={() => {
            if (!playing && !loop && clock.time >= duration) clock.seek(0, duration);
            clock.toggle();
          }}
        >
          {playing ? <Pause key="pause" size={14} fill="currentColor" className="icon-pop" /> : <Play key="play" size={14} fill="currentColor" className="icon-pop translate-x-px" />}
        </IconButton>
        <IconButton label="Next frame (→)" onClick={() => clock.step(1, fps, duration)}>
          <StepForward size={14} />
        </IconButton>
      </div>

      <div className="flex-none font-mono text-[11px] tabular-nums text-fg-2 max-[640px]:hidden">
        <span ref={readout} className="text-fg">
          00:00.00
        </span>
        <span className="text-fg-3"> / {formatTime(duration, fps)}</span>
      </div>

      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Playhead"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={0}
        className="group @container relative mx-3 h-[34px] min-w-[60px] flex-1 cursor-ew-resize touch-none"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrubbing.current = { wasPlaying: clock.playing };
          clock.pause();
          seekTo(e.clientX);
        }}
        onPointerMove={(e) => scrubbing.current && seekTo(e.clientX)}
        onPointerUp={() => {
          if (scrubbing.current?.wasPlaying) clock.play();
          scrubbing.current = null;
        }}
        onPointerCancel={() => (scrubbing.current = null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          e.stopPropagation();
          clock.step((e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1), fps, duration);
        }}
      >
        <div className="absolute inset-x-0 top-[21px] h-[3px] overflow-hidden rounded-full bg-active">
          <div ref={fill} className="h-full bg-fg-3" />
        </div>
        {ticks.map((s) => (
          <div key={s} className="absolute top-[3px] -translate-x-1/2" style={{ left: `${(s / duration) * 100}%` }}>
            <div className="mx-auto h-[4px] w-px bg-line-2" />
            <div className="pt-px text-[9.5px] tabular-nums text-fg-3 @max-[260px]:hidden">{s}s</div>
          </div>
        ))}
        {marks.map((m) => (
          <button
            key={m.t}
            type="button"
            aria-label={`Keyframe at ${formatTime(m.t, fps)}: ${m.names.join(', ')}`}
            title={`${formatTime(m.t, fps)} · ${m.names.join(', ')}`}
            className="absolute top-[18px] size-[9px] -translate-x-1/2 rotate-45 rounded-[1.5px] bg-accent ring-1 ring-black/50 hover:scale-125"
            style={{ left: `${(Math.min(m.t, duration) / duration) * 100}%` }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              clock.pause();
              clock.seek(m.t, duration);
            }}
          />
        ))}
        <div ref={head} className="pointer-events-none absolute top-[14px] h-[17px] w-0">
          <div className="absolute -left-[5px] top-[2px] size-[11px] rounded-full bg-fg shadow-[0_0_0_1px_rgb(0_0_0/0.4),0_1px_4px_rgb(0_0_0/0.6)]" />
        </div>
      </div>

      <div className="flex flex-none items-center gap-1.5">
        <label className="flex items-center gap-1.5 text-fg-3 max-[760px]:hidden" title="Length of the animation. Everything loops over this time.">
          Length
          <NumberField label="Animation length in seconds" className="!w-[54px]" value={duration} min={0.5} max={600} step={0.5} digits={2} suffix="s" onChange={(v) => setTimeline({ duration: v })} />
        </label>
        <select aria-label="Frames per second" title="Frames per second, for frame stepping and video export" className="field !w-[72px] max-[900px]:hidden" value={fps} onChange={(e) => setTimeline({ fps: Number(e.currentTarget.value) })}>
          {FPS.map((f) => (
            <option key={f} value={f}>
              {f} fps
            </option>
          ))}
        </select>
        <select aria-label="Playback speed" title="Preview playback speed (does not change the export)" className="field !w-[64px]" value={speed} onChange={(e) => clock.setSpeed(Number(e.currentTarget.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
        <IconButton label={loop ? (breaks.length ? `Looping, but not seamlessly: ${breaks.join(' ')} Click to play once and stop.` : 'Looping seamlessly. Click to play once and stop.') : 'Plays once. Click to loop.'} on={loop} onClick={() => setTimeline({ loop: !loop })} className="relative">
          <Repeat size={14} />
          {loop && breaks.length > 0 && <span className="absolute right-[3px] top-[3px] size-[6px] rounded-full bg-[#ffc98a]" />}
        </IconButton>
        {loop && breaks.length > 0 && (
          <span className="sr-only" role="status">
            Not a seamless loop: {breaks.join(' ')}
          </span>
        )}
      </div>
    </footer>
  );
}
