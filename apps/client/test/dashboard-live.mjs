import assert from 'node:assert/strict';
import { scenario } from './session.mjs';
await scenario(async (client) => {
  const user = await client(390);
  const { page, click, text, press, dialog, idle } = user;
  await user.login(process.env.TEST_ACCOUNT, 'e2e-pass-123456');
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
  await text('没有匹配的账单').waitFor();
  await user.check();
});
