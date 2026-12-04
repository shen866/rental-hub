import { resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // 环境变量统一提升到 monorepo 根目录，与 api（NestJS）共享同一份 .env.local / .env
  const rootDir = resolve(import.meta.dirname, '../../');
  const env = loadEnv(mode, rootDir, '');

  const apiTarget =
    env.VITE_API_TARGET || `http://localhost:${env.API_PORT ?? 3006}`;
  // 部署基路径：子路径部署（如 /rental-hub/）时由 Dockerfile 的 VITE_BASE_PATH 注入；
  // 本地开发不设置，保持根路径。
  const base = process.env.VITE_BASE_PATH ?? env.VITE_BASE_PATH ?? '/';
  // Compose Watch 将源码同步到容器本地文件系统，Vite 可直接监听文件事件。
  const dockerized = process.env.DOCKERIZED === 'true';

  return {
    base,
    envDir: rootDir,
    plugins: [
      react(),
      tailwindcss(),
      {
        // 组件库默认样式先入层，应用工具类可独立覆盖公开样式。
        name: 'antd-mobile-css-layer',
        enforce: 'pre',
        transform: {
          filter: {
            id: /\/node_modules\/antd-mobile\/(?:es|cjs)\/.*\.css(?:\?.*)?$/,
          },
          handler(css) {
            return `@layer antd-mobile {\n${css}\n}`;
          },
        },
      },
    ],
    server: {
      // 共享客户端导出数百个模块，按浏览器请求转换，避免保存时并行预处理整棵依赖树。
      preTransformRequests: false,
      host: dockerized,
      port: Number(env.WEB_HTTP_PORT ?? 5178),
      // 容器内端口固定，避免被占用时悄悄换端口导致 compose 端口映射失效
      strictPort: true,
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
