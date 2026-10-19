import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/setupTests.ts'],
    // jsdom + antd 在低配 CI 上明显变慢，默认 5s 会误杀交互用例；
    // 更重的用例仍可用 per-test timeout 覆盖（如 CheckoutListPage 的 30s）
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
