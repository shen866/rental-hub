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
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'admin-entry',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const url = req.url ?? '';
            const path = url.split('?')[0];
            if (path !== prefix + '/admin') return next();
            // 与生产入口一致，外层部署路径由浏览器按相对地址保留。
            res.writeHead(308, { Location: 'admin/' + url.slice(path.length) });
            res.end();
          });
        },
      },
    ],
    server: {
      host: env.DOCKERIZED === 'true',
      port: Number(env.WEB_HTTP_PORT || 5178),
      strictPort: true,
      preTransformRequests: false,
      proxy: {
        [prefix + '/admin/']: {
          target: 'http://127.0.0.1:' + (env.ADMIN_HTTP_PORT || 5179),
          ws: true,
        },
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
