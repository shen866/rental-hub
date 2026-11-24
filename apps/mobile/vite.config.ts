import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const rootDir = resolve(import.meta.dirname, '../../');
  const env = loadEnv(mode, rootDir, '');
  const desktopBase = process.env.VITE_BASE_PATH ?? env.VITE_BASE_PATH ?? '/';
  const base =
    mode === 'production'
      ? `${desktopBase.replace(/\/$/, '')}/mobile/`.replace(/^\/\//, '/')
      : '/';
  const dockerized = process.env.DOCKERIZED === 'true';

  return {
    base,
    envDir: rootDir,
    plugins: [react()],
    define: {
      'import.meta.env.VITE_API_BASE_PATH': JSON.stringify(desktopBase),
    },
    server: {
      host: dockerized,
      port: Number(env.MOBILE_HTTP_PORT ?? 5179),
      strictPort: true,
      proxy: {
        '/api': {
          target:
            env.VITE_API_TARGET || `http://localhost:${env.API_PORT ?? 3006}`,
          changeOrigin: true,
        },
      },
      watch: { usePolling: dockerized },
    },
  };
});
