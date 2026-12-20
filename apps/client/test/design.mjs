import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const reference = new URL('../design/RentalHub-Design.html', import.meta.url)
  .href;
const selectors = [
  '.hero',
  '.quick',
  '.building',
  '.leaseCard',
  '.billRows .card,#billRows .card',
  '.slider',
  '.seg',
  '.portfolioSwitch',
  '.sheetHead',
  '.list',
  '.aptSummary',
  '.roomScroll',
];
/** 比较当前 HTML 与 React 组件的渲染结果，不使用手写尺寸快照。 */
async function measure(page) {
  await page.locator('.spec').nth(60).waitFor();
  return page.evaluate(
    (selectors) => ({
      chapters: [...document.querySelectorAll('.chapter>h2')].map((n) =>
        n.textContent.replace(/\s/g, ''),
      ),
      titles: [...document.querySelectorAll('.desc h3')].map(
        (n) => n.textContent,
      ),
      tokens: Object.fromEntries(
        [...getComputedStyle(document.documentElement)]
          .filter((k) => k.startsWith('--'))
          .map((k) => [
            k,
            getComputedStyle(document.documentElement)
              .getPropertyValue(k)
              .trim()
              .replace(/,\s+/g, ',')
              .replace(/0?\.(\d+)/g, '.$1'),
          ]),
      ),
      sizes: selectors.map((s) => {
        const el = document.querySelector('.sample ' + s);
        const css = getComputedStyle(el);
        return [
          s,
          el.offsetWidth,
          el.offsetHeight,
          css.backgroundColor,
          css.borderRadius,
        ];
      }),
    }),
    selectors,
  );
}
/** 验证键盘操作、取消、提交和筛选前后的对象身份。 */
async function exercise(page) {
  const sample = (n) => page.locator('.spec').nth(n);
  const button = (root, name) =>
    root.getByRole('button', { name, exact: true });
  const panel = page.locator('dialog[open]').last();
  await button(page, '深色').click();
  assert.equal(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).colorScheme,
    ),
    'dark',
  );
  await button(page, '浅色').click();
  assert.equal(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).colorScheme,
    ),
    'light',
  );
  await button(page, '自动').click();
  await sample(31).locator('.choiceTrigger').first().click();
  assert.equal(
    await page.evaluate(() => document.activeElement.innerText),
    '季付',
  );
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await sample(31).getByText('半年付').waitFor();
  await sample(31).locator('.choiceTrigger').last().click();
  await panel.getByRole('searchbox').fill('18');
  await page.keyboard.press('Enter');
  await sample(31).getByText('18 层').waitFor();
  const date = sample(32).locator('button').first();
  await date.click();
  await button(panel, '2026-12-25').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await button(panel, '取消').click();
  assert.equal(await date.innerText(), '2026-12-25');
  await date.click();
  await button(panel, '2026-12-26').click();
  await button(panel, '完成').click();
  assert.equal(await date.innerText(), '2026-12-26');
  const time = sample(33).locator('button').nth(1);
  await time.click();
  await button(panel, '16:30').click();
  await panel.getByLabel('分钟').press('ArrowDown');
  await button(panel, '完成').click();
  assert.equal(await time.innerText(), '16:31');
  await button(sample(41), '发送账单').click();
  await button(sample(41), '重发账单').waitFor();
  await button(sample(41), '登记收款').click();
  await sample(41).getByText('已结清', { exact: true }).waitFor();
  await button(sample(50), '打开详情抽屉').click();
  await panel.locator('.list').click();
  await button(panel, '返回').click();
  await button(panel, '关闭').click();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await button(sample(58), '超额').click();
  assert.ok(await button(sample(58), '确认登记追缴').isDisabled());
  await button(sample(59), '筛选').click();
  await panel.getByLabel('最低月租（元）').fill('2400');
  await button(panel, '确认筛选').click();
  assert.equal(await sample(59).locator('.walkFloor button').count(), 8);
  await button(sample(59), '批量抄表').click();
  const units = sample(59).locator('.signRooms button');
  await units.nth(0).click();
  await units.nth(1).click();
  assert.equal(
    await sample(59).locator('.signRooms [aria-pressed=true]').count(),
    2,
  );
  await button(sample(60), '退房结算').click();
  await button(sample(60), '近7天').click();
  const options = await sample(60).locator('.leaseOption').allInnerTexts();
  assert.ok(
    options.length && options.every((v) => /2026-12-(19|2[0-5])/.test(v)),
  );
  const timeline = sample(55).locator('.timelineScroll');
  await timeline.evaluate((el) => el.scrollBy(270, 160));
  const box = await timeline.boundingBox(),
    rail = await timeline.locator('.week>b').first().boundingBox(),
    dates = await timeline.locator('.dates').boundingBox();
  assert.ok(Math.abs(rail.x - box.x) < 2 && Math.abs(dates.y - box.y) < 2);
}
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  logLevel: 'error',
});
await server.listen();
try {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 820 },
        colorScheme: width === 768 ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(3500);
      await page.goto(reference);
      const baseline = await measure(page);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(new URL('examples', server.resolvedUrls.local[0]).href);
      const actual = await measure(page);
      assert.equal(await page.locator('#part10 .desc small').count(), 19);
      assert.equal(await page.locator('#part11 .desc small').count(), 21);
      const missing = await page.evaluate(async () => {
        const ui = await import('/src/components/ui/index.ts');
        const business = await import('/src/components/business/index.ts');
        return [
          ...document.querySelectorAll(
            '#part10 .desc small,#part11 .desc small',
          ),
        ].flatMap((el) => {
          const library = el.closest('#part10') ? ui : business;
          return el.textContent
            .split(' · ')
            .at(-1)
            .split(' ')
            .filter((name) => typeof library[name] !== 'function');
        });
      });
      assert.deepEqual(missing, []);
      assert.deepEqual(actual.chapters, baseline.chapters);
      assert.deepEqual(actual.titles, baseline.titles);
      for (const [key, value] of Object.entries(baseline.tokens))
        if (!['--dock-space'].includes(key))
          assert.equal(actual.tokens[key], value, key);
      assert.deepEqual(actual.sizes, baseline.sizes);
      assert.ok(
        await page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll('.spec'),
          ].every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
      );
      if (width === 390 || width === 1440) await exercise(page);
      if (width === 390) {
        const demo = page.locator('#part11');
        const submit = demo.getByRole('button', {
          name: '提交批次',
          exact: true,
        });
        assert.ok(await submit.isDisabled());
        await demo.getByRole('button', { name: '修正', exact: true }).click();
        await submit.click();
        await demo.getByText('示例批次已确认').waitFor();
        await demo.getByLabel('提问', { exact: true }).fill('查询本月房租');
        await demo.getByRole('button', { name: '发送', exact: true }).click();
        await demo.getByRole('log').getByText('查询本月房租').waitFor();
        await demo
          .getByRole('button', { name: '新增费用', exact: true })
          .click();
        assert.equal(await demo.getByLabel('费用名称').count(), 2);
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width, 'px design passed');
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
