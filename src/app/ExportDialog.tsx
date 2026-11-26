import { useEffect, useMemo, useState } from 'react';
import { Check, CircleAlert, Copy, Download, Link2, Link2Off, LoaderCircle, X } from 'lucide-react';
import { CATALOG_BY_ID } from '@/catalog/spec';
import { classicGradientCss, cssUnavailableReason } from '@/export/css';
import { canEncodeWebp, checkStillSize, download, fileSlug, renderStill, stillLimits, type StillFormat } from '@/export/still';
import { renderSvg, svgSupport } from '@/export/svg';
import {
  CODEC_NAMES,
  GIF_FPS,
  MAX_SECONDS,
  MAX_SIDE,
  MOTION_EXTENSIONS,
  VIDEO_FPS,
  crossfadeFrames,
  evenSize,
  exportMotion,
  loopBlockers,
  probeMotion,
  type MotionFormat,
  type MotionQuality,
  type MotionSupport,
} from '@/export/video';
import { MOD_SOURCES, simulatedInputs } from '@/engine/motion';
import { analyseAudioAsync, mixDown, withRecordedAudio } from '@/engine/audio';
import { inputs as liveInputs } from './inputs';
import type { Layer, Project } from '@/engine/types';
import { shaderCode } from '@/export/shaderCode';
import { getGenerator } from '@/registry';
import { clock, formatTime } from '@/state/clock';
import { useStudio } from '@/state/store';
import { useView } from '@/state/view';
import { Dialog, IconButton, NumberField, Segmented, Slider, Toggle, cx } from '@/ui/controls';
import { stage } from './stage';

type Tab = 'image' | 'animation' | 'code';

/** Why rendered exports are unavailable. Without WebGL2, vector styles still export as SVG and gradients as CSS. */
function noEngineMessage(what: string): string {
  return stage.unavailable
    ? `${what} export needs WebGL2, which this browser cannot provide. Vector styles can still be exported as SVG (when every visible layer is one), and gradients as CSS from the Code tab.`
    : 'The preview is not running, so there is nothing to render.';
}
type Format = StillFormat | 'svg';

function ImageTab() {
  const project = useStudio((s) => s.project);
  const { width: baseW, height: baseH } = project.canvas;
  const [format, setFormat] = useState<Format>('png');
  const [width, setWidth] = useState(baseW);
  const [height, setHeight] = useState(baseH);
  const [linked, setLinked] = useState(true);
  const [transparent, setTransparent] = useState(project.canvas.transparent);
  const [quality, setQuality] = useState(0.92);
  const [time] = useState(() => clock.time);
  const [webp, setWebp] = useState(false);
  const [state, setState] = useState<{ status: 'idle' | 'working' | 'done' | 'error'; message?: string }>({ status: 'idle' });

  useEffect(() => void canEncodeWebp().then(setWebp), []);

  const limits = useMemo(() => (stage.engine ? stillLimits(stage.engine, project) : null), [project]);
  const svg = useMemo(() => svgSupport(project), [project]);
  const isSvg = format === 'svg' && svg.ok;
  const problem = isSvg ? null : limits ? checkStillSize(limits, width, height) : noEngineMessage('Image');
  const scale = width / baseW;
  const megapixels = (width * height) / 1e6;

  const setScale = (s: number) => {
    setWidth(Math.round(baseW * s));
    setHeight(Math.round(baseH * s));
  };

  const run = async () => {
    if (!stage.engine || problem) return;
    setState({ status: 'working' });
    // Let the "Rendering" state paint before the (blocking) render starts.
    await new Promise((r) => setTimeout(r, 40));
    try {
      const blob = isSvg
        ? new Blob([renderSvg(project, { time, width, height, transparent })], { type: 'image/svg+xml' })
        : await renderStill(stage.engine, project, { width, height, format: format as StillFormat, quality, transparent, time });
      download(blob, isSvg ? `${fileSlug(project.name)}.svg` : `${fileSlug(project.name)}-${width}x${height}.${format === 'jpeg' ? 'jpg' : format}`);
      setState({ status: 'done', message: `Saved ${(blob.size / 1024 / 1024).toFixed(blob.size > 1024 * 1024 ? 1 : 2)} MB.` });
    } catch (e) {
      setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      stage.requestRender();
    }
  };

  const formats: { value: Format; label: string }[] = [
    { value: 'png', label: 'PNG' },
    { value: 'jpeg', label: 'JPEG' },
    ...(webp ? [{ value: 'webp' as const, label: 'WebP' }] : []),
    ...(svg.ok ? [{ value: 'svg' as const, label: 'SVG' }] : []),
  ];

  return (
    <div className="flex flex-col gap-3.5 p-4">
      <div className="flex items-center gap-3">
        <span className="label w-[92px] flex-none">Format</span>
        <Segmented<Format> label="Image format" value={isSvg || format !== 'svg' ? format : 'png'} options={formats} onChange={setFormat} />
      </div>

      <div className="flex items-center gap-3">
        <span className="label w-[92px] flex-none">Size</span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <NumberField
            label="Export width in pixels"
            value={width}
            min={1}
            max={32768}
            step={10}
            digits={0}
            onChange={(v) => {
              const w = Math.round(v);
              setWidth(w);
              if (linked) setHeight(Math.max(1, Math.round((w * baseH) / baseW)));
            }}
          />
          <IconButton label={linked ? 'Proportions locked to the canvas' : 'Proportions unlocked: the picture is re-composed for the new shape'} small on={linked} onClick={() => setLinked(!linked)}>
            {linked ? <Link2 size={13} /> : <Link2Off size={13} />}
          </IconButton>
          <NumberField
            label="Export height in pixels"
            value={height}
            min={1}
            max={32768}
            step={10}
            digits={0}
            onChange={(v) => {
              const h = Math.round(v);
              setHeight(h);
              if (linked) setWidth(Math.max(1, Math.round((h * baseW) / baseH)));
            }}
          />
          <span className="text-fg-3">px</span>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <span className="w-[92px] flex-none" />
        <div className="flex flex-1 gap-1">
          {[0.5, 1, 2, 3, 4].map((s) => (
            <button key={s} type="button" className="tbtn outline-btn !h-[24px] flex-1 justify-center !px-0 text-[11.5px]" data-on={Math.abs(scale - s) < 0.001 && Math.abs(height / baseH - s) < 0.01} onClick={() => setScale(s)}>
              {s}×
            </button>
          ))}
        </div>
      </div>

      {format !== 'jpeg' && (
        <div className="flex items-center gap-3">
          <span className="label w-[92px] flex-none">Transparent</span>
          <span className="flex-1 text-[11.5px] text-fg-3">Leave out the canvas background colour.</span>
          <Toggle label="Transparent background" checked={transparent} onChange={setTransparent} />
        </div>
      )}
      {format !== 'png' && !isSvg && (
        <div className="flex items-center gap-3">
          <span className="label w-[92px] flex-none">Quality</span>
          <Slider label="Compression quality" value={quality} min={0.4} max={1} step={0.01} onChange={setQuality} />
          <span className="w-[34px] text-right tabular-nums text-fg-2">{Math.round(quality * 100)}</span>
        </div>
      )}

      <div className="rounded-[8px] bg-panel px-3 py-2.5 text-[11.5px] leading-[1.5] text-fg-2 ring-1 ring-line">
        <div>
          <span className="tabular-nums text-fg">
            {width.toLocaleString()} × {height.toLocaleString()} px
          </span>{' '}
          · {megapixels.toFixed(megapixels < 10 ? 1 : 0)} MP · frame at {formatTime(time, project.timeline.fps)}
        </div>
        {isSvg ? (
          <div className="text-fg-3">Real vector shapes: scales to any size without loss. {svg.notes.join(' ')}</div>
        ) : (
          <div className="text-fg-3">
            {format === 'png' ? 'Lossless.' : format === 'jpeg' ? 'No transparency.' : 'Small files, with transparency.'}{' '}
            {limits && !limits.tileable ? `Limited to one render pass because of: ${limits.blockers.join(', ')}.` : 'Large sizes are rendered in tiles.'}
            {!webp && ' WebP is not offered because this browser cannot encode it.'}
            {!svg.ok && svg.blockers.length > 0 && ` SVG is offered when every visible layer is a vector style; not vector here: ${svg.blockers.join(', ')}.`}
          </div>
        )}
        {transparent && format !== 'jpeg' && <div className="text-fg-3">Layers that fill the frame are still opaque; hide them to see through.</div>}
      </div>

      {(problem || state.status === 'error') && (
        <div className="flex gap-2 text-danger">
          <CircleAlert size={14} className="mt-px flex-none" />
          <span>{problem ?? state.message}</span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 text-[11.5px] leading-snug text-fg-3">
          {state.status === 'done' ? state.message : ''}
        </span>
        <button type="button" className="tbtn primary" disabled={!!problem || state.status === 'working'} onClick={() => void run()}>
          {state.status === 'working' ? <LoaderCircle size={14} className="animate-spin" /> : state.status === 'done' ? <Check size={14} /> : <Download size={14} />}
          {state.status === 'working' ? 'Rendering…' : `Export ${isSvg ? 'SVG' : format === 'jpeg' ? 'JPEG' : format === 'webp' ? 'WebP' : 'PNG'}`}
        </button>
      </div>
    </div>
  );
}

const MOTION_FORMATS: { value: MotionFormat; label: string }[] = [
  { value: 'mp4', label: 'MP4' },
  { value: 'webm', label: 'WebM' },
  { value: 'gif', label: 'GIF' },
  { value: 'frames', label: 'PNG frames' },
];

const INTERACTIVE = new Set(MOD_SOURCES.filter((s) => !s.loops).map((s) => s.value));

/** Whether anything in the scene responds to the pointer, scrolling, sound, clicks or dragging. */
function usesInput(project: Project): boolean {
  return project.layers.some(
    (l) =>
      l.visible &&
      (Object.values(l.motion ?? {}).some((m) => m.modulators?.some((mod) => INTERACTIVE.has(mod.source))) || !!l.transform?.push || !!l.transform?.ripple || l.generatorId.startsWith('motion.')),
  );
}

/** Whether any visible layer moves with sound. */
function usesAudio(project: Project): boolean {
  return project.layers.some((l) => l.visible && Object.values(l.motion ?? {}).some((m) => m.modulators?.some((mod) => mod.source === 'audio')));
}

const analysed = new WeakMap<AudioBuffer, Float32Array>();

/** The music's bands, analysed once per file. */
async function bandsFor(music: AudioBuffer, onProgress: (done: number) => void, signal: AbortSignal): Promise<Float32Array> {
  const hit = analysed.get(music);
  if (hit) return hit;
  const channels = Array.from({ length: music.numberOfChannels }, (_, c) => music.getChannelData(c));
  const bands = await analyseAudioAsync(mixDown(channels), music.sampleRate, onProgress, signal);
  analysed.set(music, bands);
  return bands;
}

function AnimationTab() {
  const project = useStudio((s) => s.project);
  const { width: baseW, height: baseH } = project.canvas;
  const duration = project.timeline.duration;
  const [format, setFormat] = useState<MotionFormat>('mp4');
  const kind = format === 'gif' ? 'gif' : format === 'frames' ? 'frames' : 'video';
  const fit = (s: number, max: number) => Math.min(s, max / Math.max(baseW, baseH));
  const [scale, setScale] = useState(() => fit(1, MAX_SIDE.video));
  const [fps, setFps] = useState<number>(project.timeline.fps);
  const [start, setStart] = useState(0);
  const [length, setLength] = useState(duration);
  const [quality, setQuality] = useState<MotionQuality>('high');
  const [transparent, setTransparent] = useState(false);
  const [dither, setDither] = useState(true);
  const [gifPalette, setGifPalette] = useState<'shared' | 'frame'>('shared');
  const [fade, setFade] = useState(true);
  const [support, setSupport] = useState<MotionSupport | null>(null);
  const [state, setState] = useState<{ status: 'idle' | 'working' | 'done' | 'error'; message?: string; done?: number; total?: number; stage?: string }>({ status: 'idle' });
  const [controller, setController] = useState<AbortController | null>(null);
  // The music playing in the preview, if any: the export can react to it and include it.
  const [music] = useState(() => (liveInputs.music ? { buffer: liveInputs.music, name: liveInputs.audioLabel ?? 'music' } : null));
  const audioDriven = useMemo(() => usesAudio(project), [project]);
  const [sound, setSound] = useState<'music' | 'simulated'>(music ? 'music' : 'simulated');
  const [includeMusic, setIncludeMusic] = useState(true);
  const followMusic = !!music && sound === 'music' && audioDriven;
  const withMusic = !!music && includeMusic && kind === 'video';

  const raw = { w: Math.max(2, Math.round(baseW * scale)), h: Math.max(2, Math.round(baseH * scale)) };
  const width = kind === 'video' ? evenSize(raw.w) : raw.w;
  const height = kind === 'video' ? evenSize(raw.h) : raw.h;
  const frames = Math.max(1, Math.round(length * fps));
  const blockers = useMemo(() => loopBlockers(project), [project]);
  const wholeLoop = Math.abs(start) < 1e-6 && Math.abs(length - duration) < 1e-6;
  const crossfade = fade && blockers.length > 0 && wholeLoop ? Math.min(1, duration / 4) : 0;
  const fadeFrames = crossfadeFrames({ crossfade, fps, width, height, length });
  const canAlpha = format === 'frames' || (format === 'webm' && !!support?.webmAlpha);

  useEffect(() => {
    let live = true;
    setSupport(null);
    if (kind === 'video') void probeMotion(width, height, fps).then((s) => live && setSupport(s));
    return () => {
      live = false;
    };
  }, [kind, width, height, fps]);

  // Each format has its own sensible frame rates and size.
  const choose = (next: MotionFormat) => {
    setFormat(next);
    setState({ status: 'idle' });
    if (next === 'gif') {
      setFps(GIF_FPS.includes(fps as (typeof GIF_FPS)[number]) ? fps : 25);
      if (Math.max(baseW, baseH) * scale > 800) setScale(640 / Math.max(baseW, baseH));
    } else {
      if (!VIDEO_FPS.includes(fps as (typeof VIDEO_FPS)[number])) setFps(project.timeline.fps);
      if (format === 'gif') setScale(fit(1, next === 'frames' ? MAX_SIDE.frames : MAX_SIDE.video));
    }
  };

  const codec = format === 'mp4' ? support?.mp4 : format === 'webm' ? support?.webm : undefined;
  const problem = (() => {
    if (!stage.engine) return noEngineMessage('Video, GIF and frame');
    if (Math.max(width, height) > MAX_SIDE[kind]) return `${format === 'gif' ? 'GIFs' : format === 'frames' ? 'Frames' : 'Videos'} can be at most ${MAX_SIDE[kind].toLocaleString()} px on the longest side.`;
    if (length <= 0) return 'Set a length above zero.';
    if (length > MAX_SECONDS[kind]) return `Exports are limited to ${MAX_SECONDS[kind]} seconds in this format.`;
    if (kind === 'video' && support && !codec) return typeof VideoEncoder === 'undefined' ? 'This browser cannot encode video. Try PNG frames or GIF, or use Chrome, Edge or Safari 17+.' : `This browser cannot encode ${format.toUpperCase()} at ${width} × ${height}. Try a smaller size or the other video format.`;
    return null;
  })();

  const run = async () => {
    if (!stage.engine || problem) return;
    const abort = new AbortController();
    setController(abort);
    setState({ status: 'working', done: 0, total: frames, stage: 'Starting' });
    const resume = stage.hold();
    const began = performance.now();
    try {
      let recorded;
      if (followMusic && music) {
        const bands = await bandsFor(music.buffer, (done) => setState({ status: 'working', done: Math.round(done * 100), total: 100, stage: 'Listening to the music' }), abort.signal);
        recorded = withRecordedAudio(simulatedInputs(duration), bands);
      }
      const blob = await exportMotion(
        stage.engine,
        project,
        {
          format,
          width,
          height,
          fps,
          start,
          length,
          quality,
          transparent: transparent && canAlpha,
          crossfade,
          dither,
          gifPalette,
          inputs: recorded,
          music: withMusic ? music!.buffer : null,
          signal: abort.signal,
          onProgress: (done, total, label) => setState({ status: 'working', done, total, stage: label }),
        },
        support ?? { mp4: null, webm: null, webmAlpha: false },
        fileSlug(project.name),
      );
      download(blob, `${fileSlug(project.name)}-${width}x${height}.${MOTION_EXTENSIONS[format]}`);
      const secs = (performance.now() - began) / 1000;
      setState({ status: 'done', message: `Saved ${(blob.size / 1024 / 1024).toFixed(1)} MB in ${secs < 60 ? `${secs.toFixed(0)} s` : `${Math.floor(secs / 60)} min ${Math.round(secs % 60)} s`}.` });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setState({ status: 'idle', message: 'Cancelled.' });
      else setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      resume();
      setController(null);
    }
  };

  const working = state.status === 'working';
  const fpsOptions = (format === 'gif' ? GIF_FPS : VIDEO_FPS).map((f) => ({ value: String(f), label: String(f) }));
  const sizes = [0.25, 0.5, 1, 2].filter((s) => Math.max(baseW, baseH) * s <= MAX_SIDE[kind] + 0.5);

  return (
    <div className="flex flex-col gap-3.5 p-4">
      <div className="flex items-center gap-3">
        <span className="label w-[92px] flex-none">Format</span>
        <Segmented<MotionFormat> label="Animation format" value={format} options={MOTION_FORMATS} onChange={choose} />
      </div>

      <div className="flex items-center gap-3">
        <span className="label w-[92px] flex-none">Size</span>
        <div className="flex flex-1 gap-1">
          {sizes.map((s) => (
            <button key={s} type="button" className="tbtn outline-btn !h-[24px] flex-1 justify-center !px-0 text-[11.5px]" data-on={Math.abs(scale - s) < 0.001} onClick={() => setScale(s)}>
              {s}×
            </button>
          ))}
          <NumberField label="Width in pixels" className="!w-[72px]" value={raw.w} min={2} max={MAX_SIDE[kind]} step={10} digits={0} suffix=" px" onChange={(v) => setScale(Math.max(2, v) / baseW)} />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="label w-[92px] flex-none">Frame rate</span>
        <Segmented<string> label="Frames per second" value={String(fps)} options={fpsOptions} onChange={(v) => setFps(Number(v))} />
        <span className="text-fg-3">fps</span>
      </div>

      <div className="flex items-center gap-3">
        <span className="label w-[92px] flex-none">Length</span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="text-[11.5px] text-fg-3">from</span>
          <NumberField label="Start time in seconds" className="!w-[62px]" value={start} min={0} max={600} step={0.5} digits={2} suffix=" s" onChange={setStart} />
          <span className="text-[11.5px] text-fg-3">for</span>
          <NumberField label="Length in seconds" className="!w-[62px]" value={length} min={0.1} max={MAX_SECONDS[kind]} step={0.5} digits={2} suffix=" s" onChange={setLength} />
          <button type="button" className="tbtn outline-btn !h-[24px] !px-2 text-[11.5px]" data-on={wholeLoop} onClick={() => (setStart(0), setLength(duration))}>
            One loop
          </button>
        </div>
      </div>

      {kind === 'video' && (
        <div className="flex items-center gap-3">
          <span className="label w-[92px] flex-none">Quality</span>
          <Segmented<MotionQuality>
            label="Video quality"
            value={quality}
            onChange={setQuality}
            options={[
              { value: 'medium', label: 'Smaller' },
              { value: 'high', label: 'High' },
              { value: 'very-high', label: 'Best' },
            ]}
          />
        </div>
      )}

      {format === 'gif' && (
        <>
          <div className="flex items-center gap-3">
            <span className="label w-[92px] flex-none">Colours</span>
            <Segmented<'shared' | 'frame'>
              label="GIF colour table"
              value={gifPalette}
              onChange={setGifPalette}
              options={[
                { value: 'shared', label: 'One palette', title: 'One set of 256 colours for the whole GIF: smaller and steadier.' },
                { value: 'frame', label: 'Per frame', title: '256 colours chosen for each frame: truer colour, larger file, may flicker.' },
              ]}
            />
          </div>
          <div className="flex items-center gap-3">
            <span className="label w-[92px] flex-none">Dither</span>
            <span className="flex-1 text-[11.5px] text-fg-3">A fine pattern that hides banding in smooth gradients.</span>
            <Toggle label="Dither" checked={dither} onChange={setDither} />
          </div>
        </>
      )}

      {canAlpha && (
        <div className="flex items-center gap-3">
          <span className="label w-[92px] flex-none">Transparent</span>
          <span className="flex-1 text-[11.5px] text-fg-3">Leave out the canvas background colour.</span>
          <Toggle label="Transparent background" checked={transparent} onChange={setTransparent} />
        </div>
      )}

      {music && (audioDriven || kind === 'video') && (
        <div className="flex items-center gap-3">
          <span className="label w-[92px] flex-none">Sound</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {audioDriven && (
              <Segmented<'music' | 'simulated'>
                label="What the sound-reactive motion follows"
                value={sound}
                onChange={setSound}
                options={[
                  { value: 'music', label: music.name.length > 22 ? `${music.name.slice(0, 20)}…` : music.name, title: `Move with “${music.name}”, analysed frame by frame` },
                  { value: 'simulated', label: 'Simulated beat', title: 'A steady simulated beat that loops with the animation' },
                ]}
              />
            )}
            {kind === 'video' && (
              <div className="flex items-center gap-2">
                <span className="flex-1 text-[11.5px] text-fg-3">Include the music in the video</span>
                <Toggle label="Include the music in the video" checked={includeMusic} onChange={setIncludeMusic} />
              </div>
            )}
          </div>
        </div>
      )}

      {blockers.length > 0 && wholeLoop && (
        <div className="flex items-center gap-3">
          <span className="label w-[92px] flex-none">Seamless</span>
          <span className="flex-1 text-[11.5px] leading-snug text-fg-3">Crossfade the last {crossfade ? `${(fadeFrames / fps).toFixed(1)} s` : 'moment'} into the start, so the loop has no jump.</span>
          <Toggle label="Crossfade the loop" checked={fade} onChange={setFade} />
        </div>
      )}

      <div className="rounded-[8px] bg-panel px-3 py-2.5 text-[11.5px] leading-[1.5] text-fg-2 ring-1 ring-line">
        <div>
          <span className="tabular-nums text-fg">
            {width.toLocaleString()} × {height.toLocaleString()} px
          </span>{' '}
          · {frames.toLocaleString()} frames · {length.toFixed(length % 1 ? 1 : 0)} s{kind === 'video' && codec ? ` · ${CODEC_NAMES[codec]}` : ''}
        </div>
        <div className="text-fg-3">
          {kind === 'video' && !support && 'Checking which video formats this browser can encode… '}
          {format === 'mp4' && 'Plays almost everywhere. No transparency. '}
          {format === 'webm' && (support?.webmAlpha ? 'Keeps transparency if you ask for it. ' : 'This browser cannot encode WebM with transparency. ')}
          {format === 'gif' && 'At most 256 colours and no transparency, and files grow quickly with size, so GIFs are best kept small. '}
          {format === 'frames' && 'A ZIP of numbered lossless PNGs, for editing software. '}
          {kind === 'video' && raw.w !== width && 'Width rounded down to an even number for the video encoder. '}
          {followMusic && 'Moves with the music from its first second, so the end will not lead back into the start. '}
          {withMusic && !followMusic && 'The music plays from its first second. '}
          {!followMusic && wholeLoop && (blockers.length === 0 ? 'Loops seamlessly. ' : fade ? `${blockers.join(', ')} cannot repeat exactly, so the end fades into the start; the video starts ${(fadeFrames / fps).toFixed(1)} s in. ` : `${blockers.join(', ')} cannot repeat exactly, so the loop will jump. `)}
          {usesInput(project) && (followMusic ? 'Pointer, scrolling and clicks follow a simulated path, so every export is the same. ' : 'Pointer, scrolling, sound and clicks follow a simulated path, so every export is the same. ')}
          Each frame is rendered at its exact time, so the result does not depend on this computer’s speed.
        </div>
      </div>

      {working && (
        <div className="flex flex-col gap-1.5">
          <div className="h-[4px] overflow-hidden rounded-full bg-raised">
            <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${((state.done ?? 0) / Math.max(1, state.total ?? 1)) * 100}%` }} />
          </div>
          <div className="flex text-[11.5px] tabular-nums text-fg-3">
            <span className="flex-1">{state.stage}…</span>
            {state.stage === 'Rendering' && (
              <span>
                {state.done} / {state.total}
              </span>
            )}
          </div>
        </div>
      )}

      {(problem || state.status === 'error') && !working && (
        <div className="flex gap-2 text-danger">
          <CircleAlert size={14} className="mt-px flex-none" />
          <span>{problem ?? state.message}</span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 text-[11.5px] leading-snug text-fg-3">{state.status === 'done' || (state.status === 'idle' && state.message) ? state.message : working ? 'The preview pauses while this renders.' : ''}</span>
        {working ? (
          <button type="button" className="tbtn outline-btn" onClick={() => controller?.abort()}>
            Cancel
          </button>
        ) : (
          <button type="button" className="tbtn primary" disabled={!!problem || (kind === 'video' && !support)} onClick={() => void run()}>
            {state.status === 'done' ? <Check size={14} /> : <Download size={14} />}
            Export {MOTION_FORMATS.find((f) => f.value === format)?.label}
          </button>
        )}
      </div>
    </div>
  );
}

type CodeFormat = 'css' | 'html' | 'three' | 'glsl';

const CODE_FORMATS: { value: CodeFormat; label: string; file: string; type: string; hint: string }[] = [
  { value: 'css', label: 'CSS', file: 'css', type: 'text/css', hint: 'Paste into a stylesheet.' },
  { value: 'html', label: 'HTML page', file: 'html', type: 'text/html', hint: 'One self-contained file: open it in a browser or embed it in an iframe.' },
  { value: 'three', label: 'Three.js', file: 'js', type: 'text/javascript', hint: 'A module that draws the shader as a full-screen background in a Three.js scene.' },
  { value: 'glsl', label: 'GLSL', file: 'frag', type: 'text/plain', hint: 'A WebGL2 fragment shader. It needs u_resolution and u_time (and u_pointer if it reacts to the pointer); everything else is built in.' },
];

/** Every code format a layer can be exported as, with the code and its notes. */
function codeFor(layer: Layer, project: Project): { formats: Partial<Record<CodeFormat, { code: string; notes: string[] }>>; reason: string | null } {
  const gen = getGenerator(layer.generatorId);
  if (!gen) return { formats: {}, reason: 'This layer’s renderer is not loaded.' };
  const formats: Partial<Record<CodeFormat, { code: string; notes: string[] }>> = {};
  if (gen.caps.exports?.includes('css')) {
    const css = classicGradientCss(layer, project);
    if (css) formats.css = { code: css.css, notes: ['Exports this one layer. Layers above or below it, blend modes and adjustments are not part of the CSS.', ...css.notes] };
  }
  const shader = shaderCode(layer, gen, project);
  if (shader.ok) {
    const notes = [...shader.code.notes];
    const a = project.adjust;
    if (a.temperature || a.saturation || a.brightness || a.contrast) notes.push('The canvas adjustments (temperature, saturation, brightness, contrast) are not included.');
    formats.html = { code: shader.code.html, notes };
    formats.three = { code: shader.code.three, notes: [...notes, 'Needs three r152 or later (GLSL3 shaders).'] };
    formats.glsl = { code: shader.code.glsl, notes };
  }
  const reason = Object.keys(formats).length ? null : gen.kind === 'shader' && !shader.ok ? shader.reason : gen.caps.vector ? `“${layer.name}” is a vector style: export it as SVG from the Image tab.` : shader.ok ? null : `${shader.reason} ${cssUnavailableReason(layer.name).split('. ').slice(1).join('. ')}`;
  return { formats, reason };
}

function CodeTab() {
  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedId);
  const layers = project.layers.filter((l) => l.visible);
  const exportable = (id: string | undefined) => {
    const l = layers.find((x) => x.id === id);
    return !!l && Object.keys(codeFor(l, project).formats).length > 0;
  };
  // Start on the selected layer if it can be exported as code, otherwise on the topmost layer that can.
  const [layerId, setLayerId] = useState(() => {
    const selected = layers.find((l) => l.id === selectedId)?.id;
    if (exportable(selected)) return selected!;
    return [...layers].reverse().find((l) => exportable(l.id))?.id ?? selected ?? layers[layers.length - 1]?.id ?? '';
  });
  const [want, setWant] = useState<CodeFormat>('html');
  const [copied, setCopied] = useState(false);
  const layer = layers.find((l) => l.id === layerId);
  const { formats, reason } = useMemo(() => (layer ? codeFor(layer, project) : { formats: {}, reason: null }), [layer, project]);
  const available = CODE_FORMATS.filter((f) => formats[f.value]);
  const format = formats[want] ? want : available[0]?.value;
  const current = format ? formats[format] : undefined;
  const meta = CODE_FORMATS.find((f) => f.value === format);

  useEffect(() => setCopied(false), [layerId, format]);

  if (!layer) return <div className="p-6 text-center text-fg-3">There are no visible layers to export.</div>;

  return (
    <div className="flex min-h-0 flex-col gap-3 p-4">
      <div className="flex items-center gap-3">
        <span className="label w-[92px] flex-none">Layer</span>
        <select aria-label="Layer to export" className="field" value={layerId} onChange={(e) => setLayerId(e.currentTarget.value)}>
          {[...layers].reverse().map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {l.entryId && CATALOG_BY_ID.get(l.entryId)?.name.toLowerCase() !== l.name.toLowerCase() ? ` (${CATALOG_BY_ID.get(l.entryId)?.name})` : ''}
            </option>
          ))}
        </select>
      </div>

      {current && format && meta ? (
        <>
          {available.length > 1 && (
            <div className="flex items-center gap-3">
              <span className="label w-[92px] flex-none">Format</span>
              <Segmented<CodeFormat> label="Code format" value={format} options={available.map((f) => ({ value: f.value, label: f.label }))} onChange={setWant} />
            </div>
          )}
          <div className="text-[11.5px] leading-snug text-fg-3">{meta.hint}</div>
          <div className="relative min-h-0">
            <pre className="max-h-[300px] overflow-auto rounded-[8px] bg-bg p-3 font-mono text-[11px] leading-[1.6] text-fg-2 ring-1 ring-line">{current.code}</pre>
            <div className="absolute right-2 top-2 flex gap-1">
              <button
                type="button"
                className="tbtn surface !h-[24px] !rounded-[6px] !px-2 text-[11.5px]"
                onClick={() => download(new Blob([current.code], { type: meta.type }), `${fileSlug(project.name)}-${fileSlug(layer.name)}.${meta.file}`)}
              >
                <Download size={12} />
                Save
              </button>
              <button
                type="button"
                className="tbtn surface !h-[24px] !rounded-[6px] !px-2 text-[11.5px]"
                onClick={() =>
                  navigator.clipboard.writeText(current.code).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-[11.5px] leading-[1.45] text-fg-3">
            {current.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      ) : (
        <div className="rounded-[8px] bg-panel px-3 py-3 leading-[1.5] text-fg-2 ring-1 ring-line">{reason}</div>
      )}
    </div>
  );
}

export function ExportDialog() {
  const open = useView((s) => s.exportOpen);
  const set = useView((s) => s.set);
  const [tab, setTab] = useState<Tab>('image');
  const close = () => set({ exportOpen: false });

  return (
    <Dialog open={open} onClose={close} label="Export" className="w-[500px]">
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="text-[13px] font-semibold">Export</span>
          <div className="w-[270px]">
            <Segmented<Tab>
              label="Export type"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'image', label: 'Image' },
                { value: 'animation', label: 'Animation' },
                { value: 'code', label: 'Code' },
              ]}
            />
          </div>
          <span className="flex-1" />
          <IconButton label="Close" small onClick={close}>
            <X size={14} />
          </IconButton>
        </div>
        <div className={cx('min-h-0 overflow-y-auto')}>{tab === 'image' ? <ImageTab /> : tab === 'animation' ? <AnimationTab /> : <CodeTab />}</div>
      </div>
    </Dialog>
  );
}
