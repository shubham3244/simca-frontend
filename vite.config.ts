/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Backend URL the dev proxy forwards /api/v1/* to. Defaults to the standard
// local BE; override via VITE_DEV_BE_URL if your BE runs elsewhere.
const BE_URL = process.env.VITE_DEV_BE_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Proxy API calls to the BE so the FE can use relative paths
    // (`VITE_API_BASE_URL=/api/v1`). This is what lets a single ngrok
    // tunnel of the FE work for the whole app: cookies stay first-party
    // and there's no CORS dance.
    proxy: {
      '/api': {
        target: BE_URL,
        changeOrigin: true,
        cookieDomainRewrite: '',
      },
    },
    // Allow ngrok hosts ("*.ngrok-free.app", "*.ngrok.io") to hit the
    // dev server without Vite rejecting the Host header.
    allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.io', '.ngrok.app', '.ngrok.dev'],
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    css: false,
  },
});
