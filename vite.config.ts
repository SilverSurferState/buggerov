import { defineConfig } from 'vite';
import { resolve } from 'path';
import dts from 'vite-plugin-dts';
import cssInjectedByJsPlugin from 'vite-plugin-css-injected-by-js';

export default defineConfig(({ mode }) => {
  const isDemo = mode === 'demo';

  if (isDemo) {
    return {
      root: 'demo',
      build: {
        outDir: '../dist-demo',
        emptyOutDir: true,
      },
      server: {
        port: 3000,
        open: true,
      }
    };
  }

  return {
    plugins: [
      dts({
        insertTypesEntry: true,
        include: ['src'],
      }),
      cssInjectedByJsPlugin(),
    ],
    build: {
      lib: {
        entry: resolve(__dirname, 'src/index.ts'),
        name: 'Buggerov',
        formats: ['es', 'umd'],
        fileName: (format) => `buggerov.${format === 'es' ? 'js' : 'umd.cjs'}`,
      },
      rollupOptions: {
        // Keep it self-contained for easy consumption.
        // We will code-split html2canvas using dynamic imports.
      },
      sourcemap: true,
      minify: 'esbuild',
    },
  };
});
