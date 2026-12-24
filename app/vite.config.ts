import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build production ra ../app-dist, đường dẫn tương đối để chạy dưới GitHub Pages /<repo>/
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../app-dist',
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
  },
});
