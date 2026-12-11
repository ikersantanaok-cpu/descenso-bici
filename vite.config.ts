import { defineConfig } from 'vitest/config';

// base './' hace que el build funcione igual en GitHub Pages (que sirve desde una
// subcarpeta /nombre-del-repo/) y en Netlify (que sirve desde la raíz).
export default defineConfig({
  base: './',
  // Three.js ocupa ~550 KB minificado (~140 KB gzip); es lo esperado.
  build: { chunkSizeWarningLimit: 800 },
  // Generar el Flow con relieve tarda ~2 s en local; el runner de GitHub es bastante más lento.
  test: { testTimeout: 30000, hookTimeout: 60000 },
});
