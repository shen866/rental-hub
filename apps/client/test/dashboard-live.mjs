import assert from 'node:assert/strict';
import { scenario, enableVisits } from './session.mjs';
await scenario(async (client) => {
  const user = await client(390);
  const { page, click, text, press, dialog, idle } = user;
  await user.login(process.env.TEST_ACCOUNT, 'e2e-pass-123456');
  // 通过直达和主导航进入菜单，退出办理后保留原搜索条件。
  for (const [path, name, query] of [
    ['/all', '直接签约', '签约'],
    ['/', '临时收费', '收费'],
  ]) {
    await user.go(path);
    if (path === '/')
      await page.getByRole('link', { name: '菜单', exact: true }).click();
    const input = page.getByPlaceholder('搜索功能或分类');
    await input.fill(query);
    await click(name);
    await page.waitForURL(
      path === '/' ? '**/bills?view=charge' : '**/recruit?view=sign',
    );
    await dialog
      .getByRole('button', { name: '关闭', exact: true })
      .first()
      .click();
    await input.waitFor();
    assert.equal(new URL(page.url()).pathname, '/all');
    assert.equal(await input.inputValue(), query);
  }
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/');
  await idle();
  const group = async (from, to, count) => {
    await click(from);
    await press(to);
    await text(count ? '¥2,000' : '¥0').waitFor();
    await text(count + ' 份').waitFor();
    await text(to).waitFor();
    await user.check();
  };
  await group('全部公寓', '在管乙组', 0);
  await group('在管乙组', '在管甲组', 1);
  await click('近期到期');
  await page.waitForURL('**/leases?view=URGENT');
  await dialog.getByText(/101/).first().click();
  await dialog.getByText(/合同今天到期/).waitFor();
  await idle();
  await page.goBack();
  await click('查看任务');
  await text('查看任务', dialog).waitFor();
  await text('1 笔待收', dialog).waitFor();
  const rows = await dialog.locator('[data-list-row]').allInnerTexts();
  assert.equal(
    rows.some((row) => row.includes('带看安排')),
    false,
  );
  const payment = rows.findIndex((row) => row.includes('账单收款'));
  assert(
    payment >= 0 && payment < rows.findIndex((row) => row.includes('工单处理')),
  );
  await click('账单收款');
  await page.waitForURL('**/bills');
  await page.getByRole('button', { name: '登记收款' }).click();
  assert.equal(Number(await user.field('amount').inputValue()), 2000);
  await press('确认收款');
  await page
    .getByText(/已登记收款/)
    .first()
    .waitFor();
  await idle();
  await page.goBack();
  await text('¥0').waitFor();
  await click('查看任务');
  await text('0 笔待收').waitFor();
  await page.keyboard.press('Escape');
  await text('在管甲组').waitFor();
  await click('待收金额');
  await text('暂无待收账单').waitFor();
  assert.equal(await text('没有匹配的账单').count(), 0);
  assert.equal(await text('重置筛选').count(), 0);
  await user.check();

  const viewer = await client(320);
  await viewer.login(process.env.TEST_ROOM_VIEWER, 'e2e-pass-123456');
  const requests = [];
  viewer.page.on('request', (request) => {
    if (/ledger\/flows|workspace\/statements/.test(request.url()))
      requests.push(request.url());
  });
  for (const [path, subject] of [
    ['/bills', '账单'],
    ['/bills?view=flows', '收支流水'],
  ]) {
    await viewer.go(path);
    await viewer.page
      .getByText('当前范围没有可查看' + subject + '的公寓')
      .waitFor();
    assert.doesNotMatch(
      await viewer.page.locator('body').innerText(),
      /¥|没有匹配|暂无匹配|重置筛选/,
    );
    await viewer.check();
  }
  assert.equal(requests.length, 0);
  await viewer.go('/assistant');
  await viewer.text('查空房').waitFor();
  assert.equal(await viewer.text('查看待收账款').count(), 0);
  assert.equal(await viewer.text('今日待办').count(), 0);
  await enableVisits(viewer.page);
  await viewer.go('/recruit?view=visits');
  await viewer.page.getByText(/没有可查看带看安排/).waitFor();
  assert.equal(
    await viewer.page
      .locator('button:not([aria-pressed])')
      .filter({ hasText: '预约带看' })
      .filter({ visible: true })
      .count(),
    0,
  );
  await viewer.check();
});
