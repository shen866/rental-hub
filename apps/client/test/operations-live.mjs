import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

/** 通过日期控件对应的原生字段提交本地业务日。 */
async function date(page, name, value) {
  await page
    .locator('input[type=date][name="' + name + '"]')
    .evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
}
/** 桌面完成拿房、新增房间和签约。 */
async function prepare(d) {
  const { page, go, press, fill, click, idle, dialog } = d;
  await go('/apartments');
  await click('青松验收公寓');
  await click('签拿房合同并接管');
  await press('新增房东');
  await fill({ name: '验收房东', phone: '13900004001' });
  await press('保存房东');
  await idle();
  const year = new Date().getFullYear();
  await date(page, 'start', year - 1 + '-01-01');
  await date(page, 'end', year + 5 + '-12-31');
  await fill({ rent: '5000' });
  await press('签约并确认接管');
  await press('确认执行');
  await page.getByText('签约并确认接管').waitFor({ state: 'hidden' });
  await idle();
  await go('/rooms?view=new');
  await dialog.getByLabel('房号', { exact: true }).fill('101');
  await fill({ targetRent: '1950' });
  await press('确认新增 1 间');
  await page
    .getByText(/已新增 1 间/)
    .first()
    .waitFor();
  await idle();
  await go('/recruit?view=sign');
  await press('101');
  await fill({ name: '测试租客', phone: '13900004002' });
  await press('下一步');
  await fill({
    rent: '1800',
    deposit: '1800',
    water: '10',
    power: '50',
    waterPrice: '4',
    powerPrice: '1',
  });
  await press('核对合同');
  await dialog.getByText(/3,600/).first().waitFor();
  await press('确认签约');
  await dialog
    .getByText('确认签约', { exact: true })
    .waitFor({ state: 'hidden' });
  await idle();
  await d.check();
}
/** 移动收款后桌面核账，手机办理合并结算。 */
async function checkout(d, m) {
  await m.go('/bills');
  await m.page.getByText(/3,600/).first().waitFor();
  const collect = m.page.getByRole('button', { name: '登记收款' });
  await collect.click();
  await m.page.setViewportSize({ width: 667, height: 375 });
  assert.equal(Number(await m.field('amount').inputValue()), 3600);
  await m.press('确认收款');
  await m.page
    .getByText(/已登记收款/)
    .first()
    .waitFor();
  await m.idle();
  await m.page.setViewportSize({ width: 375, height: 812 });
  await m.page.reload();
  await m.idle();
  assert.equal(await collect.count(), 0);
  await d.go('/bills?view=ALL');
  await d.text('已结清').waitFor();
  await m.go('/leases');
  await m.click('青松验收公寓 · 101');
  await m.press('退房结算');
  await m.fill({ water: '15', power: '75' });
  await m.press('确认抄表并出账');
  await m.idle();
  await m.press('请选择');
  await m.press('协商一致');
  await m.fill({ damage: '100' });
  await m.press('核对结算单');
  await m.dialog.getByText(/1,655/).first().waitFor();
  await m.press('请选择实际方式');
  await m.press('现金');
  await m.press('确认已退款并结算');
  await m.page
    .getByText(/退房结算完成/)
    .first()
    .waitFor();
  await m.idle();
  await d.go('/leases?view=handoverLog');
  await d.dialog.getByText(/1,655/).first().waitFor();
  await d.go('/bills?view=flows');
  for (const amount of [/1,655/, /3,600/])
    await d.page.getByText(amount).first().waitFor();
  await m.check();
  await d.check();
}
await scenario(async (client) => {
  const desktop = await client(1366),
    mobile = await client(375);
  const password = 'e2e-pass-123456';
  await desktop.login(process.env.TEST_ACCOUNT, password);
  await prepare(desktop);
  await mobile.login(process.env.TEST_ACCOUNT, password);
  await checkout(desktop, mobile);
  const member = await client(375);
  await member.login(process.env.TEST_MEMBER, password);
  await member.go('/profile/users');
  await member.text('没有该平台权限').waitFor();
  await member.check();
});
