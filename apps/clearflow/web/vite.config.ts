import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'vite';

const WEB_ROOT = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: WEB_ROOT,
  plugins: [solid()],
  worker: {
    format: 'es',
  },
  server: {
    port: 5180,
    proxy: {
      '/api': 'http://127.0.0.1:4310',
    },
  },
  build: {
    target: 'es2024',
    outDir: path.resolve(WEB_ROOT, 'dist'),
    emptyOutDir: true,
  },
});
