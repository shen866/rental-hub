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
    await user.go('/leases');
    await user.click('删除验收公寓 · 101');
    await user.text('相关信息', user.dialog).waitFor();
    await user.check();
  }
  assert.equal(await staff.text('删除租约').count(), 0);
  const writes = [];
  owner.page.on('request', (r) => {
    if (r.method() === 'DELETE' || r.url().endsWith('/batch-delete'))
      writes.push(r.url());
  });
  await owner.press('删除租约');
  await owner.dialog.getByText(/无法恢复/).waitFor();
  await owner.press('取消');
  await owner.text('删除租约', owner.dialog).waitFor();
  await owner.dialog.getByRole('button', { name: '查看租约' }).click();
  await owner.press('租客档案');
  await owner.press('删除租客');
  await owner.dialog.getByText(/全部租约/).waitFor();
  await owner.press('取消');
  assert.equal(writes.length, 0);
  await owner.go('/rooms?view=manage');
  await owner.press('全选');
  const filter = owner.dialog.getByLabel('搜索房号');
  await filter.fill('101');
  await owner.text('取消筛选或移除筛选外的选择后可删除').waitFor();
  assert.equal(await owner.text('批量删除').count(), 0);
  await filter.fill('');
  await owner.press('批量删除');
  await owner.dialog.getByText(/2 间房 · 101、102/).waitFor();
  await owner.check();
  await owner.press('永久删除');
  await owner.text('尚未录入房间').waitFor();
  assert.equal(writes.length, 1);
  await owner.check();
});
