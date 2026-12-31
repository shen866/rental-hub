import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const components =
  'Button Icon Badge Tag Grid Flex StickyToolbar Steps Segments ListRow StickyGroup Pager ActionGrid TextInput SecretInput SearchField Toggle Choice DateField FormItem FormStack FieldStack Card Disclosure Info Modal Drawer FeedbackProvider Toast Note LoadingState Empty ConfirmationDialog'.split(
    ' ',
  );
const business = [
  'RangeField',
  'OperatingAction',
  'OperationError',
  'Notice',
  'TaskDrawer',
];
const patterns = [
  'pattern-write',
  'pattern-summary',
  'pattern-room',
  'pattern-accounting',
];

async function inspect(browser, dir, check) {
  const server = await preview({
    configFile: false,
    build: { outDir: resolve(dir) },
    preview: { host: '127.0.0.1', port: 0 },
  });
  try {
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin === origin &&
        (url.pathname === '/' || url.pathname.startsWith('/assets/'))
      )
        return route.continue();
      errors.push(url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    const csp = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content');
    assert.match(csp, /connect-src 'none'/);
    assert.match(csp, /form-action 'none'/);
    await check(page, async (id) => {
      await page.goto(origin + '/#' + id);
    });
    await page.close();
    assert.deepEqual(errors, []);
  } finally {
    await server.close();
  }
}

async function example(page, go, name) {
  await go(name);
  const detail = page.locator('[data-entry="' + name + '"]');
  await detail.waitFor();
  await detail
    .locator('#demo > div > *, .pattern-sandbox > div > *')
    .first()
    .waitFor({ state: 'attached' });
  assert.ok(
    (await detail.getByLabel(name + ' 用法示例代码').textContent()).trim(),
    name,
  );
  await detail.locator('summary').last().click();
  assert.ok(
    (
      await detail.locator('details .source-code').last().textContent()
    ).includes(name),
    name,
  );
}

async function guide(page, go) {
  await page.fill('#find', '--accent');
  assert.ok(await page.locator('#chapters a:visible').count());
  await page.click('[data-theme=dark]');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await go('overview');
  await page.waitForSelector('[data-component]');
  assert.deepEqual(
    (
      await page
        .locator('[data-component]')
        .evaluateAll((nodes) => nodes.map((n) => n.dataset.component))
    ).sort(),
    components.sort(),
  );
  await page.fill('#query', 'IconButton');
  assert.equal(await page.locator('[data-component]').count(), 1);
  await page.fill('#query', '不存在的组件名称');
  await page.click('#clear');
  for (const name of components) await example(page, go, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await go('FilterDrawer');
  await page.locator('#demo').getByText('编辑房间', { exact: true }).click();
  await page.locator('dialog[open]').first().waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog[open]').first().waitFor({ state: 'hidden' });
  await page.click('#reset');
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  console.log('Guide 设计语言、搜索、主题、33 项预览与源码、窄屏抽屉通过');
}
async function client(page, go) {
  assert.equal(
    await page.locator('main article > div[inert]').count(),
    business.length,
  );
  await page.getByLabel('搜索经营示例').fill('数值范围');
  assert.equal(await page.locator('main a').count(), 1);
  for (const name of business) await example(page, go, name);
  for (const id of patterns) {
    await go(id);
    await page.locator('[data-pattern="' + id + '"] .pattern-header').waitFor();
    await page.locator('.pattern-sandbox .pattern-capability-demo').waitFor();
    const parts = page.locator('.pattern-part');
    assert.ok(await parts.count());
    assert.equal(
      await parts.count(),
      await parts.locator('.source-code').count(),
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await go('TaskDrawer');
  await page.getByRole('button', { name: '打开分步办理', exact: true }).click();
  await page.getByRole('button', { name: '下一步' }).click();
  await page
    .locator('dialog[open]')
    .getByText(/第 2 步：核对/)
    .first()
    .waitFor();
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await go('Action');
  await page.locator('[data-entry=OperatingAction]').waitFor();
  console.log('Client 搜索、5 项经营示例、4 项组件组合、源码与分步操作通过');
}
const browser = await chromium.launch();
try {
  await inspect(browser, 'dist', guide);
  if (process.argv[2]) await inspect(browser, process.argv[2], client);
} finally {
  await browser.close();
}
