import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Check,
  ChevronDown,
  CircleAlert,
  CopyPlus,
  Dices,
  Download,
  FileDown,
  FileUp,
  LayoutGrid,
  FilePlus,
  LoaderCircle,
  MonitorPlay,
  PanelLeft,
  PanelRight,
  Redo2,
  Save,
  Settings,
  Trash2,
  Undo2,
} from 'lucide-react';
import { RANDOM_SCOPES } from '@/engine/randomize';
import { randomize, renameProject } from '@/state/actions';
import { createProject, deleteProject, duplicateProject, importProjectFile, listProjects, openProject, projectFile, saveNow, type ProjectSummary } from '@/state/persistence';
import { download, fileSlug } from '@/export/still';
import { QUALITY, usePrefs, type Quality } from '@/state/prefs';
import { useStudio } from '@/state/store';
import { useView } from '@/state/view';
import { IconButton, MenuItem, MenuLabel, MenuSeparator, Popover, Segmented, Toggle, usePopover, cx } from '@/ui/controls';
import { SHORTCUTS } from './shortcuts';
import { stage } from './stage';

export function useIsNarrow() {
  const query = '(max-width: 920px)';
  return useSyncExternalStore(
    (fn) => {
      const mq = matchMedia(query);
      mq.addEventListener('change', fn);
      return () => mq.removeEventListener('change', fn);
    },
    () => matchMedia(query).matches,
  );
}

/** The mark: a "G" drawn as an open orbit with a spark where the loop opens. Same drawing as public/favicon.svg. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo-mark flex-none">
      <defs>
        <linearGradient id="logo-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#22222d" />
          <stop offset="1" stopColor="#0c0c12" />
        </linearGradient>
        <linearGradient id="logo-ring" x1="13.5" y1="13.5" x2="50.5" y2="50.5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7ee8ff" />
          <stop offset=".36" stopColor="#8f7cff" />
          <stop offset=".68" stopColor="#ff5fb0" />
          <stop offset="1" stopColor="#ffb26b" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#logo-tile)" />
      <rect x=".5" y=".5" width="63" height="63" rx="13.5" fill="none" stroke="#fff" strokeOpacity=".09" />
      <path className="logo-ring" d="M45.31 19.15 A18.5 18.5 0 1 0 50.43 33.61 L34.50 33.61" fill="none" stroke="url(#logo-ring)" strokeWidth="11.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="logo-spark" cx="52.11" cy="12.89" r="3.8" fill="#fff" />
    </svg>
  );
}

function ProjectMenu() {
  const name = useStudio((s) => s.project.name);
  const id = useStudio((s) => s.project.id);
  const pop = usePopover();
  const file = useRef<HTMLInputElement>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [text, setText] = useState(name);

  useEffect(() => setText(name), [name]);
  useEffect(() => {
    if (pop.open) listProjects().then(setProjects, () => setProjects([]));
  }, [pop.open, id]);

  const others = projects.filter((p) => p.id !== id);

  return (
    <div className="flex min-w-0 items-center">
      <input
        aria-label="Project name"
        className="field !h-[26px] !w-[150px] min-w-[56px] !bg-transparent font-medium max-[640px]:!w-[96px]"
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.currentTarget.value)}
        onBlur={() => renameProject(text.trim() || 'Untitled')}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setText(name);
            e.currentTarget.blur();
          }
        }}
      />
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!f) return;
          pop.close();
          importProjectFile(f).then(
            (warning) => warning && alert(`Opened “${f.name}”. ${warning}`),
            (err) => alert(err instanceof Error ? err.message : String(err)),
          );
        }}
      />
      <IconButton ref={pop.anchor} label="Projects" small on={pop.open} onClick={pop.toggle}>
        <ChevronDown size={13} />
      </IconButton>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} label="Projects" menu className="w-[260px]">
        <MenuItem
          icon={<FilePlus size={14} />}
          onClick={() => {
            pop.close();
            void createProject();
          }}
        >
          New project
        </MenuItem>
        <MenuItem
          icon={<CopyPlus size={14} />}
          onClick={() => {
            pop.close();
            void duplicateProject();
          }}
        >
          Duplicate this project
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={<FileDown size={14} />}
          hint=".json"
          onClick={() => {
            pop.close();
            const project = useStudio.getState().project;
            download(projectFile(project), `${fileSlug(project.name)}.studio.json`);
          }}
        >
          Save project file
        </MenuItem>
        <MenuItem icon={<FileUp size={14} />} onClick={() => file.current?.click()}>
          Open project file…
        </MenuItem>
        <MenuSeparator />
        <MenuLabel>Recent projects</MenuLabel>
        {others.length === 0 && <div className="px-2 pb-1.5 text-fg-3">No other projects yet.</div>}
        {others.slice(0, 12).map((p) => (
          <div key={p.id} className="group flex items-center">
            <MenuItem
              hint={new Date(p.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              onClick={() => {
                pop.close();
                void saveNow().then(() => openProject(p.id));
              }}
            >
              {p.name}
            </MenuItem>
            <IconButton
              label={`Delete “${p.name}”`}
              small
              className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
              onClick={() => {
                if (confirm(`Delete “${p.name}”? This cannot be undone.`)) void deleteProject(p.id).then(() => listProjects().then(setProjects));
              }}
            >
              <Trash2 size={12} />
            </IconButton>
          </div>
        ))}
      </Popover>
    </div>
  );
}

function SaveButton() {
  const status = useStudio((s) => s.saveStatus);
  const error = useStudio((s) => s.saveError);
  const label =
    status === 'saved' ? 'Saved on this device' : status === 'saving' ? 'Saving…' : status === 'error' ? `Could not save: ${error ?? 'unknown error'}` : 'Save now (⌘S)';
  return (
    <IconButton label={label} onClick={() => void saveNow()} className={cx('max-[480px]:hidden', status === 'error' && '!text-danger')}>
      {status === 'saved' ? <Check key="saved" size={15} className="icon-pop" /> : status === 'saving' ? <LoaderCircle size={15} className="animate-spin" /> : status === 'error' ? <CircleAlert key="error" size={15} className="icon-pop" /> : <Save size={15} />}
    </IconButton>
  );
}

function RandomizeButton() {
  const pop = usePopover();
  const setView = useView((s) => s.set);
  const [everyLayer, setEveryLayer] = useState(false);
  // Each roll gives the dice a fresh key, so the tumble animation plays again.
  const [rolls, setRolls] = useState(0);
  return (
    <div className="flex items-center">
      <button
        type="button"
        className="tbtn !rounded-r-none !pr-2"
        title="Randomise the selected layer (R)"
        onClick={() => {
          setRolls((n) => n + 1);
          randomize('all', everyLayer);
        }}
      >
        <Dices key={rolls} size={15} className={rolls ? 'dice-roll' : undefined} />
        <span className="max-[1080px]:hidden">Randomise</span>
      </button>
      <IconButton ref={pop.anchor} label="Randomise options" on={pop.open} onClick={pop.toggle} className="!w-[20px] !rounded-l-none">
        <ChevronDown size={12} />
      </IconButton>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} placement="bottom-end" label="Randomise" menu className="w-[250px]">
        <MenuLabel>Randomise</MenuLabel>
        {RANDOM_SCOPES.map((s) => (
          <MenuItem key={s.value} onClick={() => randomize(s.value, everyLayer)}>
            <span className="flex flex-col">
              <span>{s.label}</span>
              <span className="text-[11px] text-fg-3">{s.hint}</span>
            </span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem
          icon={<LayoutGrid size={14} />}
          hint={<span className="kbd">V</span>}
          onClick={() => {
            pop.close();
            setView({ variationsOpen: true });
          }}
        >
          Show variations to choose from
        </MenuItem>
        <MenuSeparator />
        <div className="flex items-center gap-2 px-2 py-1">
          <span className="flex-1 text-fg-2">Every layer, not just the selected one</span>
          <Toggle label="Randomise every layer" checked={everyLayer} onChange={setEveryLayer} />
        </div>
        <div className="px-2 pb-1 pt-0.5 text-[11px] leading-snug text-fg-3">Locked properties and locked layers are left alone.</div>
      </Popover>
    </div>
  );
}

function SettingsMenu() {
  const pop = usePopover();
  const quality = usePrefs((s) => s.quality);
  useSyncExternalStore(stage.subscribe, stage.getVersion);
  const showGrid = usePrefs((s) => s.showGrid);
  const idlePause = usePrefs((s) => s.idlePause);
  const showSafeArea = usePrefs((s) => s.showSafeArea);
  const set = usePrefs((s) => s.set);
  return (
    <>
      <IconButton ref={pop.anchor} label="Settings" on={pop.open} onClick={pop.toggle}>
        <Settings size={15} />
      </IconButton>
      <Popover open={pop.open} onClose={pop.close} anchor={pop.anchor} placement="bottom-end" label="Settings" className="w-[304px] !p-3">
        <div className="section-title pb-2">Preview quality</div>
        <Segmented<Quality>
          label="Preview quality"
          value={quality}
          options={(Object.keys(QUALITY) as Quality[]).map((q) => ({ value: q, label: QUALITY[q].label, title: QUALITY[q].note }))}
          onChange={(q) => set({ quality: q })}
        />
        <div className="pt-1.5 text-[11px] leading-snug text-fg-3">
          {QUALITY[quality].note}
          {quality === 'auto' && (
            <span className="text-fg-2">
              {' '}
              Now {Math.round(stage.autoScale * 100)}% sharpness, up to {stage.fpsCap} fps.
            </span>
          )} Exports always render at full quality.
        </div>

        <label className="mt-2.5 flex min-h-[26px] items-center justify-between gap-3 text-fg-2">
          <span>
            Pause when idle
            <span className="block text-[11px] leading-snug text-fg-3">Stops playback after 5 minutes without input, to save power.</span>
          </span>
          <Toggle label="Pause when idle" checked={idlePause} onChange={(v) => set({ idlePause: v })} />
        </label>

        <div className="section-title pb-1.5 pt-4">Guides</div>
        <label className="flex h-[26px] items-center justify-between text-fg-2">
          Composition grid
          <Toggle label="Composition grid" checked={showGrid} onChange={(v) => set({ showGrid: v })} />
        </label>
        <label className="flex h-[26px] items-center justify-between text-fg-2">
          Safe areas
          <Toggle label="Safe areas" checked={showSafeArea} onChange={(v) => set({ showSafeArea: v })} />
        </label>

        <div className="section-title pb-1.5 pt-4">Keyboard</div>
        <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="contents">
              <span className="kbd justify-self-start whitespace-pre">{s.keys}</span>
              <span className="text-fg-2">{s.action}</span>
            </div>
          ))}
        </div>
      </Popover>
    </>
  );
}

export function TopBar() {
  const canUndo = useStudio((s) => s.past.length > 0);
  const canRedo = useStudio((s) => s.future.length > 0);
  const undo = useStudio((s) => s.undo);
  const redo = useStudio((s) => s.redo);
  const narrow = useIsNarrow();
  const leftOpen = usePrefs((s) => s.leftOpen);
  const rightOpen = usePrefs((s) => s.rightOpen);
  const setPrefs = usePrefs((s) => s.set);
  const drawer = useView((s) => s.drawer);
  const setView = useView((s) => s.set);

  return (
    <header className="app-in flex h-[44px] flex-none items-center gap-1 overflow-hidden border-b border-line bg-panel px-2 max-[480px]:gap-0.5 max-[480px]:px-1.5">
      <IconButton
        label={narrow ? 'Style library' : leftOpen ? 'Hide the library' : 'Show the library'}
        on={narrow ? drawer === 'library' : leftOpen}
        onClick={() => (narrow ? setView({ drawer: drawer === 'library' ? 'none' : 'library' }) : setPrefs({ leftOpen: !leftOpen }))}
      >
        <PanelLeft size={15} />
      </IconButton>
      <div className="logo-hover flex items-center gap-2 pl-1 pr-2 max-[480px]:hidden">
        <Logo />
        <span className="text-[12.5px] font-semibold tracking-[-0.01em] max-[1180px]:hidden">Generative Studio</span>
      </div>
      <div className="mx-1 h-4 w-px bg-line-2 max-[1180px]:hidden" />
      <ProjectMenu />

      <div className="ml-1 flex items-center">
        <IconButton label="Undo (⌘Z)" disabled={!canUndo} onClick={undo}>
          <Undo2 size={15} />
        </IconButton>
        <IconButton label="Redo (⇧⌘Z)" disabled={!canRedo} onClick={redo} className="max-[400px]:hidden">
          <Redo2 size={15} />
        </IconButton>
        <SaveButton />
      </div>

      <span className="flex-1" />

      <RandomizeButton />
      <button type="button" className="tbtn max-[480px]:hidden" title="Preview without the interface (P)" onClick={() => setView({ preview: true })}>
        <MonitorPlay size={15} />
        <span className="max-[1080px]:hidden">Preview</span>
      </button>
      <button type="button" className="tbtn primary ml-1" title="Export (⌘E)" onClick={() => setView({ exportOpen: true })}>
        <Download size={14} />
        <span className="max-[420px]:hidden">Export</span>
      </button>
      <SettingsMenu />
      <IconButton
        label={narrow ? 'Layers and properties' : rightOpen ? 'Hide the inspector' : 'Show the inspector'}
        on={narrow ? drawer === 'inspector' : rightOpen}
        onClick={() => (narrow ? setView({ drawer: drawer === 'inspector' ? 'none' : 'inspector' }) : setPrefs({ rightOpen: !rightOpen }))}
      >
        <PanelRight size={15} />
      </IconButton>
    </header>
  );
}
