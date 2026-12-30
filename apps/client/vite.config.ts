import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, '../..');
  const env = loadEnv(mode, envDir, '');
  const base = env.VITE_BASE_PATH || '/';
  const prefix = base.replace(/\/$/, '');
  return {
    envDir,
    base,
    plugins: [react(), tailwindcss()],
    server: {
      host: env.DOCKERIZED === 'true',
      port: Number(env.WEB_HTTP_PORT || 5178),
      strictPort: true,
      preTransformRequests: false,
      proxy: {
        [prefix + '/api']: {
          target:
            env.VITE_API_TARGET || 'http://localhost:' + (env.API_PORT || 3006),
          changeOrigin: true,
          rewrite: (path) => path.slice(prefix.length),
        },
      },
    },
  };
});
