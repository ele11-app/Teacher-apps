import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  // MathJax asks for its version this way (else it looks for Node's require).
  define: { PACKAGE_VERSION: JSON.stringify('3.2.2') },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: ['chrome87', 'edge88', 'firefox78', 'safari14'],
    chunkSizeWarningLimit: 4000,
  },
});
