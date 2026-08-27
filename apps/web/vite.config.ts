import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // 环境变量统一提升到 monorepo 根目录，与 api（NestJS）共享同一份 .env.local / .env
  const rootDir = resolve(import.meta.dirname, '../../');
  const env = loadEnv(mode, rootDir, '');

  const apiTarget = env.VITE_API_TARGET ?? 'http://localhost:3006';

  return {
    envDir: rootDir,
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
