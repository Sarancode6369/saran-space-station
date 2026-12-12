import { defineConfig } from 'vite';

// base './' keeps asset URLs relative so the build works on Vercel,
// GitHub Pages (project sites) and any static host without extra config.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } }
    }
  },
  server: { host: true, port: 5173 }
});
