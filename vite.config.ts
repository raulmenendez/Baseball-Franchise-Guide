import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from any folder (GitHub Pages, local file server, etc.)
export default defineConfig({
  base: './',
  plugins: [react()],
});
