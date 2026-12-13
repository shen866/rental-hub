/** 仅由临时库集成测试启动。静态资源来自本次构建，API 请求全部进入测试 NestJS 应用。 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const {
  TEST_APP_ORIGIN: origin,
  TEST_MODEL_URL: url,
  TEST_TOKEN: token,
} = process.env;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6000);
  await page.addInitScript((t) => {
    localStorage.setItem('token', t);
    localStorage.setItem(
      'user',
      JSON.stringify({ role: { permissions: ['*'] } }),
    );
  }, token);
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname.startsWith('/api/')) return route.continue();
    const file = u.pathname.startsWith('/assets/') ? u.pathname : '/index.html';
    return route.fulfill({
      body: readFileSync(new URL('../dist' + file, import.meta.url)),
      contentType: file.endsWith('.js')
        ? 'text/javascript'
        : file.endsWith('.css')
          ? 'text/css'
          : 'text/html',
    });
  });
  const click = async (label) =>
    page.getByText(label, { exact: true }).first().click();
  try {
    await page.goto(origin + '/settings/import-model');
    await click('编辑');
    await page.getByPlaceholder('https://…/v1/chat/completions').fill(url);
    await page.getByPlaceholder('填写服务商提供的模型名称').fill('fixture');
    await page.locator('input[type=password]').fill('secret-value');
    await click('测试连接');
    await page.getByText('连接成功', { exact: false }).waitFor();
    await click('保存模型配置');
    await page.getByText('密钥已加密保存', { exact: false }).waitFor();
    await page.getByRole('switch').first().click();
    await page.locator('[role="switch"][aria-checked="true"]').waitFor();
    await page.goto(origin + '/imports/migration');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({
        name: 'fixture.xlsx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: readFileSync(0),
      });
    await page.getByText('查看原表与复核', { exact: false }).first().click();
    await click('确认当前解析方案');
    await page
      .getByText('确认当前解析方案', { exact: true })
      .waitFor({ state: 'hidden' });
    await page.getByText('大模型建议', { exact: false }).first().waitFor();
    const fields = page.locator('strong').filter({ hasText: '待确认' });
    for (let i = 0; i < 10 && (await fields.count()); i++) {
      const done = page.waitForResponse(
        (r) => r.url().endsWith('/review') && r.status() === 200,
      );
      const current = fields.first();
      const text = await current.innerText();
      await current
        .locator('../..')
        .getByText('确认字段', { exact: true })
        .click();
      await done;
      await page.getByText(text, { exact: true }).waitFor({ state: 'hidden' });
    }
    await click('确认以上关联');
    await page.getByText('撤销关联确认', { exact: true }).waitFor();
    await click('批次概览');
    await click('确认迁入');
    await page
      .getByText(/提交迁入/)
      .first()
      .waitFor();
    await page.getByText('确认迁入', { exact: true }).last().click();
    await page.getByText('迁入已完成').first().waitFor();
  } catch (error) {
    console.error((await page.locator('body').innerText()).slice(-1600));
    throw error;
  }
} finally {
  await browser.close();
}
