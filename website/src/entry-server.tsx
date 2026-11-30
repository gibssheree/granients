import { renderToString } from 'react-dom/server';
import { App } from './App';
import { preloadAll } from './pages/routes';

/**
 * Renders one page to HTML at build time (see staticPages in vite.config.ts), so search engines and
 * link previews get the real content, headings and links without running any JavaScript.
 */
export async function render(url: string): Promise<string> {
  await preloadAll();
  return renderToString(<App url={url} />);
}
