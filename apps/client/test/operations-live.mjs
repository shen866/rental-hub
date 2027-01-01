import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

/** 通过日期控件对应的原生字段提交本地业务日。 */
async function date(page, name, value) {
  await page
    .locator('input:is([type=date],[type=datetime-local])[name="' + name + '"]')
    .evaluate((el, v) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
}
async function sameRow(client, left, right) {
  await client.field(left).waitFor();
  await client.page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
  });
  const a = await client.field(left).boundingBox();
  const b = await client.field(right).boundingBox();
  assert(
    Math.abs(a.y - b.y) < 1 &&
      a.x + a.width <= b.x &&
      Math.abs(a.width - b.width) < 1,
    left + ' 和 ' + right + ' 必须等宽并排',
  );
}

async function checkRecruitDrafts(d) {
  const { dialog, go, press, field } = d;
  const back = () =>
    dialog.getByRole('button', { name: '返回', exact: true }).click();
  await go('/recruit?view=reserve');
  await press('101');
  await d.fill({ name: '意向租客', phone: '13900004003' });
  await d.fill({ amount: '200', note: '预订测试' });
  await dialog.getByRole('button', { name: '核对预订', exact: true }).click();
  await press('请选择实际方式');
  await press('现金');
  await back();
  assert.equal(await field('amount').inputValue(), '200');

  await back();
  await press('101');
  assert.equal(await field('name').inputValue(), '意向租客');
  assert.equal(await field('phone').inputValue(), '13900004003');
  assert.equal(await field('note').inputValue(), '预订测试');
  await dialog.getByRole('button', { name: '核对预订', exact: true }).click();
  assert.equal(
    await dialog.locator('select[name=method]').inputValue(),
    'CASH',
  );

  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await d.click('放弃草稿');
  await dialog.waitFor({ state: 'hidden' });
}

/** 桌面完成拿房、新增房间和签约。 */
async function prepare(d) {
  const { page, go, press, fill, click, idle, dialog } = d;
  await go('/apartments');
  await click('青松验收公寓');
  await d.text('筹备中').waitFor();
  await click('签约接管');
  await fill({ rent: '5000' });
  await press('新增房东');
  await fill({ name: '验收房东', phone: '123' });
  await press('保存房东');
  assert(await d.field('phone').evaluate((el) => !el.validity.valid));
  await press('补充信息（选填）');
  await fill({ note: '验收备注' });
  await fill({ name: '验收房东', phone: '13900004001' });
  await press('保存房东');
  await idle();
  const year = new Date().getFullYear();
  await date(page, 'start', year - 1 + '-01-01');
  await date(page, 'end', year + 5 + '-12-31');
  assert.equal(await d.field('rent').inputValue(), '5000');
  await dialog
    .getByText('验收房东 · 4001', { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor();
  await press('签约并确认接管');
  await press('确认执行');
  await page.getByText('签约并确认接管').waitFor({ state: 'hidden' });
  await idle();
  await d.text('运营中').waitFor();
  if (process.env.TEST_ENTRY === 'leases') await click('新增房间');
  else await go('/rooms?view=new');
  await dialog.getByLabel('房号', { exact: true }).fill('101');
  await fill({ targetRent: '1950' });
  await press('确认新增 1 间');
  await page
    .getByText(/已新增 1 间/)
    .first()
    .waitFor();
  await idle();
  if (process.env.TEST_ENTRY === 'leases') await checkRecruitDrafts(d);
  await go('/recruit?view=sign');
  const search = dialog.getByPlaceholder('搜房号');
  await search.fill('101');
  await press('101');
  const tenant = { name: '测试租客', phone: '13900004002' };
  await fill(tenant);
  await press('更换房间');
  assert.equal(await search.inputValue(), '101');
  await dialog
    .locator('button[aria-pressed=true]')
    .filter({ hasText: '101' })
    .waitFor();
  await press('101');
  assert.equal(await d.field('name').inputValue(), tenant.name);
  assert.equal(await d.field('phone').inputValue(), tenant.phone);
  await press('下一步');
  await fill({
    rent: '1800',
    deposit: '1800',
    water: '10',
    power: '50',
    waterPrice: '4',
    powerPrice: '1',
  });
  await sameRow(d, 'waterPrice', 'powerPrice');
  await sameRow(d, 'water', 'power');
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
  await d.go('/leases');
  await d.click('101 · 青松验收公寓');
  for (const label of ['生效', '在租中', '登记收款', '临时收费', '相关信息'])
    await d.text(label, d.dialog).waitFor();
  assert.equal(await d.dialog.getByText('终止租约').count(), 0);
  await d.press('合同信息');
  await d.press('协商变更');
  assert.equal(await d.dialog.locator('input[name=date]').count(), 0);
  await d.fill({ rent: '1900', reason: '核对月租生效日' });
  await d.dialog.getByRole('button', { name: '试算变更', exact: true }).click();
  await d.text('月租生效日期', d.dialog).waitFor();
  await d.press('返回修改');
  assert.equal(await d.field('reason').inputValue(), '核对月租生效日');
  for (const title of ['合同信息', '租约详情']) {
    await d.dialog.getByRole('button', { name: '返回', exact: true }).click();
    await d.text(title, d.dialog).waitFor();
  }
  await m.go('/leases?view=CHECKOUT');
  await m.press('从在租租约办理退房');
  await m.press('101');
  await m.field('water').waitFor();
  assert.equal(await m.dialog.getByText('返回详情').count(), 0);
  await m.fill({ water: '15', meterNote: '核查退房草稿' });
  const back = m.dialog.getByRole('button', { name: '返回', exact: true });
  await back.click();
  await m.press('取消');
  assert.equal(await m.field('meterNote').inputValue(), '核查退房草稿');
  await back.click();
  await m.press('放弃草稿');
  await m.text('在租直退', m.dialog).waitFor();
  await d.press('预约退房');
  await d.press('确认预约');
  for (const label of ['生效', '在租中', '待退房', '取消预约'])
    await d.text(label, d.dialog).waitFor();
  await d.press('办理记录');
  await d.dialog.getByRole('button', { name: '返回' }).click();
  await d.text('业务办理', d.dialog).waitFor();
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
  await m.go('/leases?view=CHECKOUT');
  await m.press('在租直退');
  await m.text('暂无可直接退房的租约', m.dialog).waitFor();
  await m.go('/leases?view=archive');
  await m.press('签约');
  await m.press('查看合同信息');
  await m.text('合同信息', m.dialog).waitFor();
  await m.go('/leases?view=archive');
  await m.press('收款');
  await m.text('原单编号', m.dialog).waitFor();
  await m.dialog.getByText(/3,600/).first().waitFor();
  if (process.env.TEST_ENTRY === 'rooms') {
    await m.go('/rooms');
    await m.page.getByRole('button', { name: /101/ }).first().click();
    await m.press('租约详情');
  } else {
    await m.go('/leases');
    await m.click('101 · 青松验收公寓');
  }
  await m.press('退房结算');
  await m.press('取消预约并继续');
  await m.field('water').waitFor();
  await m.fill({ water: '15', power: '75' });
  await m.press('下一步 · 交接结算');
  await m.idle();
  await m.press('请选择');
  await m.press('协商一致');
  await sameRow(m, 'keys', 'keyRefund');
  assert.equal(Number(await m.field('keyRefund').inputValue()), 0);
  await m.fill({ damage: '100' });
  await m.press('核对结算单');
  await m.dialog.getByText(/1,655/).first().waitFor();
  await m.press('返回修改');
  assert.equal(Number(await m.field('damage').inputValue()), 100);
  await m.dialog.getByRole('button', { name: '返回' }).click();
  assert.equal(Number(await m.field('water').inputValue()), 15);
  await m.press('下一步 · 交接结算');
  await m.idle();
  assert.equal(Number(await m.field('damage').inputValue()), 100);
  await m.press('核对结算单');
  await m.press('请选择实际方式');
  await m.press('现金');
  const failedBalances = [];
  m.page.on('response', (response) => {
    if (
      response.status() >= 400 &&
      new URL(response.url()).pathname.endsWith('/checkout-plan/balance')
    )
      failedBalances.push(response.status());
  });
  await m.press('确认已退款 ¥1,655.00');
  await m.page
    .getByText(/退房结算完成/)
    .first()
    .waitFor();
  await m.idle();
  await m.text('合同 · 终止', m.dialog).waitFor();
  await m.text('入住 · 已结束', m.dialog).waitFor();
  assert.deepEqual(failedBalances, []);
  assert.equal(await m.dialog.getByText('作废结算').count(), 0);
  await m.press('结算详情');
  await m.dialog.getByText(/1,655/).first().waitFor();
  await m.page.goBack();
  await m.idle();
  assert.equal(await m.field('damage').count(), 0);
  await m.page.reload();
  await m.idle();
  assert.equal(await m.field('damage').count(), 0);
  assert.equal(await m.text('确认已退款 ¥1,655.00').count(), 0);
  await d.go('/leases?view=handoverLog');
  await d.dialog.getByText(/1,655/).first().waitFor();
  await d.dialog.getByText(/1,655/).first().click();
  await d.dialog
    .getByText(/结算净额/)
    .first()
    .waitFor();
  await d.go('/bills?view=flows');
  for (const amount of [/1,655/, /3,600/])
    await d.page.getByText(amount).first().waitFor();
  await m.check();
  await d.check();
}
/** 桌面录入总表，在手机核对实际应付与删除门槛，不提交删除。 */
async function verifyUtilities(d, m) {
  await d.go('/apartments');
  await d.click('青松验收公寓');
  await d.click('公寓总表');
  await d.press('登记起始读数');
  const values = d.dialog.locator('input[type=number]');
  await values.nth(0).fill('10');
  await values.nth(1).fill('20');
  await d.press('保存起始读数');
  await d.click('确认保存');
  await d.press('登记总表读数');
  for (const [i, v] of ['15', '4', '45', '1'].entries())
    await values.nth(i).fill(v);
  await d.press('保存总表读数');
  await d.click('确认保存');
  await d.press('水电应付');
  await d.press('确认应付');
  assert.equal(await values.first().inputValue(), '45');
  await d.press('确认水电应付');
  await d.click('确认保存');
  await d.press('登记付款');
  assert.equal(Number(await d.field('amount').inputValue()), 45);
  await d.dialog.getByRole('button', { name: '返回' }).click();
  await d.press('查看应付单');
  await d.dialog.getByText(/回查公寓总表/).click();
  await d.press('抄表记录');
  await d.dialog
    .getByText(/起始读数/)
    .first()
    .waitFor();
  await d.check();
  await m.go('/expenses');
  await m.click('公寓总表');
  await m.press('水电应付');
  await m.dialog.getByText(/45.00/).first().waitFor();
  await m.check();
  await m.go('/apartments');
  await m.click('青松验收公寓');
  await m.text('总房间').waitFor();
  await m.text('拿房租期').waitFor();
  await m.click('房间速览');
  await m.page.getByText(/101/).first().waitFor();
  await m.page
    .getByRole('button', { name: '返回', exact: true })
    .first()
    .click();
  await m.text('公寓详情').waitFor();
  for (const label of ['数据管理', '数据迁移', '数据导入导出', '公寓高级设置'])
    assert.equal(await m.text(label).count(), 0);
  await m.click('经营设置');
  await m.click('公寓高级设置');
  await m.text('公寓高级设置', m.dialog).waitFor();
  await m.press('误录删除');
  const button = m.dialog.getByRole('button', { name: '永久删除公寓' });
  assert(await button.isDisabled());
  await m.dialog.getByLabel('输入完整公寓名称确认').fill('青松验收公寓');
  assert(await button.isDisabled());
  const code = await m.dialog
    .getByText('公寓编号', { exact: true })
    .locator('..')
    .locator(':scope > :last-child')
    .innerText();
  await m.dialog.getByLabel('输入公寓编号确认').fill(code);
  assert(await button.isDisabled());
  await m.dialog.getByRole('checkbox').check();
  assert(await button.isEnabled());
  await m.check();
}
async function verifySingleApartmentSettings(m) {
  for (const [path, action] of [
    ['/fees', '添加费用类型'],
    ['/preferences', '保存经营设置'],
  ]) {
    await m.go(path);
    await m.text('办理公寓 · 青松验收公寓').waitFor();
    await m.text(action).waitFor();
    assert.equal(await m.text('请选择公寓').count(), 0);
    await m.check();
  }
}

/** 在履租约退出预览可返回，收支复核不改变经营状态。 */
async function verifyExit(m) {
  await m.go('/contracts');
  await m.text('验收房东 · 经营中').waitFor();
  assert.equal(
    await m.page.getByText('青松验收公寓', { exact: true }).count(),
    1,
  );
  await m.click('青松验收公寓');
  await m.press('退出经营');
  await m.press('在履租约');
  await m.dialog.getByText(/101/).first().waitFor();
  await m.dialog.getByRole('button', { name: '返回' }).click();
  await m.press('下一步 · 登记收支');
  await date(m.page, 'exitedAt', '2026-01-01T09:00');
  await m.dialog.locator('input[type=number]').first().fill('120');
  await m.press('核对退出经营');
  await m.press('返回修改');
  assert.equal(
    await m.dialog.locator('input[type=number]').first().inputValue(),
    '120',
  );
  await m.check();
}
/** 已付支出回到流水，未付款从支出管理进入应付详情。 */
async function manualExpenses(d, m) {
  await d.go('/expenses');
  await d.click('登记支出');
  await d.text('所属公寓', d.dialog).waitFor();
  await d.fill({ category: '走廊灯维修', amount: '88.50' });
  await d.press('保存支出');
  await d.press('取消');
  assert.equal(await d.field('amount').inputValue(), '88.50');
  await d.press('保存支出');
  await d.press('确认保存');
  await d.text('应付详情', d.dialog).waitFor();
  await d.text('走廊灯维修', d.dialog).waitFor();
  await d.text('待付', d.dialog).waitFor();
  await d.go('/expenses');
  // 应付按到期日升序排列，早于今天的房东租金可能占满首页。
  const expense = d.text('走廊灯维修');
  const pager = d.page.getByRole('navigation', { name: '分页' });
  const next = pager.getByRole('button', { name: '下一页' });
  await d.page.getByRole('article').first().waitFor();
  for (let page = 2; !(await expense.isVisible()); page++) {
    if (!(await next.isVisible()) || !(await next.isEnabled())) break;
    await next.click();
    await pager.getByText('第 ' + page + ' 页 ·').waitFor();
  }
  await expense.waitFor();
  const card = d.page.getByRole('article').filter({ has: expense });
  await d.text('待付', card).waitFor();
  await card.getByText(/应付 ¥88\.50 · 已付 ¥0\.00/).waitFor();
  await card.getByRole('button').click();
  await d.text('剩余应付', d.dialog).waitFor();
  await d.text('¥88.50', d.dialog).waitFor();
  await m.go('/all');
  await m.click('登记支出');
  await m.field('category').waitFor();
  await m.dialog.getByRole('button', { name: '关闭' }).click();
  await m.page.waitForURL('**/all');
  await m.go('/bills?view=flows');
  await m.click('登记支出');
  await m.fill({ category: '公区保洁', amount: '68.50' });
  await m.dialog.getByLabel('已实际付款').check();
  await m.press('请选择实际方式');
  await m.press('现金');
  await m.press('保存支出');
  await m.press('确认保存');
  await m.dialog.waitFor({ state: 'hidden' });
  await m.page.reload();
  await m.page
    .getByText(/68[.]50/)
    .first()
    .waitFor();
  await m.check();
}
async function workOrder(m) {
  const submit = (name) =>
    m.dialog.getByRole('button', { name, exact: true }).click();
  await m.go('/orders');
  await m.text('暂无工单').waitFor();
  assert.equal(await m.text('暂无记录').count(), 0);
  await m.click('新建报修');
  await m.press('101');
  await m.press('下一步');
  await m.fill({ description: '检查门锁' });
  const description = await m.field('description').boundingBox();
  const submitOrder = await m.dialog
    .getByRole('button', { name: '提交工单' })
    .boundingBox();
  assert(
    Math.abs(description.x - submitOrder.x) < 1 &&
      Math.abs(description.width - submitOrder.width) < 1,
    '工单字段和提交按钮左右对齐',
  );
  await m.field('block').check();
  await m.dialog.getByRole('button', { name: '返回', exact: true }).click();
  assert.equal(await m.field('description').count(), 0);
  assert.equal(await m.text('提交工单', m.dialog).count(), 0);
  await m.press('下一步');
  assert.equal(await m.field('description').inputValue(), '检查门锁');
  assert(await m.field('block').isChecked());
  await m.dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await m.press('取消');
  assert.equal(await m.field('description').inputValue(), '检查门锁');
  assert(await m.field('block').isChecked());
  await m.field('block').uncheck();
  await m.press('提交工单');
  await m.text('维修 · 101').waitFor();
  assert.equal(await m.text('删除工单').count(), 0);
  await m.click('维修 · 101');
  await m.text('未登记', m.dialog).waitFor();
  await m.press('提交完工');
  await m.fill({ amount: '0' });
  await submit('提交完工');
  await m.text('¥0.00', m.dialog).waitFor();
  await m.press('验收通过');
  await submit('验收通过');
  await m.text('已完成').waitFor();
  await m.page.reload();
  await m.click('工单历史');
  await m.click('维修 · 101');
  await m.text('验收', m.dialog).waitFor();
  assert.match(await m.dialog.innerText(), /创建[\s\S]*完工[\s\S]*验收/);
  assert.equal(await m.text('删除工单', m.dialog).count(), 0);
  await m.check();
}

await scenario(async (client) => {
  const original = await client(1366),
    mobile = await client(375);
  const password = 'e2e-pass-123456';
  await original.login(process.env.TEST_ACCOUNT, password);
  await prepare(original);
  await mobile.login(process.env.TEST_ACCOUNT, password);
  await original.go('/apartments');
  await original.field('password').waitFor();
  await original.page.close();
  const desktop = await client(
    1366,
    await mobile.page.context().storageState(),
  );
  await verifyUtilities(desktop, mobile);
  await verifySingleApartmentSettings(mobile);
  await verifyExit(mobile);
  await checkout(desktop, mobile);
  await desktop.page.getByText(/3,600/).last().click();
  await desktop.text('流水详情', desktop.dialog).waitFor();
  await desktop.check();
  await mobile.go('/bills?view=flows');
  await mobile.click('上一月');
  await mobile.text('重置筛选').waitFor();
  await mobile.click('下一月');
  await mobile.page.getByText(/3,600/).first().waitFor();
  await mobile.click('筛选');
  await mobile.press('应用筛选');
  await mobile.check();
  await manualExpenses(desktop, mobile);
  await workOrder(mobile);
  const member = await client(375);
  await member.login(process.env.TEST_MEMBER, password);
  await member.go('/profile/users');
  await member.text('没有该平台权限').waitFor();
  await member.check();
});
