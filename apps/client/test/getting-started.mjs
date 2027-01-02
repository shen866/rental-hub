import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

await scenario(
  async (client) => {
    for (const width of [320, 1366]) {
      const { page, go, check, click, text, dialog } = await client(width);
      await page.emulateMedia({
        colorScheme: width === 320 ? 'dark' : 'light',
      });
      let id = 'owner';
      let choices = [];
      const writes = [];
      await page.route('**/staff/auth/**', (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.split('/auth/')[1];
        const data = {
          profile: { id, username: id },
          access: { id, username: id, grants: [], apartments: 1, owned: 0 },
          'operating-scope/resolve': { accountId: id, apartments: [] },
          'workspace/summary': { scopeCount: 0, apartments: [] },
          'workspace/rooms': { items: [] },
          apartments: choices,
          'apartment-groups': [],
          invitations:
            id === 'owner'
              ? []
              : [
                  {
                    id: 'invite',
                    name: '样例公寓',
                    inviter: '管理员',
                    roles: ['管家'],
                    expiresAt: '2030-01-01T00:00:00Z',
                  },
                ],
        };
        if (
          request.method() !== 'GET' &&
          ![
            'operating-scope/resolve',
            'workspace/summary',
            'workspace/rooms',
          ].includes(path)
        )
          writes.push(path);
        return route.fulfill({ json: { data: data[path] } });
      });
      await go('/login');
      await page.evaluate(() => localStorage.setItem('token', 'test'));
      await go('/');
      await text('签约接管').waitFor();
      await page.getByRole('link', { name: '菜单', exact: true }).click();
      await click('成员与岗位');
      await text('选择公寓', dialog).waitFor();
      await page.mouse.click(8, 8);
      await dialog.waitFor({ state: 'hidden' });
      await page.getByLabel('搜索功能').waitFor();
      await page.goBack();
      await text('签约接管').waitFor();
      await check();
      await click('受邀加入');
      await click('加入公寓');
      await text('暂无有效邀请', dialog).waitFor();
      await page.keyboard.press('Escape');
      await click('自己经营');
      await click('新建公寓');
      await text('公寓信息', dialog).waitFor();
      await page.keyboard.press('Escape');
      await click('跳过引导');
      await go('/');
      await text('查看新手引导').waitFor();
      await click('查看新手引导');
      await text('签约接管').waitFor();
      await click('跳过引导');
      const picker = page.getByTitle('经营范围');
      await picker.click();
      await dialog.getByText(/暂无公寓，可在/).waitFor();
      await click('公寓管理', dialog);
      await click('新手引导');
      await text('签约接管', dialog).waitFor();
      await check();
      await click('受邀加入', dialog);
      await click('加入公寓', dialog);
      await text('暂无有效邀请', dialog).waitFor();
      id = 'member';
      await go('/');
      await text('核对岗位').waitFor();
      await click('加入公寓');
      await text('获授权限', dialog).waitFor();
      await check();
      choices = [
        {
          apartmentId: 'a',
          name: '样例公寓',
          addressDetail: '甲路 1 号',
          role: '管家',
        },
      ];
      await go('/');
      await text('切换公寓组合').waitFor();
      assert.equal(await text('跳过引导').count(), 0);
      await page.getByTitle('样例公寓').waitFor();
      assert.equal(await picker.count(), 0);
      choices.push({ apartmentId: 'b', name: '另一栋', role: '财务' });
      await go('/');
      await picker.click();
      await text('另一栋', dialog).waitFor();
      await text('岗位 · 管家', dialog).waitFor();
      await text('甲路 1 号', dialog).waitFor();
      await click('岗位 · 管家', dialog);
      await picker.getByText('样例公寓').waitFor();
      await picker.click();
      await dialog
        .getByRole('button', { pressed: true, name: /样例公寓/ })
        .waitFor();
      await click('管理组合', dialog);
      await page.waitForURL('**/apartment-groups');
      await check();
      assert.deepEqual(writes, []);
    }
  },
  { offline: true },
);
