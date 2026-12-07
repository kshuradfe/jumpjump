import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps asset paths relative, so the build works at
// https://<user>.github.io/<repo>/ without hard-coding the repo name.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // the three.js chunk alone is ~590 kB minified and can't be split further
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: {
        // three.js in its own long-lived chunk; the game code and the lazily loaded puzzle mode stay small
        codeSplitting: { groups: [{ name: 'three', test: /node_modules[\/]three[\/]/ }] },
      },
    },
  },
});
