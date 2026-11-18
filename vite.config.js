import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from 'node:path'

// https://vite.dev/config/
// The app is served by our own server (see server/README.md); the SDK talks to the same origin.
// In dev, `npm run dev` proxies API calls to a local server on port 3000.
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: { '@': path.resolve(process.cwd(), 'src') },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/files': 'http://localhost:3000',
      '/login': 'http://localhost:3000',
      '/ws-user-apps': { target: 'ws://localhost:3000', ws: true },
    },
  },
});
