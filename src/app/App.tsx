import { useEffect } from 'react';
import { startPersistence } from '@/state/persistence';
import { usePrefs } from '@/state/prefs';
import { useView } from '@/state/view';
import { cx } from '@/ui/controls';
import { CanvasStage } from './CanvasStage';
import { ExportDialog } from './ExportDialog';
import { Inspector } from './Inspector';
import { Library } from './Library';
import { Timeline } from './Timeline';
import { TopBar, useIsNarrow } from './TopBar';
import { VariationsDialog } from './Variations';
import { useShortcuts } from './shortcuts';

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
        {showLibrary && (
          <div className={cx('h-full', narrow && 'absolute inset-y-0 left-0 z-30 shadow-[8px_0_40px_rgb(0_0_0/0.5)]')}>
            <Library />
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col">
          <CanvasStage />
          {!preview && <Timeline />}
        </main>
        {showInspector && (
          <div className={cx('h-full', narrow && 'absolute inset-y-0 right-0 z-30 max-w-full shadow-[-8px_0_40px_rgb(0_0_0/0.5)]')}>
            <Inspector />
          </div>
        )}
        {narrow && drawer !== 'none' && !preview && (
          <button type="button" aria-label="Close panel" className="absolute inset-0 z-20 bg-black/45" onClick={() => setView({ drawer: 'none' })} />
        )}
      </div>
      <ExportDialog />
      <VariationsDialog />
    </div>
  );
}
