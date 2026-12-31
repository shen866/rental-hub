import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, '../..');
  const env = loadEnv(mode, envDir, '');
  const root = (env.VITE_BASE_PATH || '/').replace(/\/$/, '') + '/';
  return {
    envDir,
    base: root + 'admin/',
    define: { 'import.meta.env.VITE_API_BASE_PATH': JSON.stringify(root) },
    plugins: [react(), tailwindcss()],
    server: {
      host: '127.0.0.1',
      port: Number(env.ADMIN_HTTP_PORT || 5179),
      strictPort: true,
    },
  };
});
