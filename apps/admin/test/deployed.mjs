import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

// 只接受临时环境的无公寓管理员。登录会替换原有会话。
const base = process.env.TEST_APP_ORIGIN;
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+(?:\/[A-Za-z0-9_-]+)*$/);
const { account, password } = JSON.parse(readFileSync(0, 'utf8'));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400)
      errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === new URL(base).origin
      ? route.continue()
      : route.abort(),
  );
  await page.goto(base + '/profile/users');
  await page.waitForURL(base + '/login?admin=users');
  await page.locator('[name=account]').fill(account);
  await page.locator('[name=password]').fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL(base + '/admin/accounts/users');
  await page.getByText('用户列表', { exact: false }).waitFor();
  await page.reload();
  await page.getByText('用户列表', { exact: false }).waitFor();
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page.goto(base + '/admin');
  await page.waitForURL(base + '/admin/');
  await page.getByRole('link', { name: '切换到经营端' }).click();
  await page.waitForURL(base + '/');
  await page.getByText('开始管理公寓').waitFor();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: '菜单', exact: true }).click();
  await page.waitForURL(base + '/all');
  await page.getByRole('link', { name: '切换到管理端' }).click();
  await page.waitForURL(base + '/admin/');
  await page.getByText('系统运维', { exact: true }).click();
  await page.waitForURL(base + '/admin/ops');
  await page.getByText('运行正常', { exact: true }).waitFor();
  await page.getByText('已就绪', { exact: true }).waitFor();
  await page.getByText('数据库备份', { exact: true }).waitFor();
  if (process.env.TEST_RELEASE) {
    await page.getByText(process.env.TEST_RELEASE, { exact: true }).waitFor();
    for (const [task, result] of [
      ['发布或回滚', '成功'],
      ['数据库备份', '成功'],
      ['隔离恢复核对', '暂无记录'],
    ]) {
      await page
        .getByText(task, { exact: true })
        .locator('../..')
        .getByText(result, { exact: true })
        .waitFor();
    }
  }
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByText('系统审计', { exact: true }).click();
  await page.getByText(/最近 100 条平台操作/).waitFor();
  await page.goto(base + '/system/model-config');
  await page.waitForURL(base + '/admin/services/ai/models');
  await page.getByText('暂无服务商').waitFor();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL(base + '/admin/services/ai');
  await page.getByText('智能助手', { exact: true }).waitFor();
  await page.goto(base + '/profile/account');
  await page.locator('dialog[open]').waitFor();
  await page.goto(base + '/system/not-registered');
  await page.getByText('页面不存在').waitFor();
  await page.goto(base + '/admin/not-registered');
  await page.getByText('页面不存在').waitFor();
  assert.deepEqual(errors, []);
  console.log('双端实机入口、回跳、无公寓管理员、个人资料和未知路径验证通过');
} finally {
  await browser.close();
}
