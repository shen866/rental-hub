import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fixture } from './component-server.mjs';
const serve = await fixture('test/ReviewFixture.jsx');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({
      reducedMotion: width === 768 ? 'reduce' : 'no-preference',
      colorScheme: width === 768 ? 'dark' : 'light',
      viewport: { width, height: 844 },
    });
    page.setDefaultTimeout(4000);
    page.on('pageerror', (e) => console.error(e));
    await page.route('**/*', serve);
    await page.route('**/ledger/operating-rooms', (r) =>
      r.fulfill({
        json: [
          {
            roomNo: '302',
            floor: 3,
            status: 'OCCUPIED',
            monthly: 1500,
            due: 35,
            start: '2026-01-01',
            maintenance: true,
            repairs: ['order'],
          },
        ],
      }),
    );
    await page.route('**/ledger/evidence/expense/order', (r) =>
      r.fulfill({
        json: { label: '维修支出 302', lines: ['应付 35'], copyAllowed: true },
      }),
    );
    await page.route('**/expenses/order/shared-copy', (r) =>
      r.fulfill({ json: { shared: false } }),
    );
    await page.goto('http://127.0.0.1/');
    await page.getByText(/查看.*房间/).click();
    await page.getByText(/302 · 在租/).click();
    await page.getByText('维修支出 1').click();
    await page.getByText('预览凭证副本').click();
    await page.getByText('尚未提供可查看凭证').waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    for (const mode of [
      'manager',
      'partner',
      'partial',
      'hidden',
      'loading',
      'loading-partner',
    ]) {
      await page.goto('http://127.0.0.1/?' + mode);
      const title = page.getByRole('button', { name: /经营月报/ });
      if (mode === 'hidden') {
        await page.getByText('今日待办').waitFor();
        assert.equal(await title.count(), 0);
        continue;
      }
      await title.waitFor();
      async function checkWidth() {
        const card = await title.locator('..').boundingBox();
        const above = await page
          .getByText('今日待办')
          .locator('../..')
          .boundingBox();
        const radius = await page
          .getByText('今日待办')
          .locator('../..')
          .evaluate((el) => getComputedStyle(el).borderRadius);
        assert.equal(
          await title.evaluate(
            (el) => getComputedStyle(el.parentElement, '::before').borderRadius,
          ),
          radius,
        );
        assert.equal(card.x, above.x);
        assert.equal(card.width, above.width, '月报应与今日待办等宽');
      }
      if (!mode.endsWith('partner')) await checkWidth();
      if (mode.startsWith('loading')) {
        assert.equal(await title.getByText(/加载中|展开|收起/).count(), 0);
        assert(await title.isDisabled());
        const card = title.locator('..');
        assert.equal(await card.getAttribute('aria-busy'), 'true');
        assert.equal(
          await card.getByText('现金净流入').isVisible(),
          mode.endsWith('partner'),
        );
        assert.equal(
          await card.getByText(/¥|数据不完整|查看完整月报/).count(),
          0,
        );
        continue;
      }
      const cash = page.getByText('现金净流入');
      assert.equal(await cash.isVisible(), mode === 'partner');
      if (mode === 'partner') {
        await title.click();
        await cash.waitFor({ state: 'hidden' });
      }
      await title
        .getByText(mode === 'partial' ? '数据不完整' : /毛利.*12,345/)
        .waitFor();
      assert(
        await title.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            el.firstElementChild.offsetHeight < 40,
        ),
      );
      assert.equal(await title.getAttribute('aria-expanded'), 'false');
      await title.getByText('展开').waitFor();
      assert(
        await title.evaluate((el) => {
          const style = getComputedStyle(el.parentElement);
          return (
            style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
            style.boxShadow === 'none' &&
            getComputedStyle(el.parentElement, '::before').opacity === '0'
          );
        }),
      );
      await title.press('Enter');
      assert.equal(await title.getAttribute('aria-expanded'), 'true');
      await title.getByText('收起').waitFor();
      const animated = await title.evaluate(async (el) => {
        const moving = getComputedStyle(
          el.nextElementSibling,
        ).transitionProperty.includes('grid-template-rows');
        await Promise.all(
          el.parentElement
            .getAnimations({ subtree: true })
            .map((a) => a.finished),
        );
        return moving;
      });
      if (mode === 'manager') {
        assert.equal(animated, width !== 768);
        assert(
          await page
            .locator('dd')
            .evaluateAll(
              (items) =>
                items.length === 3 &&
                items.every(
                  (el) =>
                    el.offsetHeight <=
                    Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
                ),
            ),
        );
        assert(
          await title.evaluate((el) => {
            const background = getComputedStyle(el.parentElement, '::before');
            return (
              background.opacity === '1' &&
              background.backgroundImage === 'none' &&
              background.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
              getComputedStyle(el.parentElement).boxShadow === 'none'
            );
          }),
        );
      }
      if (mode !== 'partner') await checkWidth();
      assert.equal(
        await page.getByText(/月报覆盖|可登记收款的公寓/).count(),
        0,
      );
      if (mode === 'partial') {
        await page.getByText(/西楼.*已隐藏合计/).waitFor();
        assert.equal(await cash.count(), 0);
      } else {
        await cash.waitFor();
        await page.getByText(/13,000/).waitFor();
      }
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (mode === 'manager') {
        await title.click();
        await cash.waitFor({ state: 'hidden' });
        await checkWidth();
        await title.click();
        await cash.waitFor();
      }
      await page.getByText('查看完整月报').click();
      await page.getByText('完整月报页面').waitFor();
    }
    for (const mode of ['loading-dashboard', 'loading-rooms']) {
      await page.goto('http://127.0.0.1/?' + mode);
      const main = page.locator('main');
      await page
        .getByRole('status', {
          name:
            mode === 'loading-dashboard' ? '正在读取工作台' : '正在读取房态',
        })
        .waitFor();
      assert.doesNotMatch(await main.innerText(), /正在|加载中/);
      assert(await main.evaluate((el) => el.scrollWidth <= el.clientWidth));
      if (mode === 'loading-dashboard')
        assert.equal(await main.getByRole('button').count(), 0);
      else await page.getByText('测试公寓', { exact: true }).first().waitFor();
      const bar = main.locator('span[aria-hidden="true"]').first();
      if (mode === 'loading-dashboard') {
        assert.equal(
          await bar.evaluate(
            (el) => getComputedStyle(el).animationName === 'none',
          ),
          width === 768,
        );
      }
    }
    await page.goto('http://127.0.0.1/?assign');
    const check = (label) => page.getByRole('checkbox', { name: label });
    assert(await check('凭证副本').isDisabled());
    await check('收支依据').check();
    await check('凭证副本').check();
    await check('房间经营').check();
    await page.getByText('保存岗位').click();
    await page.waitForFunction(() => document.title === 'partner_rec');
    await check('收支依据').uncheck();
    assert(!(await check('凭证副本').isChecked()));
    await page.getByText('保存岗位').click();
    await page.waitForFunction(() => document.title === 'partner_r');
    await page.goto('http://127.0.0.1/?compare');
    await page.getByText(/经营毛利.*增加.*50/).waitFor();
    await page.getByText(/空置损失.*无法比较/).waitFor();
    const sent = [];
    await page.route('**/meter-readings/batch', (r) => {
      sent.push(r.request().postDataJSON().readings[0].roomId);
      return r.fulfill({
        json:
          sent.length === 3
            ? []
            : [
                sent.length === 1
                  ? { success: false, error: '请更正' }
                  : { success: true },
              ],
      });
    });
    await page.goto('http://127.0.0.1/?walk');
    await page.locator('[name="201w"]').waitFor();
    await page.getByText('跳过', { exact: true }).click();
    for (const id of ['302', '201']) {
      for (const suffix of ['w', 'p'])
        await page.locator('[name="' + id + suffix + '"]').fill('5');
      await page.getByText('保存并下一项').click();
      if (id === '302') {
        await page.getByText('请更正', { exact: true }).waitFor();
        await page.getByText('保存并下一项').click();
        await page.getByText('继续抄遗漏项').click();
      }
    }
    await page.getByText('标记待核对并继续').click();
    await page.getByText(/结果未知.*勿重复提交/).waitFor();
    assert.deepEqual(sent, ['302', '302', '201']);
    console.log('review passed', width);
    await page.close();
  }
} finally {
  await browser.close();
}
