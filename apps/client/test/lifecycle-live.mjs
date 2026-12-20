import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
const { TEST_APP_ORIGIN, ACCOUNT, APT, START, END, RENEW } = process.env;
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
  const viewport = async (width) => {
    await page.setViewportSize({ width, height: 810 });
    assert.ok(
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('dialog[open]'),
        ].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
      String(width),
    );
  };
  await tab('全部');
  await page
    .getByRole('dialog', { name: '全部功能' })
    .getByRole('link', { name: '招租', exact: true })
    .click();
  await page.getByLabel('招租公寓', { exact: true }).selectOption(APT);
  await page
    .locator('.walkFloor')
    .getByRole('button', { name: /^101(?: |$)/ })
    .click();
  await viewport(320);
  await fill('contactName', '周租客');
  await fill('phone', '13900000002');
  await fill('startsAt', END + 'T14:00');
  await click('保存带看');
  await click('跟进带看');
  await fill('note', '决定预订');
  await click('保存带看');
  await page.getByText('决定预订').waitFor();
  await click('跟进带看');
  await click('登记预订');
  await fill('depositAmount', '200');
  await page.locator('select[name=method]').selectOption('CASH');
  /** 服务端实际提交后丢弃响应，客户端必须查到原交易。 */
  async function loseResponse(pattern, action) {
    await page.route(
      pattern,
      async (route) => {
        const result = await route.fetch();
        if (result.status() !== 201) {
          await route.fulfill({ response: result });
          return;
        }
        await route.abort('failed');
      },
      { times: 1 },
    );
    await click(action);
    await page.getByText(/未能确认结果/).waitFor();
    await click('刷新核对');
    await click('核对原交易');
    await click('完成');
  }
  await loseResponse('**/staff/bookings', '确认已收定金');
  await page.getByLabel('招租公寓', { exact: true }).selectOption(APT);
  await click('预约带看');
  await page.getByText(/已结束/).waitFor();
  await click('预订');
  await click('办理转签');
  await click('预订转签');
  await viewport(390);
  for (const [key, value] of Object.entries({
    start: START,
    end: END,
    rent: '1000',
    deposit: '1000',
    waterPrice: '4',
    powerPrice: '1',
    water: '0',
    power: '0',
  }))
    await fill(key, value);
  await click('核对签约');
  await page.getByText(/首期待收.*1,800/).waitFor();
  await click('确认签约');
  await click('查看首期账单');
  await click('登记收款');
  await page.locator('select[name=method]').selectOption('CASH');
  await click('确认登记收款');
  await click('完成');
  await page.getByText('暂无待收账单').waitFor();
  await tab('租约');
  await click('租约详情');
  await page.getByText('押金流水').first().click();
  await page
    .getByText(/收取.*1,000/)
    .first()
    .waitFor();
  await click('租客');
  await fill('emergencyContact', '测试联系人');
  await click('保存租客档案');
  await page.getByText('已保存').waitFor();
  await click('合同');
  await page.locator('[name=file]').setInputFiles({
    name: 'contract.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await click('上传合同照片');
  await click('contract.png');
  await page.locator('img[alt="合同照片"]').waitFor();
  await viewport(768);
  await click('交接记录');
  await fill('note', '钥匙两把，表底一致');
  await click('确认入住交接');
  await page.getByText(/钥匙两把，表底一致/).waitFor();
  await click('续租');
  await fill('end', RENEW);
  await click('确认续租');
  await page.locator('dialog').getByText(new RegExp(RENEW)).waitFor();
  await click('换房');
  await page.locator('[name=target]').selectOption({ label: '102' });
  await click('预约换房');
  await click('取消换房预约');
  await page.locator('[name=target]').selectOption({ label: '102' });
  await click('预约换房');
  await viewport(1440);
  for (const [key, value] of Object.entries({
    finalWater: '0',
    finalPower: '0',
    initialWater: '0',
    initialPower: '0',
    nextRent: '1500',
    nextEnd: RENEW,
  }))
    await fill(key, value);
  await click('试算换房');
  await page.locator('[name=method]').selectOption('CASH');
  await loseResponse('**/leases/*/transfer', '确认换房并结算');
  await page.locator('article').filter({ hasText: '102' }).waitFor();
  await click('全部租约');
  await page
    .locator('article')
    .filter({ hasText: '101' })
    .getByRole('button', { name: '租约详情' })
    .click();
  await click('交接记录');
  await page.getByText(/结算净额/).waitFor();
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(
    await page
      .locator(':invalid')
      .evaluateAll((nodes) => nodes.map((n) => [n.name, n.validationMessage])),
    await page.locator('body').innerText(),
    errors,
  );
  throw error;
} finally {
  await browser.close();
  await server.close();
}
