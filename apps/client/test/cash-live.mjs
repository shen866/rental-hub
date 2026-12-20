import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
const { TEST_APP_ORIGIN, ACCOUNT, APT, OTHER, END } = process.env;
assert.match(TEST_APP_ORIGIN, /^http:\/\/127\.0\.0\.1:\d+$/);
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 0, proxy: { '/api': TEST_APP_ORIGIN } },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
page.setDefaultTimeout(5000);
const click = (name) => page.getByRole('button', { name, exact: true }).click();
const tab = (name) => page.getByRole('link', { name, exact: true }).click();
const fill = (name, value) => page.locator('[name="' + name + '"]').fill(value);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => {
  if (r.status() >= 400) console.error(r.status(), r.url().split('/staff/')[1]);
});
try {
  await page.goto(server.resolvedUrls.local[0]);
  await fill('account', ACCOUNT);
  await fill('password', 'e2e-pass-123456');
  await click('登录');
  await click('全部公寓');
  await page.getByRole('button', { name: /联调组合/ }).click();
  await tab('房源');
  await page.locator('#apt-' + OTHER + ' .matrix button').click();
  assert.equal(await page.getByText('直接签约').count(), 0);
  await click('关闭');
  await page.locator('#apt-' + APT + ' .matrix button').click();
  await click('直接签约');
  for (const [key, value] of Object.entries({
    name: '测试租客',
    phone: '13900000001',
    end: END,
    rent: '1000',
    deposit: '1000',
    waterPrice: '4',
    powerPrice: '0.8',
    water: '0',
    power: '0',
  }))
    await fill(key, value);
  await click('核对签约');
  await click('确认签约');
  await click('查看首期账单');
  let lost = false;
  const ids = [];
  await page.route('**/leases/*/payments', async (route) => {
    const req = route.request();
    assert.equal(req.headers()['x-target-apartment-id'], APT);
    ids.push(req.postDataJSON().requestId);
    await page.locator('.switch:disabled').waitFor();
    if (ids.length === 1) return route.abort('failed');
    const response = await route.fetch();
    assert.equal(response.status(), 201);
    if (!lost) {
      lost = true;
      await route.abort('failed');
    } else await route.fulfill({ response });
  });
  await page
    .getByRole('button', { name: '登记收款', exact: true })
    .first()
    .click();
  await page.locator('select[name=method]').selectOption('CASH');
  await click('确认登记收款');
  await page.getByText(/未能确认结果/).waitFor();
  await click('刷新核对');
  await click('核对原交易');
  await click('使用原请求号重试');
  await page.getByText(/未能确认结果/).waitFor();
  await page.reload();
  await page.getByRole('button', { name: '联调组合', exact: true }).waitFor();
  await click('核对原交易');
  await click('完成');
  assert.deepEqual(ids, [ids[0], ids[0]]);
  await page.locator('.cards').waitFor({ state: 'attached' });
  for (
    let i = 0;
    i < 3 &&
    (await page.getByRole('button', { name: '登记收款', exact: true }).count());
    i++
  ) {
    await page
      .getByRole('button', { name: '登记收款', exact: true })
      .first()
      .click();
    await page.locator('select[name=method]').selectOption('CASH');
    await click('确认登记收款');
    await click('完成');
    await page.locator('.cards').waitFor({ state: 'attached' });
  }
  await page.getByText('暂无待收账单').waitFor();
  await click('收款流水');
  await page.getByText('请求号 ' + ids[0]).waitFor();
  await click('关闭');
  await tab('租约');
  await click('预约退房');
  await page.locator('select[name=reason]').selectOption('MUTUAL');
  await click('确认预约退房');
  await click('办理退房');
  await click('取消退房预约');
  await click('预约退房');
  await page.locator('select[name=reason]').selectOption('MUTUAL');
  await click('确认预约退房');
  await click('办理退房');
  await fill('inspection', '交回钥匙，设备完好');
  await fill('water', '0');
  await fill('power', '0');
  await click('补齐账单并试算');
  await page.locator('select[name=method]').selectOption('CASH');
  await page.route(
    '**/checkout-plan/settle',
    async (route) => {
      const input = route.request().postDataJSON();
      assert.equal(input.expectedNetAmount, -1000);
      const result = await route.fetch({
        postData: { ...input, damageDeduction: 100 },
      });
      assert.equal(result.status(), 400);
      await route.fulfill({ response: result });
    },
    { times: 1 },
  );
  await click('确认已退款并结算');
  await page.getByText(/结算金额已变化/).waitFor();
  assert.ok(
    await page.getByRole('button', { name: '确认已退款并结算' }).isDisabled(),
  );
  await click('返回重新试算');
  await click('补齐账单并试算');
  await page.locator('select[name=method]').selectOption('CASH');
  await page.route(
    '**/checkout-plan/settle',
    async (route) => {
      const result = await route.fetch();
      assert.equal(result.status(), 201);
      await route.abort('failed');
    },
    { times: 1 },
  );
  await click('确认已退款并结算');
  await page.getByText(/未能确认结果/).waitFor();
  await click('刷新核对');
  await click('核对原交易');
  await click('完成');
  await tab('房源');
  await page
    .locator('#apt-' + APT)
    .getByRole('button', { name: '101 空置' })
    .waitFor();
  await click('个人账号');
  await click('退出登录');
  await page.locator('[name=account]').waitFor();
  assert.ok(
    await page.evaluate(() =>
      Object.keys(sessionStorage).every(
        (key) => !key.startsWith('operating-selection:'),
      ),
    ),
  );
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(await page.locator('body').innerText(), errors);
  throw error;
} finally {
  await browser.close();
  await server.close();
}
