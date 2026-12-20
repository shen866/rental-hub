import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
const { TEST_APP_ORIGIN, ACCOUNT, APT, OTHER } = process.env;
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
  page.on('dialog', (d) => d.accept());
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await click('全部公寓');
  await page.getByRole('button', { name: /月结组合/ }).click();
  const open = async (name) => {
    await tab('全部');
    await tab(name);
    await page.getByRole('heading', { name, exact: true, level: 1 }).waitFor();
    if (name !== '经营月报')
      await page.getByLabel('办理公寓', { exact: true }).selectOption(APT);
  };
  await open('费用类型');
  await page.getByLabel('费用名称').fill('公区保洁');
  await click('添加费用类型');
  await page.getByText('公区保洁', { exact: true }).waitFor();
  await open('房东档案');
  await click('编辑档案');
  await fill('note', '月度结算');
  await click('保存房东');
  await page.getByText(/月度结算/).waitFor();
  await open('拿房合同');
  await click('合同与押金');
  await tab('查看合同应付计划');
  await page
    .getByText(/房东租金/)
    .first()
    .waitFor();
  await open('抄表出账');
  await page.getByLabel('录入本房读数').first().check();
  await page.getByLabel('水表读数').fill('10');
  await page.getByLabel('电表读数').fill('20');
  await viewport(320);
  await click('提交所选读数');
  await page
    .getByText(/已录入/)
    .first()
    .waitFor();
  await click('记录复核');
  await page
    .getByText(/水表 10/)
    .first()
    .waitFor();
  await tab('账单');
  await page.getByLabel('交租月份').fill(process.env.PERIOD);
  const bill = page
    .locator('.billRows')
    .filter({ hasText: APT.slice(-6) })
    .filter({ hasText: '应收 ¥1,000.00' })
    .first();
  await bill.getByRole('button', { name: '账单明细' }).click();
  await page.locator('dialog button.option').first().click();
  await page.getByText('核销欠款').waitFor();
  await click('返回账单');
  await click('复制账单分享');
  await page.getByText(/分享记录 · 1/).waitFor();
  await click('关闭');
  const receive = async () => {
    await bill.getByText('登记收款').click();
    await fill('amount', '100');
    await page.locator('select[name=method]').selectOption('CASH');
    await click('确认登记收款');
    await click('完成');
    assert.equal(
      await page.getByLabel('交租月份').inputValue(),
      process.env.PERIOD,
    );
    await click('收款流水');
    await page.getByLabel('所属公寓', { exact: true }).selectOption(APT);
    await page
      .locator('dialog article')
      .filter({ hasText: '¥100.00' })
      .filter({ hasNotText: /已冲正|-¥|¥-/ })
      .first()
      .getByText('查看收退详情')
      .click();
  };
  await receive();
  await page.getByText('收款冲正', { exact: true }).click();
  await page.getByRole('textbox', { name: '办理原因' }).fill('重复登记');
  await click('确认冲正收款');
  await click('确认执行');
  await page
    .getByText(/已冲正/)
    .first()
    .waitFor();
  await click('关闭');
  await receive();
  await page.getByText('原款退款', { exact: true }).click();
  await page.getByLabel('实退金额').fill('10');
  await page.locator('dialog select[name=method]:visible').selectOption('CASH');
  await click('确认已退款');
  await page
    .getByText(/退款 ¥10/)
    .first()
    .waitFor();
  await click('关闭');
  await open('维修工单');
  await click('新建报修');
  await click('102');
  await fill('description', '更换门锁');
  await page.getByLabel('验收前限制出租').check();
  await click('提交工单');
  await page.locator('select[name=person]').selectOption({ index: 1 });
  await click('确认派工');
  await fill('amount', '88');
  await click('提交完工');
  await click('验收通过');
  await tab('查看维修支出');
  const pay = async () => {
    await page.locator('select[name=method]').selectOption('CASH');
    await click('确认已付款');
    await page
      .locator('dialog summary')
      .filter({ hasText: '冲正付款' })
      .first()
      .waitFor();
  };
  await page.route(
    '**/expenses/*/pay',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.locator('select[name=method]').selectOption('CASH');
  await click('确认已付款');
  await page.getByText(/未能确认结果/).waitFor();
  await page.reload();
  await click('关闭');
  await click('核对原交易');
  await click('完成');
  if (!(await page.locator('dialog[open]').count()))
    await page
      .locator('article')
      .filter({ hasText: '维修费' })
      .getByText('应付详情')
      .click();
  await page.getByText('冲正付款', { exact: true }).first().click();
  await page.getByRole('textbox', { name: '办理原因' }).fill('更正付款');
  await click('确认冲正付款');
  await click('确认执行');
  await pay();
  await click('关闭');
  await page
    .locator('article')
    .filter({ hasText: '房东租金' })
    .getByText('应付详情')
    .first()
    .click();
  await pay();
  await click('关闭');
  await page
    .locator('article')
    .filter({ hasText: '房东押金' })
    .getByText('应付详情')
    .click();
  await pay();
  await click('关闭');
  await open('经营月报');
  await page.getByText(/月结核对一致/).waitFor();
  await viewport(320);
  await page
    .getByLabel('经营明细', { exact: true })
    .selectOption({ label: '房东押金' });
  await click('查看原单');
  await page
    .getByText(/已付 ¥600/)
    .first()
    .waitFor();
  await click('关闭');
  await viewport(768);
  await viewport(1280);
  await page.getByLabel('报表范围', { exact: true }).selectOption(APT);
  await page.getByText(/月结核对一致 · 1/).waitFor();
  await click('返回组合');
  await page.getByText(/月结核对一致 · 2/).waitFor();
  await page
    .getByLabel('经营明细', { exact: true })
    .selectOption({ label: '经营实收' });
  await page
    .locator('.entry')
    .filter({ hasText: /-10.00|-¥10.00/ })
    .getByText('查看原单')
    .click();
  await page
    .getByText(/退款 ¥10/)
    .first()
    .waitFor();
  await click('关闭');
  await page
    .getByLabel('经营明细', { exact: true })
    .selectOption({ label: '到期应付' });
  const values = () => page.locator('.entry p').allTextContents();
  const first = await values();
  assert.equal(first.length, 20);
  await click('下一页');
  const all = first.concat(await values());
  assert.equal(all.length, 24);
  assert.equal(new Set(all).size, 24);
  await page
    .getByLabel('经营明细', { exact: true })
    .selectOption({ label: '经营实付' });
  await page.getByText('查看原单', { exact: true }).first().click();
  await click('关闭');
  const file = page.waitForEvent('download');
  await click('导出月报');
  const csv = await readFile(await (await file).path(), 'utf8');
  assert.ok(
    !csv.includes(process.env.EXCLUDED) &&
      csv.includes(APT) &&
      csv.includes(OTHER) &&
      csv.includes('"3088.00"'),
  );
  assert.equal(
    csv.split('\r\n').filter((l) => l.includes('"经营实付"')).length,
    4,
  );
  let staleDownload = false;
  page.on('download', () => {
    staleDownload = true;
  });
  await page.route(
    '**/ledger/journal/export?*',
    async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data.totals.grossProfit += 1;
      await route.fulfill({ response, json });
    },
    { times: 1 },
  );
  await click('导出月报');
  await page.getByText(/数据或权限可能已变化/).waitFor();
  assert.equal(staleDownload, false);
  await page.route(
    '**/ledger/journal?*',
    async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data.totals.received += 0.01;
      await route.fulfill({ response, json });
    },
    { times: 1 },
  );
  await page.reload();
  await page.getByText(/无法完整对账/).waitFor();
  assert.ok(await page.getByRole('button', { name: '导出月报' }).isDisabled());
  await page.route('**/ledger/journal?*', (route) =>
    route.request().headers()['x-target-apartment-id'] === OTHER
      ? route.abort()
      : route.continue(),
  );
  await page.reload();
  await page.getByText(/无法完整对账/).waitFor();
  assert.ok(await page.getByRole('button', { name: '导出月报' }).isDisabled());
  const limited = await browser.newPage();
  limited.setDefaultTimeout(5000);
  limited.on('pageerror', (e) => errors.push(e.message));
  await limited.goto(server.resolvedUrls.local[0]);
  await limited.locator('[name=account]').fill(process.env.LIMITED);
  await limited.locator('[name=password]').fill('e2e-pass-123456');
  await limited.getByRole('button', { name: '登录', exact: true }).click();
  await limited.getByRole('link', { name: '全部', exact: true }).click();
  await limited.getByRole('link', { name: '经营月报', exact: true }).click();
  await limited.getByText(/月结核对一致 · 1/).waitFor();
  assert.equal(await limited.getByText('查看原单').count(), 0);
  assert.ok(
    await limited.getByRole('button', { name: '导出月报' }).isDisabled(),
  );
  assert.deepEqual(
    await limited
      .getByLabel('报表范围')
      .locator('option')
      .evaluateAll((opts) => opts.map((o) => o.value)),
    ['', OTHER],
  );
  assert.deepEqual(errors, []);
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-1050), errors);
  throw error;
} finally {
  await browser.close();
  await server.close();
}
