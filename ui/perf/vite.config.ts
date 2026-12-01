// Production build of the long-conversation benchmark page (spec 2026-12-01-perf-long-chat):
//   cd ui && npx vite build --config perf/vite.config.ts && npx vite preview --config perf/vite.config.ts
// then open http://127.0.0.1:4399/?n=4000&runs=5 (results in the console and in window.__bench).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r('.'),
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@shared': r('../../src/shared'), '@core': r('../../src/core') } },
  build: { outDir: r('../dist-perf'), emptyOutDir: true },
  preview: { port: 4399, strictPort: true, host: '127.0.0.1' },
});
