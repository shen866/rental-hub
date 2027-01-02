import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

await scenario(async (client) => {
  const staff = await client(1366);
  const owner = await client(375);
  for (const [user, account] of [
    [staff, process.env.TEST_MEMBER],
    [owner, process.env.TEST_ACCOUNT],
  ]) {
    await user.login(account, 'e2e-pass-123456');
    await user.go('/apartments?apt=' + process.env.TEST_APARTMENT);
    await user.text('高级设置').waitFor();
    for (const label of [
      '数据管理',
      '数据迁移',
      '数据导入导出',
      '公寓高级设置',
    ])
      assert.equal(await user.text(label).count(), 0);
    await user.click('高级设置');
    await user.text('出账与抄表').waitFor();
    if (user === staff) assert.equal(await user.text('删除公寓').count(), 0);
    else {
      await user.press('删除公寓');
      assert(
        await user.dialog
          .getByRole('button', { name: '永久删除公寓' })
          .isDisabled(),
      );
      await user.check();
    }
    await user.go('/all');
    await user.click('数据导入导出');
    await user.text('选择公寓').waitFor();
    await user.text('删除验收公寓', user.dialog).waitFor();
    assert.equal(await user.text('按栋迁出').count(), user === owner ? 1 : 0);
    await user.check();
    await user.go('/leases');
    await user.click('101 · 删除验收公寓');
    await user.text('相关信息', user.dialog).waitFor();
    await user.check();
  }
  assert.equal(await staff.text('删除租约').count(), 0);
  assert.equal(await staff.text('误录处理').count(), 0);
  await staff.dialog
    .getByRole('button', { name: '合同信息', exact: true })
    .click();
  await staff.press('租客档案');
  await staff.text('姓名', staff.dialog).waitFor();
  assert.equal(await staff.text('删除租客').count(), 0);
  assert.equal(await staff.text('误录处理').count(), 0);
  await staff.go('/rooms?view=manage');
  await staff.press('全选');
  await staff.text('已选 2 间', staff.dialog).waitFor();
  assert.equal(await staff.text('批量删除').count(), 0);
  await staff.press('取消全选');
  await staff.press('101');
  await staff.text('已选 1 间', staff.dialog).waitFor();
  assert.equal(await staff.text('删除房间').count(), 0);
  assert.equal(await staff.text('误录处理').count(), 0);
  await staff.press('详情');
  await staff.press('抄表记录');
  for (const name of ['水表', '电表']) {
    await staff.text(name, staff.dialog).first().waitFor();
    assert.equal(await staff.text('删除' + name + '读数').count(), 0);
  }
  const apt = process.env.TEST_APARTMENT;
  await staff.go('/contracts?apt=' + apt + '&item=' + process.env.TEST_MASTER);
  await staff.text('实际接管', staff.dialog).waitFor();
  assert.equal(await staff.text('删除拿房合同').count(), 0);
  assert.equal(await staff.text('误录处理').count(), 0);
  await staff.go('/orders?apt=' + apt);
  await staff.page
    .getByText(/验收维修水管/)
    .first()
    .click();
  await staff.text('维修成本', staff.dialog).waitFor();
  await staff.text('未登记', staff.dialog).waitFor();
  assert.equal(await staff.text('删除工单').count(), 0);
  assert.equal(await staff.text('误录处理').count(), 0);
  await staff.go('/rooms?filter=reserved');
  await staff.page
    .getByText(/匹配 1 间/)
    .first()
    .waitFor();
  await staff.page
    .getByRole('button', { name: /102.*已预订/ })
    .first()
    .click();
  await staff.press('预订详情');
  await staff.text('删除验收公寓 · 未分层 · 102', staff.dialog).waitFor();
  await staff.text('房间详情', staff.dialog).waitFor();
  assert.equal(await staff.text('删除预订').count(), 0);
  assert.equal(await staff.text('误录处理').count(), 0);

  const viewer = await client(390);
  await viewer.login(process.env.TEST_VIEWER, 'e2e-pass-123456');
  await viewer.go('/apartments?apt=' + apt);
  await viewer.page
    .getByText(/^水费（元\/吨）/)
    .first()
    .waitFor();
  for (const label of [
    '公寓数据管理',
    '数据管理',
    '总房间',
    '待收金额',
    '业务办理',
  ])
    assert.equal(await viewer.text(label).count(), 0);
  assert.equal(
    await viewer.page.getByRole('button', { name: '编辑档案' }).count(),
    0,
  );
  await viewer.go('/profile/security');
  await viewer.click('退出登录');
  const loggedOut = async () => {
    await viewer.field('account').waitFor();
    assert.equal(new URL(viewer.page.url()).pathname, '/login');
    assert.equal(await viewer.page.getByText(/删除验收公寓/).count(), 0);
  };
  await loggedOut();
  await viewer.page.goBack();
  await loggedOut();
  await viewer.go('/apartments?apt=' + apt);
  await viewer.page.reload();
  await loggedOut();
  await viewer.check();
  await staff.check();
  const writes = [];
  owner.page.on('request', (r) => {
    if (r.method() === 'DELETE' || r.url().endsWith('/batch-delete'))
      writes.push(r.url());
  });
  assert.equal(await owner.text('删除租约').count(), 0);
  await owner.press('误录处理');
  await owner.text('查找原收付款流水').waitFor();
  assert.equal(await owner.text('永久删除').count(), 0);
  await owner.press('确属误录，核对删除');
  await owner.text('删除租约', owner.dialog).waitFor();
  await owner.dialog.getByText(/无法恢复/).waitFor();
  await owner.press('取消');
  await owner.text('误录处理', owner.dialog).waitFor();
  await owner.dialog
    .getByRole('button', { name: '合同信息', exact: true })
    .click();
  await owner.press('租客档案');
  await owner.press('误录处理');
  await owner.press('确属误录，核对删除');
  await owner.text('删除租客', owner.dialog).waitFor();
  await owner.dialog.getByText(/全部租约/).waitFor();
  await owner.press('取消');
  assert.equal(writes.length, 0);
  await owner.go('/owners?apt=' + apt);
  await owner.text('编辑档案').waitFor();
  assert.equal(
    await owner.page.getByRole('button', { name: /删除/ }).count(),
    0,
  );
  await owner.click('编辑档案');
  await owner.text('编辑房东档案', owner.dialog).waitFor();
  assert.equal(
    await owner.dialog.getByRole('button', { name: /删除/ }).count(),
    0,
  );
  await owner.go('/rooms?view=manage');
  await owner.press('全选');
  const filter = owner.dialog.getByLabel('搜索房号');
  await filter.fill('101');
  await owner.text('取消筛选或移除筛选外的选择后可删除').waitFor();
  assert.equal(await owner.text('批量删除').count(), 0);
  assert.equal(await owner.text('误录处理').count(), 0);
  await filter.fill('');
  await owner.press('误录处理');
  await owner.press('确属误录，核对删除');
  await owner.text('批量删除', owner.dialog).waitFor();
  await owner.dialog.getByText(/2 间房 · 101、102/).waitFor();
  await owner.check();
  await owner.press('永久删除');
  await owner.text('尚未录入房间').waitFor();
  assert.equal(writes.length, 1);
  await owner.check();
});
