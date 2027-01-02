import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fixture } from './component-server.mjs';
const serve = await fixture('test/InventoryFixture.jsx');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [320, 390, 455, 1024]) {
    const page = await browser.newPage({
      viewport: { width, height: 810 },
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(2300);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', serve);
    await page.goto('http://fixture/');
    const quick = page.getByRole('checkbox', {
      name: /只看空房和将退房，空房 1 间，将退房 1 间/,
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const byText = (text) => page.getByText(text, { exact: true });
    await quick.click();
    await byText('匹配 2 间').waitFor();
    const compact = page.getByRole('checkbox', { name: '仅显示匹配房间' });
    assert.equal((await compact.boundingBox()).height, 20);
    const reserved = page.getByRole('button', { name: '103 已预订' });
    assert(await reserved.isDisabled());
    await compact.check();
    assert.equal(await byText('103').count(), 0);
    await page.getByLabel('日历', { exact: true }).click();
    await page.locator('[data-timeline]').waitFor();
    assert.equal(
      await page.locator('[data-timeline]').getByText('测试公寓 2 间').count(),
      1,
    );
    const controls = await quick.evaluate((el) =>
      Array.from(el.parentElement.querySelectorAll(':scope > button'), (b) => [
        b.offsetHeight,
        b.scrollWidth - b.clientWidth,
      ]),
    );

    assert.equal(controls.length, 3);
    assert(controls.every(([h, overflow]) => h === 48 && overflow <= 1));
    const period = page.getByRole('button', { name: /显示时段/ });
    await period.click();
    await byText('未来 28 天').click();
    assert.match(await period.getAttribute('aria-label'), /01\/02 – 01\/29/);
    await period.click();
    await byText('未来 14 天').click();
    await page.getByLabel('列表', { exact: true }).click();
    await byText('房间列表').waitFor();
    await byText('匹配 2 间').waitFor();
    await button('筛选 2').click();
    for (const name of ['空房', '将退房'])
      assert.equal(await button(name).getAttribute('aria-pressed'), 'true');
    for (const name of ['1 层', '2 层', '单间', '一室一厅'])
      await button(name).click();
    await button('查看 2 间房').click();
    await quick.click();
    await byText('匹配 5 间').waitFor();
    await button('筛选 4').click();
    for (const name of ['将退房', '空房']) await button(name).click();
    await button('查看 2 间房').click();
    assert.equal(await quick.getAttribute('aria-checked'), 'true');
    await page.getByLabel('速览', { exact: true }).click();
    await compact.waitFor();
    assert(await compact.isChecked());
    await button('清除条件').click();
    await page.getByLabel('日历', { exact: true }).click();
    await period.waitFor();
    assert.match(await period.getAttribute('aria-label'), /未来 14 天/);
    await period.click();
    await byText('全部').click();
    await page.locator('[data-timeline]').waitFor();
    assert.match(
      await period.getAttribute('aria-label'),
      /全部，2026.10.14 – 2027.04.11/,
    );
    await button('筛选').click();
    await button('已预订').click();
    await button('查看 1 间房').click();
    await byText('匹配 1 间').waitFor();
    await page.getByLabel('列表', { exact: true }).click();
    await byText('103 · 测试公寓').waitFor();
    await button('筛选 1').click();
    await button('重置').click();
    await button('取消').click();
    await byText('匹配 1 间').waitFor();
    await button('筛选 1').click();
    await button('重置').click();
    await button('查看 5 间房').click();
    await button('筛选').waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
