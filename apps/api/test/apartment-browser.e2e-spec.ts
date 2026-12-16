import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { useApartmentRuntime } from './postgres.setup';
import { createTestApp } from './helpers';

const browserTimeoutMs = 150_000;
const run = process.env.E2E_OPERATIONS_BROWSER === '1' ? it : it.skip;
run(
  '平台开户、授予建寓资格和公寓设置跨端验证',
  async () => {
    await useApartmentRuntime();
    const app = await createTestApp(false);
    try {
      await promisify(execFile)(
        process.execPath,
        ['../web/test/apartment-live.mjs'],
        {
          timeout: browserTimeoutMs,
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await app.getUrl(),
          },
        },
      );
    } finally {
      await app.close();
    }
  },
  browserTimeoutMs + 20_000,
);
