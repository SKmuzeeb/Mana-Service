import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { splash } from './brand/splash';

const api = 'http://localhost:4000';
export default defineConfig({
  // Deployed copies share one address, see ONE_ADDRESS in the API.
  base: process.env.ONE_ADDRESS ? '/admin/' : '/',
  plugins: [react(), tailwindcss(), splash('/', true)],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5173, strictPort: true, proxy: { '/api': api, '/uploads': api } },
  build: { chunkSizeWarningLimit: 700 },
});
