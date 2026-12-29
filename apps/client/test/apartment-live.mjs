import assert from 'node:assert/strict';
import { scenario } from './session.mjs';
await scenario(async (client) => {
  const root = await client(1366),
    staff = await client(375);
  const { go, press, fill, idle, dialog, field } = root;
  await root.login('13900000100', 'ApartmentPass123');
  await go('/profile/rolesAdmin');
  await press('新建角色');
  await fill({
    name: '查看概览岗',
    description: '仅查看概览',
    reason: '测试授权',
  });
  await field('permissions').check();
  await press('保存角色');
  await dialog.getByText(/查看概览岗 · 0 人/).waitFor();
  await go('/profile/users');
  await dialog.getByText(/经营者 ·/).click();
  await press('个人配额');
  for (const name of ['公寓数', '每寓成员', '每寓房间']) {
    await dialog
      .getByRole('group', { name, exact: true })
      .getByRole('button', { name: '指定上限' })
      .click();
  }
  await fill({
    apartments: '2',
    members: '5',
    rooms: '10',
    reason: '分配经营额度',
  });
  await press('保存配额');
  await idle();
  await press('个人配额');
  await press('分配角色');
  await dialog.getByText('查看概览岗', { exact: true }).click();
  await fill({ reason: '分配角色' });
  await press('保存授权');
  await idle();
  await staff.login('13900000101', 'ApartmentPass123');
  await staff.go('/profile/system');
  await staff.dialog.getByText(/2 用户/).waitFor();
  assert.equal(await staff.text('系统用户').count(), 0);
  await staff.go('/profile/users');
  await staff.text('没有该平台权限').waitFor();
  await staff.go('/profile');
  await staff.click('公寓管理');
  await staff.click('新建公寓');
  await staff.fill({
    name: '跨端测试公寓',
    address: '验收路 1 号',
    water: '4.5',
    power: '1.2',
  });
  await staff.press('下一步 · 初始化房间');
  await staff.idle();
  await staff.page.waitForURL(
    (url) =>
      url.pathname === '/rooms' &&
      url.searchParams.get('view') === 'initialize',
  );
  await staff.go('/apartments');
  await staff.click('跨端测试公寓');
  await staff.page
    .getByRole('button', { name: '编辑档案', exact: true })
    .click();
  assert.equal(await staff.field('water').inputValue(), '4.5');
  assert.equal(await staff.field('power').inputValue(), '1.2');
  await staff.fill({ water: '4.8' });
  await staff.press('保存档案');
  await staff.idle();
  await staff.page.reload();
  await staff.text('4.8').waitFor();
  await staff.text('1.2').waitFor();
  await staff.go('/');
  await staff.page.waitForURL((url) => url.pathname === '/');
  const selected = staff.page.getByRole('button', {
    name: '跨端测试公寓',
    exact: true,
  });
  await selected.waitFor();
  await staff.page.reload();
  await selected.waitFor();
  await go('/profile/platformApts');
  await dialog.getByText(/跨端测试公寓 · 使用中/).waitFor();
  await root.check();
  await staff.check();
});
