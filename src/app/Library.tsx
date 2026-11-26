import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Atom,
  Blend,
  BookmarkPlus,
  Box,
  Brush,
  ChevronsDownUp,
  Code,
  Disc3,
  Droplets,
  Eye,
  Leaf,
  ListCollapse,
  LoaderCircle,
  MousePointerClick,
  Palette,
  Pencil,
  Plus,
  Search,
  Shapes,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Type,
  WavesHorizontal,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { CATEGORIES } from '@/catalog/spec';
import type { Fidelity } from '@/engine/types';
import { COVERAGE, LIBRARY, type LibraryItem } from '@/registry';
import { applyEntry } from '@/state/actions';
import { usePrefs } from '@/state/prefs';
import { applyPreset, deletePreset, renamePreset, usePresets, type UserPreset } from '@/state/presets';
import { useStudio } from '@/state/store';
import { useView } from '@/state/view';
import { IconButton, Segmented, cx } from '@/ui/controls';
import { Chevron, Collapse } from '@/ui/Collapse';
import { cachedThumbnail, thumbnail } from './thumbnails';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  gradients: Blend,
  liquid: Droplets,
  generative: Sparkles,
  particles: Atom,
  geometry: Shapes,
  textures: Brush,
  optical: Eye,
  futuristic: Box,
  light: Sun,
  waves: WavesHorizontal,
  retro: Disc3,
  type: Type,
  glitch: Zap,
  nature: Leaf,
  shaders: Code,
  motion: MousePointerClick,
  directions: Palette,
};

const FIDELITY_LABEL: Record<Fidelity, string> = { native: 'Native', variant: 'Variant', approximation: 'Approx.' };

function fidelityTitle(item: LibraryItem): string {
  const e = item.entry;
  if (e.fidelity === 'native') return 'Native: has its own renderer.';
  if (e.fidelity === 'variant') return `Variant of ${e.variantOf ?? 'another style'}: the same renderer with its own settings.`;
  return `Approximation: ${e.note ?? 'a simplified version of the real technique.'}`;
}

/** A real render of the entry. Starts rendering only when the card scrolls into view. */
function Thumb({ id, name }: { id: string; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(() => cachedThumbnail(id));
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (url || !ref.current) return;
    let alive = true;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        void thumbnail(id).then((u) => alive && setUrl(u));
      },
      { rootMargin: '120px' },
    );
    io.observe(ref.current);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [id, url]);

  return (
    <div ref={ref} className={cx('thumb relative aspect-[16/10] w-full overflow-hidden rounded-[7px] bg-raised ring-1 ring-line', !loaded && 'is-loading')}>
      {url && <img src={url} alt="" aria-label={name} draggable={false} onLoad={() => setLoaded(true)} className="thumb-img size-full object-cover" data-loaded={loaded} />}
    </div>
  );
}

function Card({ item, active, index }: { item: LibraryItem; active: boolean; index: number }) {
  const favorite = usePrefs((s) => s.favorites.includes(item.id));
  const toggleFavorite = usePrefs((s) => s.toggleFavorite);
  const loading = useView((s) => s.loadingEntry === item.id);
  const role = item.entry.role;
  const isEffect = role === 'effect';
  const hint =
    role === 'effect'
      ? 'Click to add on top of your layers.'
      : role === 'behaviour'
        ? 'Click to give the selected layer this motion.'
        : role === 'direction'
          ? 'Click to build this composition in place of your layers (undo with ⌘Z).'
          : 'Click to use for the selected layer.';

  return (
    <div className="card group relative" style={{ '--i': index } as React.CSSProperties}>
      <button
        type="button"
        className={cx('card-button block w-full rounded-[9px] p-[3px] text-left', active && 'is-active')}
        title={`${item.entry.description}\n\n${hint}`}
        onClick={() => applyEntry(item.entry, 'replace')}
      >
        <div className="card-frame relative rounded-[8px]">
          <Thumb id={item.id} name={item.name} />
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center rounded-[7px] bg-black/45" role="status" aria-label={`Loading ${item.name}`}>
              <LoaderCircle size={18} className="animate-spin text-white" />
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 px-[3px] pb-[2px] pt-[5px]">
          <span className="min-w-0 flex-1 truncate text-[11.5px] text-fg">{item.name}</span>
          <span className={cx('badge', item.entry.fidelity)} title={fidelityTitle(item)}>
            {FIDELITY_LABEL[item.entry.fidelity]}
          </span>
        </div>
      </button>
      <div className="card-actions absolute right-[7px] top-[7px] flex gap-1">
        <IconButton label={favorite ? 'Unstar' : 'Star this style'} small className="!bg-black/55 backdrop-blur" on={favorite} onClick={() => toggleFavorite(item.id)}>
          <Star size={12} fill={favorite ? 'currentColor' : 'none'} />
        </IconButton>
        {!isEffect && role !== 'behaviour' && (
          <IconButton label={role === 'direction' ? 'Add these layers on top' : 'Add as a new layer'} small className="!bg-black/55 backdrop-blur" onClick={() => applyEntry(item.entry, 'add')}>
            <Plus size={13} />
          </IconButton>
        )}
      </div>
      {favorite && (
        <Star size={11} fill="currentColor" className="pointer-events-none absolute left-[9px] top-[9px] text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.8)] group-hover:hidden" />
      )}
    </div>
  );
}

function PresetCard({ preset }: { preset: UserPreset }) {
  const [renaming, setRenaming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const layers = preset.layers.length;
  const use = (mode: 'replace' | 'add') => void applyPreset(preset, mode).then(setNote, (e) => setNote(e instanceof Error ? e.message : String(e)));

  return (
    <div className="group relative">
      <button
        type="button"
        className="block w-full rounded-[9px] p-[3px] text-left transition-colors hover:bg-hover"
        title={preset.kind === 'layer' ? 'Click to use for the selected layer.' : 'Click to replace every layer with this composition.'}
        onClick={() => use('replace')}
      >
        <div className="aspect-[16/10] w-full overflow-hidden rounded-[7px] bg-raised ring-1 ring-line">
          {preset.url && <img src={preset.url} alt="" draggable={false} className="size-full object-cover" />}
        </div>
        <div className="flex items-center gap-1 px-[3px] pb-[2px] pt-[5px]">
          {renaming ? (
            <input
              aria-label="Preset name"
              className="field !h-[20px] min-w-0 flex-1 !px-1 text-[11.5px]"
              defaultValue={preset.name}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => {
                setRenaming(false);
                void renamePreset(preset.id, e.currentTarget.value);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') setRenaming(false);
              }}
            />
          ) : (
            <span className="min-w-0 flex-1 truncate text-[11.5px] text-fg">{preset.name}</span>
          )}
          <span className="badge" title={preset.kind === 'layer' ? 'One layer' : `A composition of ${layers} layer${layers === 1 ? '' : 's'}`}>
            {preset.kind === 'layer' ? 'Layer' : `${layers} layer${layers === 1 ? '' : 's'}`}
          </span>
        </div>
      </button>
      {note && (
        <div className="px-1 pb-1 text-[10.5px] leading-snug text-danger" role="status">
          {note}
        </div>
      )}
      <div className="absolute right-[7px] top-[7px] flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        <IconButton label="Rename" small className="!bg-black/55 backdrop-blur" onClick={() => setRenaming(true)}>
          <Pencil size={12} />
        </IconButton>
        <IconButton
          label="Delete preset"
          small
          className="!bg-black/55 backdrop-blur"
          onClick={() => {
            if (confirm(`Delete the preset “${preset.name}”? This cannot be undone.`)) void deletePreset(preset.id);
          }}
        >
          <Trash2 size={12} />
        </IconButton>
        <IconButton label={preset.kind === 'layer' ? 'Add as a new layer' : 'Add these layers on top'} small className="!bg-black/55 backdrop-blur" onClick={() => use('add')}>
          <Plus size={13} />
        </IconButton>
      </div>
    </div>
  );
}

function MinePanel({ query }: { query: string }) {
  const presets = usePresets((s) => s.presets);
  const loaded = usePresets((s) => s.loaded);
  const error = usePresets((s) => s.error);
  const q = query.trim().toLowerCase();
  const shown = presets.filter((p) => !q || p.name.toLowerCase().includes(q));
  const groups = [
    { key: 'composition', title: 'Compositions', items: shown.filter((p) => p.kind === 'composition') },
    { key: 'layer', title: 'Layers', items: shown.filter((p) => p.kind === 'layer') },
  ].filter((g) => g.items.length);

  if (error) return <div className="px-2 py-8 text-center text-danger">{error}</div>;
  if (!loaded) return null;
  if (presets.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-fg-3">
        <BookmarkPlus size={18} />
        <span>Save a layer or a whole composition with the bookmark button above the layer list. Your presets are kept on this device.</span>
      </div>
    );
  if (groups.length === 0) return <div className="px-2 py-8 text-center text-fg-3">No preset matches “{query.trim()}”.</div>;
  return (
    <>
      {groups.map((g) => (
        <section key={g.key} className="pt-1">
          <div className="flex h-[28px] items-center px-1">
            <span className="section-title flex-1 !text-fg-2">{g.title}</span>
            <span className="text-[10.5px] tabular-nums text-fg-3">{g.items.length}</span>
          </div>
          <div className="grid grid-cols-2 gap-x-1 gap-y-1.5 pb-2 pt-1">
            {g.items.map((p) => (
              <PresetCard key={p.id} preset={p} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

type Filter = 'all' | 'favorites' | 'recent' | 'mine';

export function Library() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const favorites = usePrefs((s) => s.favorites);
  const recents = usePrefs((s) => s.recents);
  const openCategories = usePrefs((s) => s.openCategories);
  const oneAtATime = usePrefs((s) => s.oneAtATime);
  const setPrefs = usePrefs((s) => s.set);
  const list = useRef<HTMLDivElement>(null);
  const activeEntry = useStudio((s) => s.project.layers.find((l) => l.id === s.selectedId)?.entryId ?? null);
  const loadError = useView((s) => s.loadError);
  const setView = useView((s) => s.set);

  useEffect(() => {
    if (filter === 'mine' && !usePresets.getState().loaded) void usePresets.getState().refresh();
  }, [filter]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (item: LibraryItem) =>
      !q || item.name.toLowerCase().includes(q) || item.entry.description.toLowerCase().includes(q) || (item.entry.variantOf ?? '').toLowerCase().includes(q);
    let pool = LIBRARY.filter(matches);
    if (filter === 'mine') return [];
    if (filter === 'favorites') pool = pool.filter((i) => favorites.includes(i.id));
    if (filter === 'recent') {
      pool = recents.flatMap((id) => pool.filter((i) => i.id === id));
      return pool.length ? [{ key: 'recent', title: 'Recently used', total: pool.length, items: pool }] : [];
    }
    return CATEGORIES.map((cat) => ({
      key: cat.key,
      title: cat.title,
      total: cat.items.length,
      items: pool.filter((i) => i.category === cat.key),
    })).filter((g) => g.items.length > 0);
  }, [query, filter, favorites, recents]);

  const empty =
    filter === 'favorites' && favorites.length === 0
      ? 'Star a style to keep it here.'
      : filter === 'recent' && recents.length === 0
        ? 'Styles you use will appear here.'
        : `No built style matches “${query.trim()}”.`;

  return (
    <aside aria-label="Style library" className="flex h-full w-[272px] flex-none flex-col border-r border-line bg-panel">
      <div className="flex flex-col gap-2 p-2.5 pb-2">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-fg-3" />
          <input
            id="library-search"
            aria-label="Search styles"
            placeholder="Search styles"
            className="field !h-[28px] !pl-7 !pr-7 placeholder:text-fg-3"
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                setQuery('');
                e.currentTarget.blur();
              }
            }}
          />
          {query && (
            <IconButton label="Clear search" small className="absolute right-[3px] top-[3px]" onClick={() => setQuery('')}>
              <X size={12} />
            </IconButton>
          )}
        </div>
        <Segmented<Filter>
          label="Show"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'favorites', label: 'Starred' },
            { value: 'recent', label: 'Recent' },
            { value: 'mine', label: 'Mine', title: 'Presets you saved' },
          ]}
        />
      </div>

      {filter === 'all' && !query.trim() && (
        <div className="flex h-[26px] flex-none items-center gap-0.5 px-3 pb-1">
          <span className="section-title flex-1">Categories</span>
          <IconButton
            label={oneAtATime ? 'One category open at a time (click to allow several)' : 'Several categories can be open (click for one at a time)'}
            small
            on={oneAtATime}
            onClick={() => setPrefs({ oneAtATime: !oneAtATime, openCategories: !oneAtATime ? openCategories.slice(-1) : openCategories })}
          >
            <ListCollapse size={13} />
          </IconButton>
          <IconButton label="Close every category" small disabled={openCategories.length === 0} onClick={() => setPrefs({ openCategories: [] })}>
            <ChevronsDownUp size={13} />
          </IconButton>
        </div>
      )}

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {filter === 'mine' && <MinePanel query={query} />}
        {filter !== 'mine' && groups.length === 0 && <div className="px-2 py-8 text-center text-fg-3">{empty}</div>}
        {filter !== 'mine' &&
          groups.map((g) => {
            // Search results and the short Starred and Recent lists are always shown open.
            const foldable = filter === 'all' && !query.trim();
            const open = !foldable || openCategories.includes(g.key);
            const Icon = CATEGORY_ICONS[g.key];
            const toggle = (header: HTMLElement) => {
              const { openCategories: now, oneAtATime: single } = usePrefs.getState();
              const opening = !now.includes(g.key);
              setPrefs({ openCategories: opening ? (single ? [g.key] : [...now, g.key]) : now.filter((k) => k !== g.key) });
              // Once the others have folded away, bring the opened category's heading to the top.
              if (opening && single)
                setTimeout(() => {
                  const box = list.current;
                  if (!box) return;
                  const top = header.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 4;
                  box.scrollTo({ top, behavior: 'smooth' });
                }, 300);
            };
            return (
              <section key={g.key} className="pt-0.5">
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`${g.title}, ${g.key === 'recent' || !foldable ? g.items.length : g.total} styles`}
                  disabled={!foldable}
                  className="category-head group/head flex h-[32px] w-full items-center gap-2 rounded-[7px] px-1.5 text-left"
                  onClick={(e) => toggle(e.currentTarget)}
                >
                  {Icon ? (
                    <span className={cx('category-icon flex size-[22px] flex-none items-center justify-center rounded-[6px]', open && foldable && 'is-open')}>
                      <Icon size={13} strokeWidth={1.9} />
                    </span>
                  ) : null}
                  <span className={cx('min-w-0 flex-1 truncate text-[12px] font-medium transition-colors', open && foldable ? 'text-fg' : 'text-fg-2 group-hover/head:text-fg')}>{g.title}</span>
                  <span className="text-[10.5px] tabular-nums text-fg-3" title={`${g.items.length} shown of ${g.total} in the full library`}>
                    {g.key === 'recent' || !foldable ? g.items.length : g.total}
                  </span>
                  {foldable && <Chevron open={open} />}
                </button>
                <Collapse open={open}>
                  <div className="grid grid-cols-2 gap-x-1 gap-y-1.5 pb-2.5 pt-1">
                    {g.items.map((item, i) => (
                      <Card key={item.id} item={item} index={i} active={item.id === activeEntry} />
                    ))}
                  </div>
                </Collapse>
              </section>
            );
          })}
      </div>

      {loadError && (
        <div role="alert" className="flex flex-none items-start gap-2 border-t border-line px-3 py-2 text-[11.5px] leading-snug text-danger">
          <span className="min-w-0 flex-1">{loadError} Check your connection and try again.</span>
          <IconButton label="Dismiss" small onClick={() => setView({ loadError: null })}>
            <X size={12} />
          </IconButton>
        </div>
      )}
      <div className="flex-none border-t border-line px-3 py-2" title="Styles are added pack by pack. Only finished, tested styles are listed.">
        <div className="flex items-center justify-between text-[11px] text-fg-3">
          <span>
            <span className="tabular-nums text-fg-2">{COVERAGE.built}</span> of {COVERAGE.total} styles built
          </span>
          <span className="tabular-nums">{Math.round((COVERAGE.built / COVERAGE.total) * 100)}%</span>
        </div>
        <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-active">
          <div className="h-full rounded-full bg-fg-3" style={{ width: `${(COVERAGE.built / COVERAGE.total) * 100}%` }} />
        </div>
      </div>
    </aside>
  );
}
