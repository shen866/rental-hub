import assert from 'node:assert/strict';
import { scenario } from './session.mjs';
import './getting-started.mjs';
await import('./profile.mjs');
await import('./group-rename.mjs');
await import('./sms-settings.mjs');

await scenario(
  async (client) => {
    for (const width of [320, 390, 768, 1440]) {
      const { page, go, click, field, check } = await client(width);
      await page.emulateMedia({
        colorScheme: width === 768 ? 'dark' : 'light',
      });
      await go('/bills?view=flows');
      assert.equal(new URL(page.url()).pathname, '/login');
      await field('account').fill('test');
      await click('登录');
      assert(
        await field('password').evaluate((el) => el.validity.valueMissing),
      );
      await click('短信登录');
      await page.getByRole('dialog').waitFor();
      await check();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
      await go('/register');
      await page.getByRole('dialog').waitFor();
      await check();
    }
  },
  { offline: true },
);

await scenario(
  async (client) => {
    const { page, go } = await client();
    const reports = [];
    await page.route('**/client-errors/**', (route) => {
      reports.push(route.request());
      return route.fulfill({ status: 204 });
    });
    await go('/login?private=secret');
    await page.evaluate(() => {
      document.cookie = 'private=secret';
      const filename = location.origin + '/assets/main.js?private=secret';
      window.dispatchEvent(
        new ErrorEvent('error', {
          filename,
          message: 'secret',
          lineno: 12,
          colno: 3,
        }),
      );
      const link = document.createElement('link');
      link.href = '/assets/theme.css#secret';
      document.head.append(link);
      link.dispatchEvent(new Event('error'));
      const reason = new Error('secret');
      reason.stack =
        'Error: secret\n    at run (' +
        location.origin +
        '/assets/main.js:24:5)';
      window.dispatchEvent(
        new PromiseRejectionEvent('unhandledrejection', {
          promise: Promise.resolve(),
          reason,
        }),
      );
      for (let i = 0; i < 12; i++)
        window.dispatchEvent(
          new ErrorEvent('error', {
            filename: 'https://example.org/assets/secret.js',
          }),
        );
    });
    await page.waitForFunction(
      () =>
        performance
          .getEntriesByType('resource')
          .filter((entry) =>
            new URL(entry.name).pathname.startsWith('/client-errors/'),
          ).length >= 10,
    );
    assert.equal(reports.length, 10);
    const paths = reports.map((request) => new URL(request.url()).pathname);
    assert(paths.includes('/client-errors/error/main.js/12/3'));
    assert(paths.includes('/client-errors/resource/theme.css/0/0'));
    assert(paths.includes('/client-errors/rejection/main.js/24/5'));
    assert.equal(
      paths.filter((path) => path === '/client-errors/error/unknown/0/0')
        .length,
      7,
    );
    for (const request of reports) {
      assert.equal(request.method(), 'POST');
      assert.equal(request.postData(), null);
      assert(!request.url().includes('secret'));
      const headers = await request.allHeaders();
      assert(!headers.cookie && !headers.referer);
    }
  },
  { offline: true },
);

await scenario(
  async (client) => {
    for (const path of ['/', '/setup', '/bills']) {
      const { page, go, check, field, click } = await client(390);
      await page.addInitScript(() =>
        localStorage.setItem('token', 'previous-deployment'),
      );
      let initialized = false;
      const unexpected = [];
      await page.route('**/api/**', (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/api/v1/setup/status')
          return route.fulfill({
            json: {
              data: {
                initialized,
                setupRequired: !initialized,
                setupTokenRequired: true,
              },
            },
          });
        if (
          route.request().method() === 'POST' &&
          url.pathname === '/api/v1/setup'
        ) {
          initialized = true;
          return route.fulfill({ json: { data: {} } });
        }
        unexpected.push(url.pathname);
        return route.abort();
      });
      await go(path);
      await page.getByRole('heading', { name: '初始化系统' }).waitFor();
      assert.equal(
        await page.evaluate(() => localStorage.getItem('token')),
        null,
      );
      assert.deepEqual(unexpected, []);
      await check();
      for (const [name, value] of Object.entries({
        username: '验收',
        account: '13900000000',
        password: 'setupTest123',
        confirmPassword: 'setupTest123',
        setupToken: 'test-only',
      }))
        await field(name).fill(value);
      await click('创建管理员');
      await page.getByRole('button', { name: '登录', exact: true }).waitFor();
      assert.equal(initialized, true);
      assert.deepEqual(unexpected, []);
    }
  },
  { offline: true },
);
