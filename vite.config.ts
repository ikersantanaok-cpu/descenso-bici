import { defineConfig } from 'vite';

// base './' hace que el build funcione igual en GitHub Pages (que sirve desde una
// subcarpeta /nombre-del-repo/) y en Netlify (que sirve desde la raíz).
export default defineConfig({
  base: './',
  // Three.js ocupa ~550 KB minificado (~140 KB gzip); es lo esperado.
  build: { chunkSizeWarningLimit: 800 },
});
