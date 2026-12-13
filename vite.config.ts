import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import type { Plugin, UserConfig } from 'vite';

import { assistantMiddleware } from './server/assistant';
import { extractBookingMiddleware } from './server/extractBooking';
import { maerskMiddleware } from './server/maersk';
import { parseRequirementMiddleware } from './server/parseRequirement';

/**
 * The app's small server, on the dev and preview servers:
 * POST /api/parse-requirement and POST /api/extract-booking (the Claude key never reaches
 * the browser) and GET /api/maersk/sailings (the Maersk key stays here too), and /api/assistant, which
 * streams answers from a local Ollama model on this computer.
 */
function autopilotApi(): Plugin {
  return {
    name: 'autopilot-api',
    configureServer(server) {
      server.middlewares.use(parseRequirementMiddleware());
      server.middlewares.use(extractBookingMiddleware());
      server.middlewares.use(maerskMiddleware());
      server.middlewares.use(assistantMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(parseRequirementMiddleware());
      server.middlewares.use(extractBookingMiddleware());
      server.middlewares.use(maerskMiddleware());
      server.middlewares.use(assistantMiddleware());
    },
  };
}

/**
 * Server-only keys. Vite does not copy .env into process.env, so the API routes would
 * never see a key kept there. Copy these names, and only these, when the shell has
 * not already set them. Nothing here is exposed to the browser (no VITE_ prefix).
 */
const SERVER_KEYS = ['ANTHROPIC_API_KEY', 'MAERSK_CONSUMER_KEY', 'MAERSK_SCHEDULES_URL', 'OLLAMA_HOST', 'OLLAMA_MODEL'] as const;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const name of SERVER_KEYS) if (!process.env[name] && env[name]) process.env[name] = env[name];
  return config;
});

const config = {
  plugins: [react(), tailwindcss(), autopilotApi()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        // Vendors change far less often than the app, so they get their own long-lived
        // chunks: three.js core, the React Three ecosystem, and the animation library.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/three\//.test(id)) return 'three';
          if (/@react-three|three-stdlib|camera-controls|troika|meshline/.test(id)) return 'r3f';
          if (/node_modules\/(motion|framer-motion|motion-dom|motion-utils)\//.test(id)) return 'motion';
          return 'vendor';
        },
      },
    },
    // three.js core alone is ~700 kB minified (~180 kB gzip) and cannot be split further.
    chunkSizeWarningLimit: 800,
  },
} satisfies UserConfig;
