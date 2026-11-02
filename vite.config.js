import base44 from "@base44/vite-plugin"
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import path from 'node:path'

// https://vite.dev/config/
// VITE_SELF_HOSTED=true builds the app for the self-hosted server (see server/README.md):
// no Base44 platform plugin, and the SDK talks to the same origin the app is served from.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const selfHosted = env.VITE_SELF_HOSTED === 'true';
  return {
    logLevel: 'error', // Suppress warnings, only show errors
    plugins: selfHosted
      ? [react()]
      : [
          base44({
            // Support for legacy code that imports the base44 SDK with @/integrations, @/entities, etc.
            // can be removed if the code has been updated to use the new SDK imports from @base44/sdk
            legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true',
            hmrNotifier: true,
            navigationNotifier: true,
            analyticsTracker: true,
            visualEditAgent: true
          }),
          react(),
        ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      ...(selfHosted ? { alias: { '@': path.resolve(process.cwd(), 'src') } } : {}),
    },
    ...(selfHosted
      ? { server: { proxy: { '/api': 'http://localhost:3000', '/files': 'http://localhost:3000', '/login': 'http://localhost:3000', '/ws-user-apps': { target: 'ws://localhost:3000', ws: true } } } }
      : {}),
  };
});
