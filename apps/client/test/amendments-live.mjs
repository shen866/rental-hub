import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

async function confirm(d, title) {
  await d.press(title);
  await d.page
    .getByRole('button', { name: title, exact: true, disabled: false })
    .click();
  await d.text(title).waitFor({ state: 'hidden' });
  await d.idle();
}
async function revise(d) {
  await d.press('更正变更');
  assert.equal(await d.field('rentAmount').inputValue(), '1200');
  await d.fill({ rentAmount: '1250', reason: '复核租金' });
  await d.check();
  await d.press('确认更正变更');
  await d.text('确认更正变更').waitFor({ state: 'hidden' });
  await d.idle();
  await d.press('撤销变更');
  await d.text('复核租金', d.dialog).waitFor();
  await confirm(d, '确认撤销变更');
  assert.equal(await d.text('更正变更', d.dialog).count(), 0);
}
await scenario(async (client) => {
  const apt = process.env.TEST_APARTMENT;
  const viewer = await client(1366);
  await viewer.login(process.env.TEST_VIEWER, 'e2e-pass-123456');
  await viewer.go('/bills?apt=' + apt + '&item=' + process.env.TEST_STATEMENT);
  await viewer.text('可追缴', viewer.dialog).waitFor();
  assert.equal(await viewer.text('追缴尾款').count(), 0);
  await viewer.go('/contracts?apt=' + apt + '&item=' + process.env.TEST_MASTER);
  await viewer.text('待生效变更', viewer.dialog).waitFor();
  assert.equal(await viewer.text('撤销变更').count(), 0);
  assert.equal(await viewer.text('更正变更').count(), 0);
  await viewer.go('/leases');
  await viewer.click('101 · 变更验收公寓');
  await viewer.press('合同信息');
  await viewer.text('待生效变更', viewer.dialog).waitFor();
  assert.equal(await viewer.text('撤销变更').count(), 0);
  assert.equal(await viewer.text('更正变更').count(), 0);
  await viewer.press('约定费用');
  await viewer.text('预约停车', viewer.dialog).waitFor();
  assert.equal(await viewer.text('调整月费').count(), 0);
  assert.equal(await viewer.text('删除未出账费用').count(), 0);
  await viewer.check();

  const mobile = await client(390);
  await mobile.login(process.env.TEST_ACCOUNT, 'e2e-pass-123456');
  await mobile.go('/bills?apt=' + apt + '&item=' + process.env.TEST_STATEMENT);
  await mobile.press('追缴尾款');
  await mobile.fill({ amount: '21' });
  assert.equal(
    await mobile
      .field('amount')
      .evaluate((input) => input.validity.rangeOverflow),
    true,
  );
  await mobile.fill({ amount: '5' });
  await mobile.press('请选择实际方式');
  await mobile.press('现金');
  await mobile.check();
  await confirm(mobile, '确认追缴');
  await mobile.text('可追缴', mobile.dialog).waitFor();
  await mobile.go('/leases');
  await mobile.click('101 · 变更验收公寓');
  await mobile.press('合同信息');
  await revise(mobile);
  await mobile.press('约定费用');
  await mobile.press('调整月费');
  await mobile.fill({ amount: '40' });
  await mobile.press('确认调价');
  await mobile.text('确认调价').waitFor({ state: 'hidden' });
  await mobile.idle();
  await mobile.press('删除未出账费用');
  await mobile.dialog
    .getByText(/预约停车/)
    .first()
    .waitFor();
  await mobile.check();
  await confirm(mobile, '确认删除费用');
  assert.equal(await mobile.text('删除未出账费用', mobile.dialog).count(), 0);
  const desktop = await client(1366);
  await desktop.login(process.env.TEST_ACCOUNT, 'e2e-pass-123456');
  await desktop.go(
    '/contracts?apt=' + apt + '&item=' + process.env.TEST_MASTER,
  );
  await revise(desktop);
});
