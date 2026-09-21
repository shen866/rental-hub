import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // 环境变量统一提升到 monorepo 根目录，与 api（NestJS）共享同一份 .env.local / .env
  const rootDir = resolve(import.meta.dirname, '../../');
  const env = loadEnv(mode, rootDir, '');

  const apiTarget = env.VITE_API_TARGET ?? 'http://localhost:3006';
  // Docker 热更新开发（docker-compose.dev.yml 的 web 服务）注入 DOCKERIZED=true：
  // 需监听 0.0.0.0 供宿主机访问、开启轮询监听（bind mount 下 inotify 事件不可靠）
  const dockerized = process.env.DOCKERIZED === 'true';

  return {
    envDir: rootDir,
    plugins: [react()],
    server: {
      host: dockerized,
      port: 5178,
      // 容器内端口固定，避免被占用时悄悄换端口导致 compose 端口映射失效
      strictPort: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
      watch: {
        usePolling: dockerized,
      },
    },
  };
});
