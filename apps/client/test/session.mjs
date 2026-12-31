import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

/** 只允许访问当前测试的本地服务。静态资源始终来自本次生产构建。 */
export async function scenario(run, { offline = false } = {}) {
  const origin = offline
    ? 'http://127.0.0.1:5276'
    : process.env.TEST_APP_ORIGIN;
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  const errors = [];
  /** 各岗位默认独立登录，同一次登录的多视口测试可显式传入内存中的浏览器状态。 */
  async function client(width = 390, storageState) {
    const mobile = width < 768;
    const page = await browser.newPage({
      storageState,
      viewport: { width, height: 844 },
      isMobile: mobile,
      hasTouch: mobile,
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      baseURL: origin,
    });
    page.setDefaultTimeout(7000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.status() >= 500)
        errors.push(r.status() + ' ' + new URL(r.url()).pathname);
    });
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== origin) return route.abort();
      if (u.pathname.startsWith('/api/')) {
        if (!offline) return route.continue();
        if (u.pathname === '/api/v1/setup/status')
          return route.fulfill({
            json: { data: { initialized: true, setupRequired: false } },
          });
        return route.abort();
      }
      const admin = u.pathname.startsWith('/admin/');
      const path = admin ? u.pathname.slice('/admin'.length) : u.pathname;
      const file = path.startsWith('/assets/') ? path : '/index.html';
      return route.fulfill({
        path: fileURLToPath(
          new URL(
            (admin ? '../../admin/dist' : '../dist') + file,
            import.meta.url,
          ),
        ),
      });
    });
    const dialog = page.locator('dialog[open]').last();
    const text = (label, where = page) =>
      where.getByText(label, { exact: true }).filter({ visible: true }).first();
    const click = (label, where = page) => text(label, where).click();
    const press = (label) => click(label, dialog);
    const idle = () => page.waitForLoadState('networkidle');
    const go = async (path) => {
      await page.goto(path);
      await idle();
    };
    const field = (name) =>
      page.locator('[name="' + name + '"]:visible').first();
    async function fill(fields) {
      for (const [key, value] of Object.entries(fields))
        await field(key).fill(value);
    }
    async function login(account, password) {
      await go('/login');
      await fill({ account, password });
      await click('登录');
      await page.waitForURL(origin + '/');
      await idle();
    }
    async function check() {
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        '页面横向溢出',
      );
      assert.deepEqual(errors, []);
    }
    return {
      page,
      dialog,
      go,
      idle,
      login,
      fill,
      field,
      text,
      click,
      press,
      check,
    };
  }
  try {
    await run(client);
    assert.deepEqual(errors, []);
  } catch (error) {
    for (const context of browser.contexts())
      for (const page of context.pages())
        if (!page.isClosed())
          console.error(
            new URL(page.url()).pathname,
            (await page.locator('body').innerText()).slice(-480),
          );
    throw error;
  } finally {
    await browser.close();
  }
}

/** 只给原有预约专项场景开启入口，其余场景始终使用默认构建。 */
export async function enableVisits(page) {
  const html = await readFile(
    new URL('../dist/index.html', import.meta.url),
    'utf8',
  );
  await page.route('**/recruit*', (route) => {
    const request = route.request();
    if (
      request.resourceType() !== 'document' ||
      new URL(request.url()).origin !== process.env.TEST_APP_ORIGIN
    )
      return route.fallback();
    return route.fulfill({
      contentType: 'text/html',
      body: html.replace('<html ', '<html data-visits="enabled" '),
    });
  });
}
