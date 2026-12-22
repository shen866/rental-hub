import { resolve } from 'node:path';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = resolve(import.meta.dirname, 'guide');

export default defineConfig({
  root,
  cacheDir: '../node_modules/.vite-guide',
  plugins: [
    react(),
    tailwind(),
    {
      name: 'guide-hmr',
      apply: 'serve',
      // 仅开发时允许 Vite 同源热更新，构建产物继续禁止示例发起请求。
      transformIndexHtml(html) {
        return html.replace("connect-src 'none'", "connect-src 'self'");
      },
    },
  ],
  resolve: {
    alias: {
      '@rental-hub/api-client': resolve(root, 'components/sample-api.ts'),
    },
  },
  build: { outDir: 'build' },
});
