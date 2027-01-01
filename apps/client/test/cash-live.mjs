import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

await scenario(async (client) => {
  const user = await client(1366);
  const { page, click, go, text } = user;
  await user.login(process.env.TEST_ACCOUNT, 'e2e-pass-123456');
  await go('/bills');
  const writes = [];
  const pending = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route('**/leases/*/payments', async (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.fallback();
    assert(
      new URL(req.url()).pathname.endsWith(
        '/' + process.env.TEST_LEASE + '/payments',
      ),
    );
    writes.push(req.postDataJSON().requestId);
    pending.resolve();
    await release.promise;
    // 只丢掉已提交交易的响应，保留真实数据库结果供刷新后核对。
    const response = await route.fetch();
    assert.equal(response.status(), 201);
    await route.abort('connectionreset');
  });
  await page.getByRole('button', { name: '登记收款' }).first().click();
  await user.fill({ amount: '125' });
  const lost = page.waitForEvent('requestfailed', (r) =>
    r.url().endsWith('/payments'),
  );
  await user.press('确认收款');
  await pending.promise;
  try {
    const submit = user.dialog.getByRole('button', { name: '确认收款' });
    assert(await submit.isDisabled());
    assert(
      await user.dialog
        .getByRole('button', { name: '关闭', exact: true })
        .isDisabled(),
    );
    await submit.evaluate((button) => button.click());
    await page.keyboard.press('Escape');
    assert(await user.dialog.isVisible());
    assert.equal(await page.getByText(/已登记收款/).count(), 0);
    assert.equal(writes.length, 1);
  } finally {
    release.resolve();
  }
  await lost;
  assert.equal(writes.length, 1);
  await go('/bills');
  await text('查看核对编号').waitFor();
  assert.equal(await text('请求号 ' + writes[0]).isVisible(), false);
  await click('查看核对编号');
  await text('请求号 ' + writes[0]).waitFor();
  await click('核对原交易');
  await text('已核对原交易').waitFor();
  await go('/bills');
  assert.equal(await text('核对原交易').count(), 0);
  assert.equal(writes.length, 1);

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const search = page.getByLabel('搜索账单');
  await search.fill('不存在的房间');
  await text('没有匹配的账单').waitFor();
  await click('重置筛选');
  assert.equal(await search.inputValue(), '');
  await search.fill('101');
  const invoice = page.getByRole('button', { name: /101 账单明细/ }).first();
  const title = (await invoice.getAttribute('aria-label')).replace(
    ' 账单明细',
    '',
  );
  const copyRequests = [];
  const trackCopy = (request) => {
    if (/\/statements\/[^/]+\/copies$/.test(new URL(request.url()).pathname))
      copyRequests.push(request.method());
  };
  page.on('request', trackCopy);
  await invoice.click();
  await user.press('复制账单');
  await user.dialog
    .getByRole('button', { name: '复制账单', exact: true })
    .click();
  await text('已复制，请自行转发给租客').waitFor();
  const copy = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copy.split('\n')[0], title + ' 账单');
  assert.match(copy, /已收 ¥125[.]00 · 待收 ¥1,875[.]00$/);
  await user.dialog.getByRole('button', { name: '返回', exact: true }).click();
  await text('账单详情', user.dialog).waitFor();
  const details = await user.dialog.innerText();
  assert(details.includes(title));
  assert.doesNotMatch(details, /已复制|未复制|复制记录/);
  page.off('request', trackCopy);
  assert.deepEqual(copyRequests, []);

  await user.dialog.getByRole('button', { name: '关闭', exact: true }).click();
  assert.equal(await search.inputValue(), '101');
  await invoice.waitFor();
  let secondPages = 0;
  const firstPage = Promise.withResolvers();
  await page.route('**/ledger/flows?*', (route) => {
    if (new URL(route.request().url()).searchParams.get('page') !== '2')
      return firstPage.promise.then(() => route.fallback());
    if (++secondPages === 1) return route.abort('connectionreset');
    return route.fallback();
  });
  await page.goto('/bills?view=flows');
  try {
    await text('正在读取流水…').waitFor();
    assert.equal(await page.getByText(/暂无匹配流水/).count(), 0);
  } finally {
    firstPage.resolve();
  }
  const totals = page.getByText(/共 \d+ 笔 · 含押金/);
  async function verifyTotals(count, amount) {
    await text('共 ' + count + ' 笔 · 含押金 · 按实际收付日').waitFor();
    assert.deepEqual(
      await totals.locator('..').locator('strong').allTextContents(),
      ['¥' + amount, '¥0.00', '¥' + amount],
    );
  }
  await verifyTotals(32, '2,125.00');
  await click('加载更多');
  await text('流水不完整 · 暂不显示合计').waitFor();
  assert.equal(await totals.count(), 0);
  assert.equal(await page.getByText(/暂无匹配流水/).count(), 0);
  assert.equal(
    await page.locator('strong').filter({ hasText: '2,125.00' }).count(),
    0,
  );
  await click('重新加载');
  await verifyTotals(32, '2,125.00');
  assert.equal(secondPages, 2);
  assert.equal(
    await page.getByRole('button', { name: /现金|银行转账/ }).count(),
    32,
  );
  async function choose(label, value) {
    await page
      .getByLabel(label + '，')
      .first()
      .click();
    await page.getByRole('option', { name: value, exact: true }).click();
  }
  await choose('收支类型', '支出');
  await verifyTotals(0, '0.00');
  await page.getByText(/暂无匹配流水/).waitFor();
  await choose('收支类型', '收入');
  await verifyTotals(32, '2,125.00');
  await click('筛选');
  await choose('收付方式', '银行转账');
  await user.press('应用筛选');
  await verifyTotals(1, '125.00');
  await click('上一月');
  await verifyTotals(0, '0.00');
  await page.getByText(/暂无匹配流水/).waitFor();
  await click('下一月');
  await verifyTotals(1, '125.00');

  const profiles = JSON.parse(process.env.TEST_PROFILES);
  for (const [i, profile] of profiles.entries()) {
    const path = '/rooms?apt=' + profile.apt + '&room=' + profile.room;
    await go(path);
    await user.press('租约详情');
    await user.dialog
      .getByRole('button', { name: '合同信息', exact: true })
      .click();
    await user.press('租客档案');
    await text(profile.phone, user.dialog).waitFor();
    assert.equal(await text(profiles[1 - i].phone, user.dialog).count(), 0);
    for (const label of ['租客档案', '相关信息', '房间详情']) {
      await user.dialog
        .getByRole('button', { name: '返回', exact: true })
        .click();
      await text(label, user.dialog).waitFor();
    }
    await user.idle();
    assert.equal(new URL(page.url()).searchParams.get('room'), profile.room);
    assert.equal(new URL(page.url()).searchParams.get('apt'), profile.apt);
  }
  await user.check();
});
