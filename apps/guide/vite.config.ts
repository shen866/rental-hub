import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5180, strictPort: true },
  plugins: [
    react(),
    tailwind(),
    {
      name: 'guide-hmr',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace("connect-src 'none'", "connect-src 'self'");
      },
    },
  ],
});
