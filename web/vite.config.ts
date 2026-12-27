import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const STUDIO = 'http://127.0.0.1:4870';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': STUDIO, '/files': STUDIO, '/preview': STUDIO } },
  // three.js is about 670 kB and only loaded when a model is opened.
  build: { chunkSizeWarningLimit: 700 },
});
