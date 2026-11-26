import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { startPersistence } from '@/state/persistence';
import { usePrefs } from '@/state/prefs';
import { useView } from '@/state/view';
import { cx } from '@/ui/controls';
import { usePresence } from '@/ui/Collapse';
import { CanvasStage } from './CanvasStage';
import { ExportDialog } from './ExportDialog';
import { Inspector } from './Inspector';
import { Library } from './Library';
import { Timeline } from './Timeline';
import { TopBar, useIsNarrow } from './TopBar';
import { VariationsDialog } from './Variations';
import { useShortcuts } from './shortcuts';

/**
 * A side panel that slides open and shut. Beside the canvas it widens and narrows (the canvas
 * resizes with it); on narrow screens it is a drawer that slides in over the canvas.
 */
function SidePanel({ open, side, narrow, width, children }: { open: boolean; side: 'left' | 'right'; narrow: boolean; width: number; children: ReactNode }) {
  const { present, shown } = usePresence(open, 260);
  if (!present) return null;
  return (
    <div
      className={cx('side-panel panel-in h-full', narrow ? 'is-drawer' : 'is-docked', side === 'left' ? 'is-left' : 'is-right')}
      data-shown={shown}
      style={{ '--panel-w': `${width}px`, animationDelay: side === 'left' ? '0ms' : '120ms' } as CSSProperties}
    >
      {children}
    </div>
  );
}

function Scrim({ open, onClose }: { open: boolean; onClose(): void }) {
  const { present, shown } = usePresence(open, 260);
  if (!present) return null;
  return <button type="button" aria-label="Close panel" className="scrim absolute inset-0 z-20" data-shown={shown} onClick={onClose} />;
}

export function App() {
  useShortcuts();
  const narrow = useIsNarrow();
  const leftOpen = usePrefs((s) => s.leftOpen);
  const rightOpen = usePrefs((s) => s.rightOpen);
  const preview = useView((s) => s.preview);
  const drawer = useView((s) => s.drawer);
  const setView = useView((s) => s.set);

  useEffect(() => {
    void startPersistence();
  }, []);

  // On narrow screens the side panels slide over the canvas instead of sitting beside it.
  const showLibrary = !preview && (narrow ? drawer === 'library' : leftOpen);
  const showInspector = !preview && (narrow ? drawer === 'inspector' : rightOpen);

  return (
    <div className="flex h-full flex-col">
      {!preview && <TopBar />}
      <div className="relative flex min-h-0 flex-1">
        <SidePanel open={showLibrary} side="left" narrow={narrow} width={272}>
          <Library />
        </SidePanel>
        <main className="app-in flex min-w-0 flex-1 flex-col" style={{ animationDelay: '60ms' }}>
          <CanvasStage />
          {!preview && <Timeline />}
        </main>
        <SidePanel open={showInspector} side="right" narrow={narrow} width={304}>
          <Inspector />
        </SidePanel>
        <Scrim open={narrow && drawer !== 'none' && !preview} onClose={() => setView({ drawer: 'none' })} />
      </div>
      <ExportDialog />
      <VariationsDialog />
    </div>
  );
}
