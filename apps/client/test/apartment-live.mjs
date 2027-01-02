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
  });
  assert.equal(await dialog.locator('input[name=reason]').count(), 0);
  await field('permissions').check();
  await press('保存角色');
  await dialog.getByText(/查看概览岗 · 0 人/).waitFor();
  await go('/profile/users');
  await dialog.getByText(/经营者 ·/).click();
  await press('个人配额');
  assert.equal(await field('apartments').inputValue(), '');
  assert.equal(await field('rooms').inputValue(), '');
  assert.equal(await dialog.getByText('指定上限', { exact: true }).count(), 0);
  await fill({
    apartments: '2',
    rooms: '10',
  });
  await press('保存配额');
  await root.page.getByRole('button', { name: '确认执行' }).click();
  await idle();
  await press('个人配额');
  await press('分配角色');
  await dialog.getByText('查看概览岗', { exact: true }).click();
  assert.equal(await dialog.locator('input[name=reason]').count(), 0);
  await press('保存授权');
  await idle();
  await go('/system/quota');
  await dialog.getByText(/经营者 ·/).waitFor();
  await press('调整默认配额');
  assert.equal(await dialog.getByRole('spinbutton').count(), 2);
  assert.equal(
    await dialog.getByRole('group', { name: '房间总数' }).count(),
    0,
  );
  assert.equal(await dialog.locator('input[name=reason]').count(), 0);
  assert.equal(await field('apartments').inputValue(), '0');
  assert.equal(await field('rooms').inputValue(), '50');
  for (const invalid of ['', '-1', '1.5']) {
    await field('rooms').fill(invalid);
    assert.equal(
      await field('rooms').evaluate((input) => input.validity.valid),
      false,
    );
  }
  await fill({ apartments: '3', rooms: '60' });
  await press('保存配额');
  await root.page.getByRole('button', { name: '确认执行' }).click();
  await press('调整默认配额');
  assert.equal(await field('rooms').inputValue(), '60');
  assert.equal(await field('apartments').inputValue(), '3');
  await root.page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: '单独设置' }).click();
  const usage = dialog.getByRole('button', { name: /经营者 ·/ });
  await usage.getByText('0 / 2', { exact: true }).waitFor();
  await usage.getByText('0 / 10', { exact: true }).waitFor();
  await usage.click();
  await dialog.getByText('配额详情', { exact: true }).waitFor();
  assert.equal(await dialog.getByText('调整配额', { exact: true }).count(), 0);
  assert.equal(await dialog.getByRole('spinbutton').count(), 2);
  assert.equal(await field('rooms').inputValue(), '10');
  await field('rooms').fill('');
  await press('保存配额');
  await root.page.getByRole('button', { name: '确认执行' }).click();
  await dialog.getByText('自有公寓', { exact: true }).waitFor();
  await dialog.getByText('0 / 60', { exact: true }).waitFor();
  await dialog.getByText('0 / 2', { exact: true }).waitFor();
  assert.equal(await field('rooms').inputValue(), '');
  assert.equal(await field('rooms').getAttribute('placeholder'), '默认');
  await dialog.getByText('系统默认 60 间', { exact: true }).waitFor();
  await dialog.locator('input[name="rooms"][value=""]:enabled').waitFor();
  await field('rooms').fill('60');
  await press('保存配额');
  await root.page.getByRole('button', { name: '确认执行' }).click();
  await dialog.getByText('自有公寓', { exact: true }).waitFor();
  await dialog.locator('input[name="rooms"][value="60"]:enabled').waitFor();
  assert.equal(await field('rooms').inputValue(), '60');
  await field('rooms').fill('10');
  await press('保存配额');
  await root.page.getByRole('button', { name: '确认执行' }).click();
  await dialog.getByText('自有公寓', { exact: true }).waitFor();
  await dialog.getByText('0 / 10', { exact: true }).waitFor();
  await dialog.locator('input[name="rooms"][value="10"]:enabled').waitFor();
  await root.page.keyboard.press('Escape');
  await usage.waitFor();
  await staff.login('13900000101', 'ApartmentPass123');
  await staff.go('/profile/system');
  await staff.page
    .getByText('用户总数', { exact: true })
    .locator('..')
    .getByText('2', { exact: true })
    .waitFor();
  assert.equal(await staff.text('系统用户').count(), 0);
  await staff.go('/profile/users');
  await staff.text('没有该平台权限').waitFor();
  await staff.go('/');
  await staff.page.getByTitle('经营范围').click();
  await staff.click('公寓管理');
  await staff.click('新建公寓');
  async function selectRegion(label, value) {
    await staff.page
      .getByRole('button', { name: new RegExp('^' + label + '，') })
      .click();
    await staff.page.getByRole('option', { name: value, exact: true }).click();
  }
  await selectRegion('省', '北京市');
  await selectRegion('区县', '朝阳区');
  await selectRegion('省', '广东省');
  await staff.page.getByRole('button', { name: '市，请选择' }).waitFor();
  await selectRegion('市', '东莞市');
  await selectRegion('区县', '寮步镇');
  await staff.check();
  await staff.fill({
    name: '跨端测试公寓',
    addressDetail: '验收路 1 号',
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
  for (const name of ['省，广东省', '市，东莞市', '区县，寮步镇'])
    await staff.page.getByRole('button', { name, exact: true }).waitFor();
  assert.equal(await staff.field('addressDetail').inputValue(), '验收路 1 号');
  await selectRegion('市', '广州市');
  await staff.page.getByRole('button', { name: '区县，请选择' }).waitFor();
  await selectRegion('区县', '天河区');
  assert.equal(await staff.field('water').inputValue(), '4.5');
  assert.equal(await staff.field('power').inputValue(), '1.2');
  await staff.fill({ water: '4.8' });
  await staff.press('保存档案');
  await staff.idle();
  await staff.page.reload();
  await staff.text('验收路 1 号').waitFor();
  assert.equal(
    await staff.page.getByText(/广东省广州市天河区验收路/).count(),
    0,
  );
  await staff.page
    .getByRole('button', { name: '编辑档案', exact: true })
    .click();
  for (const name of ['省，广东省', '市，广州市', '区县，天河区'])
    await staff.page.getByRole('button', { name, exact: true }).waitFor();
  assert.equal(await staff.field('addressDetail').inputValue(), '验收路 1 号');
  await staff.dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await staff.text('4.8').waitFor();
  await staff.text('1.2').waitFor();
  await staff.go('/');
  await staff.page.waitForURL((url) => url.pathname === '/');
  const selected = staff.page.getByTitle('跨端测试公寓', { exact: true });
  await selected.waitFor();
  assert.equal(await staff.page.getByTitle('经营范围').count(), 0);
  await staff.page.reload();
  await selected.waitFor();
  assert.equal(await staff.page.getByTitle('经营范围').count(), 0);
  await go('/profile/platformApts');
  const apartment = dialog
    .locator('summary')
    .filter({ hasText: '跨端测试公寓' });
  await apartment.getByText('使用中', { exact: true }).waitFor();
  await apartment.getByText('验收路 1 号', { exact: true }).waitFor();
  await apartment.click();
  await dialog.getByText('经营访问权限', { exact: true }).waitFor();
  await root.check();
  await staff.check();
});
