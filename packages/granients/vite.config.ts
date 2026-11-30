import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const here = (p: string) => new URL(p, import.meta.url).pathname;

/** Ships the style catalogue as JSON, and marks the React entry for Next.js's app router. */
function packageExtras(): Plugin {
  return {
    name: 'granients-extras',
    generateBundle(_, bundle) {
      this.emitFile({ type: 'asset', fileName: 'styles.json', source: readFileSync(here('./generated/styles.json'), 'utf8') });
      const entry = bundle['react.js'];
      if (entry && entry.type === 'chunk' && !entry.code.startsWith("'use client'")) entry.code = `'use client';\n${entry.code}`;
    },
  };
}

export default defineConfig({
  root: here('./'),
  plugins: [react(), packageExtras()],
  resolve: { alias: { '@': here('../../src') } },
  publicDir: false,
  build: {
    outDir: here('./dist'),
    emptyOutDir: true,
    minify: true,
    sourcemap: false,
    target: 'es2022',
    lib: {
      entry: { index: here('./src/index.ts'), element: here('./src/element.ts'), react: here('./src/react.tsx'), styles: here('./src/styles.ts') },
      formats: ['es'],
    },
    rolldownOptions: {
      external: ['react', 'react/jsx-runtime', 'react-dom'],
      // Entries keep their exports; extra ones are allowed so style code can be grouped per category.
      preserveEntrySignatures: 'allow-extension',
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        // Style code downloads one category at a time, the first time a style needs it (see src/registry.ts).
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            {
              debugName: 'packs',
              name(id: string) {
                // The shader-playground runtime is used only by the Shaders pack. Kept in the same chunk, the two
                // cannot import each other across chunks (which left the pack running before its runtime existed).
                if (/[\\/]src[\\/]engine[\\/]playground\.ts$/.test(id)) return 'pack-shaders';
                const m = /[\\/]src[\\/]packs[\\/]([^\\/]+)[\\/]([^\\/]+)\.ts$/.exec(id);
                return m && m[2] !== 'manifest' && !m[2].startsWith('starters') && m[1] !== 'gradients' ? `pack-${m[1]}` : null;
              },
            },
          ],
        },
      },
    },
  },
});
