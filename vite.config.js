import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  // GitHub Pages serves a project site from /overtime/, so the build has to be
  // rooted there; the dev server keeps serving from /.
  base: command === 'build' ? '/overtime/' : '/',
  server: { host: true, port: 5173 },
  build: { target: 'es2022', sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
}));
