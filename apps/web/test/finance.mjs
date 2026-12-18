import { mockApartment } from './apartment-session.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';

// 独立打包真实弹层与表单，不向生产路由添加测试入口。收款页直接访问正式构建。
const bundle = await build({
  logLevel: 'error',
  build: { write: false, rolldownOptions: { input: 'test/finance.jsx' } },
});
const entry = bundle.output.find((file) => file.isEntry);
const scripts = new Map(
  bundle.output
    .filter((file) => file.type === 'chunk')
    .map((file) => ['/' + file.fileName, file.code]),
);
const css = bundle.output
  .filter((file) => file.fileName.endsWith('.css'))
  .map((file) => file.source)
  .join('\n');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});

/** 拦截资金请求并保持提交中，核对按钮状态、请求次数与实际提交内容。 */
async function verify(
  width,
  path,
  permissions,
  exercise,
  { clock = false } = {},
) {
  const page = await browser.newPage({ viewport: { width, height: 820 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const writes = [];
  const user = {
    id: 'staff',
    initialized: true,
    username: '测试',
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
      if (
        url.endsWith('/fee-types') ||
        url.endsWith('/auth/apartments') ||
        url.endsWith('/auth/invitations')
      )
        return route.fulfill({ json: { data: [] } });
      if (url.endsWith('/rooms/options'))
        return route.fulfill({
          json: { data: { items: [{ id: 'target', roomNo: '502' }] } },
        });
      if (url.endsWith('/charges'))
        return route.fulfill({
          json: { data: { keyHolding: 0, keyDepositBalance: 0 } },
        });
      if (url.endsWith('/transfer/preview'))
        return route.fulfill({
          json: {
            data: {
              netAmount: 0,
              firstAmount: 1100,
              rentAdjustmentAmount: -1100,
              roomDepositDifference: 0,
            },
          },
        });
      if (url.endsWith('/amendments/preview'))
        return route.fulfill({
          json: { data: { effectiveDate: '2030-03-01' } },
        });
      if (request.method() === 'GET')
        return route.fulfill({ json: { data: user } });
      writes.push({ url, body: request.postDataJSON() });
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
    const script = scripts.get(url);
    if (script)
      return route.fulfill({ body: script, contentType: 'text/javascript' });
    return route.fulfill({
      contentType: 'text/html',
      body:
        '<meta name="viewport" content="width=device-width"><style>' +
        css +
        '</style><div id="root"></div><script type="module" src="/' +
        entry.fileName +
        '"></script>',
    });
  });
  try {
    await mockApartment(page, permissions);
    if (clock) await page.clock.install();
    const initial = path.startsWith('/leases/')
      ? page.waitForResponse('**/staff/apartment-admin/authorization')
      : undefined;
    await page.goto('https://fixture.test/a/fixture' + path);
    await initial;
    const button = (name) => page.getByRole('button', { name, exact: true });
    const amount = page.locator('input[inputmode=decimal]').first();
    profile.resolve(user);
    const revoke = async () => {
      await mockApartment(page, []);
      await page.reload();
    };
    /** 挂起第一次提交，再次点击后仍然只能发出一笔写请求。 */
    async function submit(name, endpoint, expected, confirm) {
      const action = button(name);
      const submitButton = await action.elementHandle();
      const sent = page.waitForRequest(
        (r) =>
          r.method() === (path === '/edit' ? 'PATCH' : 'POST') &&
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
      assert.equal(writes.length, 1);
      const { requestId, ...body } = writes.at(-1).body;
      if (
        !path.startsWith('/settle') &&
        !['/term', '/deposit', '/edit'].includes(path)
      )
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
/** 通过公寓会话恢复加载真实收款页。先打开确认框，再改变服务端权限。 */
async function checkAuthorization(trigger, revoked) {
  await verify(
    375,
    '/leases/lease/collect?check=' + trigger,
    ['payment:collect'],
    async ({ page, amount, button, writes }) => {
      await amount.fill('128.50');
      await button('确认收款').click();
      const confirm = page.getByText('确认登记', { exact: true });
      await confirm.waitFor();
      let attempts = 0;
      await page.route('**/staff/leases/lease/payments', (route) => {
        attempts++;
        return route.fulfill({ status: 403, json: { message: '禁止收款' } });
      });
      const path = '**/staff/apartment-admin/authorization';
      if (revoked)
        await page.route(path, (route) =>
          route.fulfill({
            json: {
              data: {
                membershipId: 'member',
                roleId: 'role',
                role: '测试岗位',
                isOwner: false,
                permissions: [],
              },
            },
          }),
        );
      const checked = page.waitForResponse(path);
      if (trigger === '403') await confirm.click();
      if (trigger === 'reconnect')
        await page.evaluate(() => {
          window.dispatchEvent(new Event('offline'));
          window.dispatchEvent(new Event('online'));
        });
      if (trigger === 'interval') await page.clock.fastForward(30_001);
      await (await checked).finished();
      if (revoked) {
        await page.waitForURL('**/my-apartments');
        await page.getByText('运营面板', { exact: true }).first().waitFor();
        await confirm.waitFor({ state: 'detached' });
        assert.equal(await button('确认收款').count(), 0);
      } else {
        await page.getByText('禁止收款', { exact: true }).waitFor();
        await button('确认收款').waitFor();
        assert.match(page.url(), /collect/);
        assert.equal(await amount.inputValue(), '128.50');
      }
      assert.equal(attempts, trigger === '403' ? 1 : 0);
      assert.deepEqual(writes, []);
    },
    { clock: trigger === 'interval' },
  );
}
try {
  for (const trigger of ['403', 'reconnect', 'interval'])
    await checkAuthorization(trigger, true);
  await checkAuthorization('403', false);
  for (const width of [375, 1280]) {
    const collect = '/leases/lease/collect';
    await verify(
      width,
      collect + '?revoke',
      ['payment:collect'],
      async ({ page, button, revoke, writes }) => {
        await button('确认收款').waitFor();
        await revoke();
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
      '/transfer',
      ['*'],
      async ({ page, button, writes }) => {
        for (const name of ['finalWaterReading', 'finalPowerReading'])
          await page.locator('#' + name).fill('0');
        await button('下一步 · 新房租约').click();
        for (const name of ['initialWaterReading', 'initialPowerReading'])
          await page.locator('#' + name).fill('0');
        await button('下一步 · 确认收退').click();
        const sent = page.waitForRequest((r) =>
          r.url().endsWith('/lease/transfer'),
        );
        await button('确认换房并结算').click();
        await sent;
        assert.equal(writes[0].body.newEndDate, '2026-12-31');
        assert.equal(writes[0].body.collectFirst, true);
        assert.equal(writes[0].body.expectedNetAmount, 0);
      },
    );
    await verify(
      width,
      '/fees',
      ['*'],
      async ({ page, button, writes, amount }) => {
        await amount.fill('1300');
        await page.getByText('2030-03-01', { exact: true }).click();
        await page.locator('textarea#reason').fill('调整');
        await button('确认调整').click();
        await page.getByText('登记调整', { exact: true }).waitFor();
        const sent = page.waitForRequest((r) =>
          r.url().endsWith('/lease/amendments'),
        );
        await page.getByText('登记调整', { exact: true }).click();
        await sent;
        assert.deepEqual(writes[0].body, {
          rentAmount: 1300,
          reason: '调整',
          effectiveDate: '2030-03-01',
          expectedEffectiveDate: '2030-03-01',
        });
      },
    );
    await verify(width, '/deposit', ['*'], async ({ page, amount, submit }) => {
      await amount.fill('1200');
      await page.locator('textarea#reason').fill('增加押金');
      await page.getByText(/调整后待收.*400/).waitFor();
      await submit('确认调整', 'leases/lease/deposit', {
        revision: '2026-01-01T00:00:00.000Z',
        depositAmount: 1200,
        reason: '增加押金',
      });
    });
    await verify(width, '/term', ['*'], async ({ page, submit }) => {
      await page
        .getByText('不定期租赁', { exact: true })
        .locator('button,[role=switch]')
        .first()
        .click();
      await page.locator('textarea#reason').fill('转不定期');
      await submit('确认调整', 'leases/lease/term', {
        revision: '2026-01-01T00:00:00.000Z',
        endDate: null,
        autoRenew: false,
        reason: '转不定期',
      });
    });
    await verify(width, '/edit', ['*'], async ({ amount, submit }) => {
      await amount.fill('1250.50');
      await submit('保存租约', 'leases/lease/before-move-in', {
        revision: '2026-01-01T00:00:00.000Z',
        startDate: '2030-01-01',
        endDate: '2030-12-31',
        fees: [],
        autoRenew: true,
        rentAmount: 1250.5,
        depositAmount: 1000,
        paymentDay: 1,
        waterUnitPrice: 3,
        powerUnitPrice: 1,
        note: '',
      });
    });
  }
} finally {
  await browser.close();
}
