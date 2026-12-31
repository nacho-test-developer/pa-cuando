import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig, type Plugin } from 'vite';

// Rutas relativas a sw.js, para que funcionen también bajo una subcarpeta.
const STATIC_FILES = [
  './',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/favicon.png',
];

/** Genera sw.js con la lista de archivos de esta compilación. */
function serviceWorker(): Plugin {
  return {
    name: 'pa-cuando-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle)
        // Solo woff2 de las fuentes: es el formato que usan los navegadores actuales.
        .filter((name) => /\.(js|css|woff2)$/.test(name))
        .sort();
      const files = [...STATIC_FILES, ...assets];
      const template = readFileSync(new URL('./sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256')
        .update(template + files.join())
        .digest('hex')
        .slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__VERSION__', version)
          .replace('self.__PRECACHE__', JSON.stringify(files)),
      });
    },
  };
}

export default defineConfig({
  // GitHub Pages publica bajo /<repositorio>/.
  base: `${(process.env.BASE_PATH ?? '').replace(/\/$/, '')}/`,
  plugins: [svelte(), serviceWorker()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
  build: { chunkSizeWarningLimit: 1000 },
});
