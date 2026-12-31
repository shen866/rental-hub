import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

await scenario(
  async (client) => {
    for (const width of [390, 1366]) {
      const { page, go, click, text, dialog, check } = await client(width);
      const apartments = [{ apartmentId: 'a', name: '青禾公寓' }];
      const group = {
        id: 'g',
        name: '自营公寓',
        version: 1,
        apartments,
        apartmentCount: 1,
      };
      const writes = [];
      await page.route('**/staff/auth/**', (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname.split('/auth/')[1];
        if (req.method() !== 'GET' && path.startsWith('apartment-groups'))
          writes.push(path);
        const data = {
          profile: { id: 'owner', username: '管理人' },
          apartments,
          'apartment-groups': [group],
          'workspace/summary': { scopeCount: 1, apartments },
        };
        return route.fulfill({ json: { data: data[path] } });
      });
      await go('/login');
      await page.evaluate(() => localStorage.setItem('token', 'test'));
      await go('/apartment-groups');
      await click('编辑');
      for (const dismiss of [
        () => page.mouse.click(8, 8),
        () => page.keyboard.press('Escape'),
        () => dialog.getByRole('button', { name: '返回', exact: true }).click(),
      ]) {
        await click('重命名', dialog);
        const input = dialog.getByRole('textbox');
        assert.equal(await input.inputValue(), group.name);
        await input.fill('未保存的名称');
        await dismiss();
        await text('编辑组合', dialog).waitFor({ timeout: 2000 });
        await text(group.name, dialog).waitFor();
        await text('青禾公寓', dialog).waitFor();
      }
      await page.mouse.click(8, 8);
      await dialog.waitFor({ state: 'hidden' });
      await click('编辑');
      await click('重命名', dialog);
      await dialog.getByRole('button', { name: '关闭', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      assert.deepEqual(writes, []);
      await check();
    }
  },
  { offline: true },
);
