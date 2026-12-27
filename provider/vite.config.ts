import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { splash } from '../web/brand/splash';

const api = 'http://localhost:4000';
const dir = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  // Deployed copies share one address, see ONE_ADDRESS in the API.
  base: process.env.ONE_ADDRESS ? '/work/' : '/',
  plugins: [react(), tailwindcss(), splash(undefined, true)],
  // `@` is the shared design system and helpers in ../web. `~` is this site.
  resolve: { alias: { '@': dir('../web/src'), '~': dir('./src') }, dedupe: ['react', 'react-dom', 'react-router', '@tanstack/react-query'] },
  server: { port: 5175, strictPort: true, proxy: { '/api': api, '/uploads': api } },
  build: { chunkSizeWarningLimit: 700 },
});
