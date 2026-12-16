import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const catalog = [
  { group: '用户管理', key: 'accounts', label: '查看用户', requires: [] },
  {
    group: '用户管理',
    key: 'status',
    label: '停用与恢复用户',
    requires: ['accounts'],
  },
  { group: '操作日志', key: 'audit', label: '查看操作日志', requires: [] },
  {
    group: '操作日志',
    key: 'exportAudit',
    label: '导出日志',
    requires: ['audit'],
  },
];
/** 全屏页使用居中返回栏，抽屉的标题与关闭按钮距左右各 16px。 */
async function verifyHeader(page, title, width) {
  const header = page
    .getByRole('dialog', { name: title, exact: true })
    .locator('header');
  const metrics = await header.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const frame = el.closest('[role=dialog]').getBoundingClientRect();
    const heading = el.querySelector('h1,h2').getBoundingClientRect();
    const action = el.querySelector('button');
    const button = action.getBoundingClientRect();
    return {
      height: box.height,
      centered:
        Math.abs(heading.left + heading.right - frame.left - frame.right) < 1,
      left: Math.round(heading.left - frame.left),
      right: Math.round(frame.right - button.right),
      label: action.getAttribute('aria-label'),
      back: button.right <= heading.left,
      accessible: button.width >= 44 && button.height >= 44,
    };
  });
  assert.ok(metrics.accessible);
  if (width < 1024) {
    assert.equal(metrics.height, 52);
    assert.ok(metrics.centered && metrics.back);
    assert.equal(metrics.label, '返回');
  } else {
    assert.equal(metrics.height, 60);
    assert.equal(metrics.left, 16);
    assert.equal(metrics.right, 16);
    assert.equal(metrics.label, '关闭' + title);
  }
}
try {
  for (const width of [320, 390, 768, 1440]) {
    for (const colorScheme of ['light', 'dark']) {
      const page = await browser.newPage({
        viewport: { width, height: 820 },
        colorScheme,
      });
      page.setDefaultTimeout(3500);
      const readonly =
        (width === 320 || width === 1440) === (colorScheme === 'dark');
      let failOnce = width === 390 && !readonly;
      const role = {
        id: 'role',
        name: '运营主管',
        description: '负责日常巡查与用户管理。',
        permissions: ['accounts', 'status'],
        assigned: 12,
      };
      const user = { initialized: true, id: 'test', username: '合成账号' };
      const grants = readonly
        ? width < 768
          ? ['roles', 'roleEdit']
          : ['roles']
        : ['admin'];
      await page.addInitScript((u) => {
        localStorage.setItem('token', 'mock');
        localStorage.setItem('user', JSON.stringify(u));
      }, user);
      const writes = [];
      const errors = [];
      page.on('pageerror', (e) => errors.push(e));
      await page.route('**/*', (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        if (path.startsWith('/api/')) {
          let data = path.endsWith('/auth/access') ? { grants } : user;
          if (path.endsWith('/platform/roles')) {
            if (req.method() !== 'GET') {
              if (failOnce) {
                failOnce = false;
                return route.fulfill({
                  status: 400,
                  json: { message: '角色保存失败' },
                });
              }
              const input = req.postDataJSON();
              writes.push(input);
              role.permissions = input.permissions;
            }
            data = {
              roles: [
                role,
                {
                  ...role,
                  id: 'empty',
                  name: '空角色',
                  permissions: [],
                  assigned: 0,
                },
              ],
              catalog,
            };
          }
          return route.fulfill({ json: { data } });
        }
        const file = path.startsWith('/assets/') ? path : '/index.html';
        return route.fulfill({
          body: readFileSync(new URL('../dist' + file, import.meta.url)),
          contentType: file.endsWith('.js')
            ? 'text/javascript'
            : file.endsWith('.css')
              ? 'text/css'
              : 'text/html',
        });
      });
      const exact = (text) => page.getByText(text, { exact: true });
      const button = (name) => page.getByRole('button', { name, exact: true });
      const exitPanel = (title) =>
        page
          .getByRole('dialog', { name: title, exact: true })
          .getByRole('button', {
            name: width < 1024 ? '返回' : '关闭' + title,
            exact: true,
          })
          .click();
      await page.goto('http://fixture.test/platform/roles');
      await exact('自定义角色 2 个').waitFor();
      await exact('内置').waitFor();
      const assigned = button('查看角色详情 运营主管');
      const empty = button('查看角色详情 空角色');
      assert.equal(await button('删除角色').count(), readonly ? 0 : 1);
      if (!readonly && width === 320) {
        await assigned.focus();
        await page.keyboard.press('Tab');
        assert.equal(
          await page.evaluate(() => document.activeElement.textContent.trim()),
          '复制角色',
        );
        await page.keyboard.press('Enter');
        await exact('新建系统角色').waitFor();
        assert.equal(await page.locator('#name').inputValue(), '运营主管副本');
        await exitPanel('新建系统角色');
      }
      if (!readonly && width === 1440) {
        const box = await empty.boundingBox();
        const y = box.y + box.height / 2;
        await page.mouse.move(box.x + box.width - 20, y);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width - 270, y, { steps: 12 });
        await page.mouse.up();
        await button('删除角色').click();
        await exact('删除角色 · 空角色').waitFor();
        assert.equal(await exact('角色详情').count(), 0);
        await exitPanel('删除角色 · 空角色');
      }
      await assigned.press('Enter');
      await page
        .getByRole('dialog')
        .getByText('12 人', { exact: true })
        .waitFor();
      assert.equal(await exact('导出日志').count(), 0);
      await verifyHeader(page, '角色详情', width);
      await exact('敏感').waitFor();
      await exact('全部').click();
      await exact('导出日志').waitFor();
      assert.equal(await exact('未授权').count(), 2);
      assert.ok(
        await page
          .getByRole('dialog')
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      if (readonly) {
        await page.getByText(/仅可查看/).waitFor();
        assert.equal(await button('编辑角色').count(), 0);
        await exitPanel('角色详情');
        await empty.click();
        await exact('此角色尚未授权').waitFor();
      } else {
        await button('编辑角色').click();
        await verifyHeader(page, '编辑角色', width);
        await page
          .locator('form')
          .getByText('查看用户', { exact: true })
          .click();
        await page
          .locator('form')
          .getByText('导出日志', { exact: true })
          .click();
        if (width === 320) {
          await exitPanel('编辑角色');
          await button('继续填写').click();
          await page.getByPlaceholder('搜索权限').fill('不存在');
          await exact('没有匹配的权限').waitFor();
        }
        await page.locator('#reason').fill('职责调整');
        await button('保存角色').click();
        await exact('新增 2 项').waitFor();
        await exact('移除 2 项').waitFor();
        await exact('影响 12 位用户').waitFor();
        await button('确定').click();
        if (width === 390) {
          await exact('角色保存失败').waitFor();
          assert.equal(await page.locator('#reason').inputValue(), '职责调整');
          await button('保存角色').click();
          await button('确定').click();
        }
        await button('编辑角色').waitFor();
        assert.equal(writes.length, 1);
        assert.deepEqual(writes[0].permissions.sort(), [
          'audit',
          'exportAudit',
        ]);
        await exact('已授权').click();
        await exact('导出日志').waitFor();
        assert.equal(await exact('查看用户').count(), 0);
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width, colorScheme, 'ok');
    }
  }
} finally {
  await browser.close();
}
