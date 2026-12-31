import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

await scenario(
  async (client) => {
    for (const width of [320, 1366]) {
      const { page, go, click, dialog, field, check, text } =
        await client(width);
      await page.emulateMedia({
        colorScheme: width === 320 ? 'dark' : 'light',
      });
      const user = {
        id: 'user',
        username: '租赁运营团队'.repeat(6),
        account: '13900000000',
        smsRegistered: true,
        phone: '13800001111',
        owned: 2,
        joined: 1,
        grants: [],
        roleNames: [],
      };
      await page.route('**/staff/auth/**', (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.split('/auth/')[1];
        if (path === 'profile' && request.method() !== 'GET')
          Object.assign(user, request.postDataJSON());
        return route.fulfill({
          json: { data: ['access', 'profile'].includes(path) ? user : [] },
        });
      });
      await go('/login');
      await page.evaluate(() => localStorage.setItem('token', 'test'));
      await go('/profile');
      await text('个人账号').waitFor();
      await check();
      assert.equal(await text('系统设置').count(), 0);
      for (const label of [
        '我的公寓',
        '公寓管理',
        '切换公寓',
        '公寓组合',
        '加入公寓',
        '新手引导',
      ])
        assert.equal(await text(label).count(), 0);
      await text('139****0000').waitFor();
      assert.equal(await text('138****1111').count(), 0);
      assert.equal(await text('联系电话').count(), 0);
      assert.equal(await text('登录密码').count(), 0);
      await click('更改手机号');
      await text('绑定或更换手机', dialog).waitFor();
      await page.keyboard.press('Escape');
      await click('修改密码');
      await text('修改密码', dialog).waitFor();
      await page.keyboard.press('Escape');
      await click('编辑信息');
      assert.equal(await field('phone').count(), 0);
      await field('username').fill('未保存');
      await dialog.getByRole('button', { name: '关闭', exact: true }).click();
      await click('编辑信息');
      assert.equal(await field('username').inputValue(), user.username);
      await field('username').fill('新名称');
      await click('保存', dialog);
      await page.waitForURL('**/profile');
      await text('新名称').waitFor();
      assert.equal(user.phone, '13800001111');
      await text('139****0000').waitFor();
      await click('编辑信息');
      await dialog.getByRole('button', { name: '关闭', exact: true }).click();
      await page.waitForURL('**/profile');
      user.smsRegistered = false;
      user.account = 'demo';
      user.phone = null;
      await go('/profile/security');
      await text('绑定手机号').waitFor();
      assert.equal(await text('更改手机号').count(), 0);
      await text('demo').waitFor();
      const account = page.getByRole('article').filter({ hasText: '个人账号' });
      const exit = account.getByRole('button', {
        name: '退出登录',
        exact: true,
      });
      const switchAccount = account.getByRole('button', {
        name: '切换账号',
        exact: true,
      });
      const switchButton = await switchAccount.boundingBox();
      const card = await account.boundingBox();
      const button = await exit.boundingBox();
      assert.ok(card && button && switchButton);
      assert.equal(button.y, switchButton.y);
      assert.equal(button.width, switchButton.width);
      assert.ok(switchButton.x + switchButton.width < button.x);
      assert.ok(
        switchButton.x >= card.x &&
          button.x + button.width <= card.x + card.width,
      );
      await go('/all');
      assert.equal(await text('系统设置').count(), 0);
      await go('/system');
      await text('没有平台管理权限').waitFor();
      user.grants = ['audit'];
      user.roleNames = ['审计员'];
      await page.route('**/platform/audits', (route) =>
        route.fulfill({
          json: {
            data: [
              {
                action: 'quota.apartment',
                summary: '成员 -1',
                actorId: 'admin',
                targetId: 'apartment',
                createdAt: '2026-01-01T00:00:00Z',
                reason: '',
              },
            ],
          },
        }),
      );
      await go('/profile');
      await text('个人中心').waitFor();
      assert.equal(await text('系统设置').count(), 0);
      await go('/all');
      await page.getByLabel('搜索功能').fill('系统');
      await click('系统设置');
      await page.waitForURL('**/admin/');
      await text('系统审计').waitFor();
      assert.equal(await dialog.count(), 0);
      assert.equal(await text('系统用户').count(), 0);
      await click('系统审计');
      await dialog.getByText(/最近 100 条平台操作/).waitFor();
      await dialog.getByText(/成员 不限/).waitFor();
      await check();
      await page.keyboard.press('Escape');
      await page.waitForURL('**/admin/');
      await page.getByRole('button', { name: '返回', exact: true }).click();
      await page.waitForURL('**/all');
      assert.equal(await page.getByLabel('搜索功能').inputValue(), '系统');
      await go('/profile/system');
      await page.waitForURL('**/admin/');
      await text('系统审计').waitFor();
      await go('/profile/users');
      await text('没有该平台权限').waitFor();
      await go('/profile');
      await switchAccount.click();
      await page.waitForURL('**/login');
      await field('account').waitFor();
      await page.evaluate(() => localStorage.setItem('token', 'test'));
      await go('/profile');
      await exit.click();
      await page.waitForURL('**/login');
      await field('account').waitFor();
      await check();
    }
  },
  { offline: true },
);
