import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';

// 独立打包真实弹层与表单，不向生产路由添加测试入口。收款页直接访问正式构建。
const bundle = await build({
  logLevel: 'error',
  build: { write: false, rolldownOptions: { input: 'test/finance.jsx' } },
});
const js = bundle.output.find((file) => file.isEntry).code;
const css = bundle.output
  .filter((file) => file.fileName.endsWith('.css'))
  .map((file) => file.source)
  .join('\n');
const version = {
  title: '签约',
  versionId: 'v1',
  revision: 2,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  fees: [],
  rentAmount: 1100,
  paymentDay: 1,
  waterUnitPrice: 3,
  powerUnitPrice: 1,
  note: '',
};
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});

/** 拦截资金请求并保持提交中，核对按钮状态、请求次数与实际提交内容。 */
async function verify(width, path, permissions, exercise) {
  const page = await browser.newPage({ viewport: { width, height: 820 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const writes = [];
  const user = {
    id: 'staff',
    initialized: true,
    username: '测试',
    role: { permissions },
  };
  await page.addInitScript((u) => {
    localStorage.setItem('token', 'session');
    localStorage.setItem('user', JSON.stringify(u));
  }, user);
  const pending = Promise.withResolvers();
  const profile = Promise.withResolvers();
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    if (url.startsWith('/api/')) {
      if (url.endsWith('/auth/profile'))
        return route.fulfill({ json: { data: await profile.promise } });
      if (url.endsWith('/corrections/versions'))
        return route.fulfill({ json: { data: [version] } });
      if (url.endsWith('/fee-types'))
        return route.fulfill({ json: { data: [] } });
      if (request.method() === 'GET')
        return route.fulfill({ json: { data: user } });
      writes.push({ url, body: request.postDataJSON() });
      if (url.endsWith('/corrections/preview'))
        return route.fulfill({
          json: { data: { token: 'reviewed', lines: [] } },
        });
      await pending.promise;
      return route.abort();
    }
    if (path.startsWith('/leases/')) {
      const file = url.startsWith('/assets/') ? url : '/index.html';
      return route.fulfill({
        body: readFileSync(new URL('../dist' + file, import.meta.url)),
        contentType: file.endsWith('.js')
          ? 'text/javascript'
          : file.endsWith('.css')
            ? 'text/css'
            : 'text/html',
      });
    }
    if (url === '/finance.js')
      return route.fulfill({ body: js, contentType: 'text/javascript' });
    return route.fulfill({
      contentType: 'text/html',
      body:
        '<meta name="viewport" content="width=device-width"><style>' +
        css +
        '</style><div id="root"></div><script type="module" src="/finance.js"></script>',
    });
  });
  try {
    await page.goto('https://fixture.test' + path);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const amount = page.locator('input[inputmode=decimal]').first();
    const revoke = () =>
      profile.resolve({ ...user, role: { permissions: [] } });
    if (!path.includes('revoke')) profile.resolve(user);
    /** 挂起第一次提交，再次点击后仍然只能发出一笔写请求。 */
    async function submit(name, endpoint, expected, confirm) {
      const action = button(name);
      const submitButton = await action.elementHandle();
      const sent = page.waitForRequest(
        (r) =>
          r.method() === 'POST' &&
          new URL(r.url()).pathname === '/api/v1/staff/' + endpoint,
      );
      await action.click();
      if (confirm) await page.getByText(confirm, { exact: true }).click();
      await sent;
      await page.waitForFunction(
        (el) => el.isConnected && el.disabled,
        submitButton,
      );
      await submitButton.evaluate((el) => el.click());
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      assert.equal(writes.length, path === '/correct' ? 2 : 1);
      const { requestId, ...body } = writes.at(-1).body;
      if (!path.startsWith('/settle'))
        assert.match(requestId, /^[0-9a-f-]{36}$/);
      assert.deepEqual(body, expected);
    }
    await exercise({ page, button, amount, submit, writes, revoke });
    assert.deepEqual(errors, []);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(width, path, '通过');
  } catch (error) {
    console.error(width, path, errors, await page.locator('body').innerText());
    throw error;
  } finally {
    pending.resolve();
    profile.resolve(user);
    await page.close();
  }
}
try {
  for (const width of [375, 1280]) {
    const collect = '/leases/lease/collect';
    await verify(
      width,
      collect + '?revoke',
      ['payment:collect'],
      async ({ page, button, revoke, writes }) => {
        await button('确认收款').waitFor();
        revoke();
        await page.getByText('当前账号没有办理权限。').waitFor();
        assert.equal(await button('确认收款').count(), 0);
        assert.deepEqual(writes, []);
      },
    );
    await verify(
      width,
      collect,
      ['payment:collect'],
      async ({ amount, submit }) => {
        await amount.fill('128.50');
        await submit(
          '确认收款',
          'leases/lease/payments',
          { amount: 128.5, method: 'BANK_TRANSFER' },
          '确认登记',
        );
      },
    );
    await verify(
      width,
      '/refund',
      ['payment:refund'],
      async ({ amount, button, page, submit, writes }) => {
        assert.equal(await amount.inputValue(), '45');
        await amount.fill('45.01');
        await button('确认退款').click();
        await page.getByText('金额不能超过 45 元').waitFor();
        assert.deepEqual(writes, []);
        await amount.fill('32.01');
        await submit('确认退款', 'payments/original/refunds', {
          amount: 32.01,
          method: 'BANK_TRANSFER',
        });
      },
    );
    await verify(
      width,
      '/settle?net=-20',
      ['payment:collect'],
      async ({ page, button }) => {
        await page.getByText('当前账号缺少退款权限。').waitFor();
        assert.ok(await button('确认已退款').isDisabled());
      },
    );
    for (const net of [-20, 0, 20]) {
      await verify(
        width,
        '/settle?net=' + net,
        ['*'],
        async ({ page, submit }) => {
          if (net) await page.getByText('现金', { exact: true }).click();
          await submit(
            net > 0 ? '确认已收款' : net < 0 ? '确认已退款' : '确认两清',
            'leases/lease/checkout-plan/settle',
            {
              expectedNetAmount: net,
              ...(net > 0
                ? { paymentAmount: 20, paymentMethod: 'CASH' }
                : net < 0
                  ? { refundMethod: 'CASH' }
                  : {}),
            },
          );
        },
      );
    }
    await verify(
      width,
      '/correct',
      ['*'],
      async ({ amount, page, button, submit, writes }) => {
        await amount.fill('1250.50');
        await page.locator('textarea#reason').fill('核对租金');
        await button('查看影响').click();
        await button('确认更正').waitFor();
        assert.equal(writes.length, 1);
        assert.equal(
          writes[0].url,
          '/api/v1/staff/leases/lease/corrections/preview',
        );
        assert.equal(writes[0].body.rentAmount, 1250.5);
        assert.equal(writes[0].body.reason, '核对租金');
        await submit('确认更正', 'leases/lease/corrections', {
          ...writes[0].body,
          previewToken: 'reviewed',
        });
      },
    );
  }
} finally {
  await browser.close();
}
