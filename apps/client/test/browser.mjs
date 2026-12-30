import assert from 'node:assert/strict';
import { scenario } from './session.mjs';
import './getting-started.mjs';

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
