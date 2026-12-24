import { defineConfig } from 'vite';
import solid from '@solidjs/vite-plugin';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [solid()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2024',
  },
});
