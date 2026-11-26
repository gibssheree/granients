import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  build: {
    rolldownOptions: {
      input: { main: 'index.html', qa: 'qa.html' },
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
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
