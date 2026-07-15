import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base so the built assets resolve correctly whether this is
  // served from a domain root (Vercel/Netlify) or a subpath like
  // username.github.io/repo-name (GitHub Pages).
  base: './',
});
