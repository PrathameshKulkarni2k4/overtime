import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// The HUD build stamp reads the version from package.json and the time of this build.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const builtAt = new Date().toISOString();

export default defineConfig(({ command }) => ({
  // GitHub Pages serves a project site from /overtime/, so the build has to be
  // rooted there; the dev server keeps serving from /.
  base: command === 'build' ? '/overtime/' : '/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(builtAt),
  },
  server: { host: true, port: 5173 },
  build: { target: 'es2022', sourcemap: false },
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
}));
