import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// `vite build --mode site` builds the studio for granients.art/studio, into the website's build
// (run after the website's own build, which empties website/dist). The QA page stays out of it.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  base: mode === 'site' ? '/studio/' : '/',
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  build: {
    ...(mode === 'site' ? { outDir: 'website/dist/studio', emptyOutDir: true } : {}),
    rolldownOptions: {
      input: mode === 'site' ? { main: 'index.html' } : { main: 'index.html', qa: 'qa.html' },
      output: {
        // Style code downloads one category at a time (see src/registry.ts): one chunk per pack
        // folder, with the small manifests left in the main bundle, and Three.js on its own for 3D styles.
        codeSplitting: {
          // A group holds only its own files; shared engine code stays where the app needs it.
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            {
              name(id: string) {
                const m = /[\\/]src[\\/]packs[\\/]([^\\/]+)[\\/]([^\\/]+)\.ts$/.exec(id);
                // Manifests (and the shader starters they import) load with the app.
                return m && m[2] !== 'manifest' && !m[2].startsWith('starters') && m[1] !== 'gradients' ? `pack-${m[1]}` : null;
              },
            },
          ],
        },
      },
    },
  },
  server: { port: 5183, strictPort: true, host: '127.0.0.1' },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'packages/granients/src/**/*.test.ts'] },
}));
