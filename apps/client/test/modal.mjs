import assert from 'node:assert/strict';
import { build } from 'vite';
import { chromium } from 'playwright';

/** 内存构建独立组件用例，不连接 API 或写入生产构建目录。 */
async function fixture(input = 'test/ModalFixture.tsx') {
  const { output } = await build({
    base: '/',
    logLevel: 'error',
    build: {
      write: false,
      rolldownOptions: { input },
    },
  });
  const files = new Map(output.map((asset) => ['/' + asset.fileName, asset]));
  const entry = output.find((a) => a.isEntry);
  const css = output.find((a) => a.fileName.endsWith('.css'));
  return (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/${css.fileName}"><div id="root"></div><script type="module" src="/${entry.fileName}"></script>`,
      });
    const asset = files.get(path);
    return asset
      ? route.fulfill({
          contentType: asset.type === 'chunk' ? 'text/javascript' : 'text/css',
          body: asset.code ?? asset.source,
        })
      : route.abort();
  };
}

/** 模拟键盘缩小 visualViewport，同时保留原来的布局视口。 */
async function keyboard(page, height) {
  await page.evaluate((h) => {
    Object.defineProperty(window.visualViewport, 'height', {
      configurable: true,
      value: h,
    });
    window.visualViewport.dispatchEvent(new Event('resize'));
  }, height);
}

/** 检查原生层级、锚点跟随、焦点、确认结果和局部忙碌状态。 */
async function verify(browser, serve, width) {
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    reducedMotion: 'reduce',
    colorScheme: width === 768 ? 'dark' : 'light',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(3500);
  await page.route('**/*', serve);
  await page.goto('http://127.0.0.1/');
  const button = (name) => page.getByRole('button', { name, exact: true });
  const click = (name) => button(name).click();
  const dialog = (name) => page.getByRole('dialog', { name, exact: true });
  const esc = () => page.keyboard.press('Escape');
  async function checkBackdropDrag(layer) {
    const { x, y, width } = await layer.boundingBox();
    const inside = [x + width / 2, y + 10];
    const outside = [1, 1];
    for (const [start, end] of [
      [inside, outside],
      [outside, inside],
    ]) {
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(...end, { steps: 5 });
      await page.mouse.up();
      assert(await layer.isVisible(), '跨越弹层边界拖动不应关闭弹层');
    }
  }
  await page.evaluate(() => {
    const frame = document.createElement('main');
    frame.dataset.pageScroll = '';
    frame.style.height = '100px';
    frame.innerHTML = '<div style="height:500px"></div>';
    document.body.prepend(frame);
    frame.scrollTop = 120;
  });
  const frame = page.locator('[data-page-scroll]');
  const initialWidth = await frame.evaluate((el) => el.clientWidth);
  async function checkLayers(count) {
    assert.equal(await page.locator('dialog:modal').count(), count);
    assert.deepEqual(
      await frame.evaluate((el) => [
        el.clientWidth,
        el.scrollTop,
        getComputedStyle(el).overflowY,
        getComputedStyle(document.documentElement).overflowY,
      ]),
      [
        initialWidth,
        120,
        count ? 'hidden' : 'auto',
        count ? 'hidden' : 'visible',
      ],
    );
  }
  await checkLayers(1);
  const backdrop = (layer) =>
    layer.evaluate((el) => getComputedStyle(el, '::backdrop').backgroundColor);
  const outer = page.locator('dialog:modal').first();
  const transparent = 'rgba(0, 0, 0, 0)';
  async function checkBackdrop(layer, color, blur = 'none') {
    assert.deepEqual(
      await layer.evaluate((el) => {
        const style = getComputedStyle(el, '::backdrop');
        return [style.backgroundColor, style.backdropFilter];
      }),
      [color, blur],
    );
  }
  const mask = await backdrop(dialog('测试'));
  assert.notEqual(mask, 'rgba(0, 0, 0, 0)');
  await checkBackdrop(outer, mask, 'blur(4px)');
  await click('切换锁定');
  await esc();
  assert.equal(await dialog('测试').getAttribute('aria-busy'), 'true');
  assert(await button('关闭').isDisabled());
  await click('切换锁定');
  const dimensions = (layer) =>
    layer.evaluate((el) => [
      el.offsetHeight,
      el.getBoundingClientRect().top,
      el.querySelector(':scope > footer')?.getBoundingClientRect().top,
    ]);
  const heights = [];
  for (const size of ['compact', 'short', 'standard', 'large']) {
    await click(size);
    const sheet = dialog('高度测试');
    const before = await dimensions(sheet);
    await checkBackdropDrag(sheet);
    heights.push(before[0]);
    await click('切换内容');
    assert.deepEqual(await dimensions(sheet), before);
    const body = sheet.locator('[data-drawer-body]');
    assert(await body.evaluate((el) => el.scrollHeight > el.clientHeight));
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    assert.deepEqual(await dimensions(sheet), before);
    await click('切换内容');
    assert.deepEqual(await dimensions(sheet), before);
    await click('保存并关闭');
    await sheet.waitFor({ state: 'hidden' });
  }
  assert(
    heights[0] < heights[1] &&
      heights[1] < heights[2] &&
      heights[2] < heights[3] &&
      heights[3] > 844 * 0.85,
  );
  await click('基础弹窗');
  await checkBackdrop(outer, transparent);
  await checkBackdrop(dialog('示例'), mask);
  await checkBackdropDrag(dialog('示例'));
  assert.equal(
    await dialog('示例').evaluate((el) => getComputedStyle(el).borderWidth),
    '0px',
  );
  await page.mouse.click(1, 1);
  await dialog('示例').waitFor({ state: 'hidden' });
  await click('提交中');
  await esc();
  await page.mouse.click(1, 1);
  assert(await button('处理中…').isDisabled());
  await click('完成模拟');
  await click('连续确认');
  await dialog('删除记录').waitFor();
  assert.equal(await backdrop(dialog('删除记录')), mask);
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent),
    '取消',
  );
  assert.equal(
    await dialog('删除记录').evaluate(
      (el) =>
        document.getElementById(el.getAttribute('aria-describedby'))
          .textContent,
    ),
    '清除已选记录？',
  );
  await dialog('删除记录').getByText('测试提示').waitFor();
  await click('关闭提示');
  await click('删除');
  await dialog('确认操作').waitFor();
  await esc();
  await page.getByText('true,false', { exact: true }).waitFor();
  await click('提交表单');
  assert(
    await button('楼层，请选择').evaluate(
      (el) => el === document.activeElement,
    ),
  );
  await click('楼层，请选择');
  const panel = dialog('楼层');
  await panel.waitFor();
  if (width < 601) {
    await keyboard(page, 390);
    await page.waitForFunction(
      () =>
        Math.abs(
          document.querySelector('dialog dialog').getBoundingClientRect()
            .bottom - 390,
        ) < 2,
    );
    await keyboard(page, 844);
  } else {
    const before = (await panel.boundingBox()).y;
    await page.locator('#scroll').evaluate((el) => (el.scrollTop += 24));
    await page.waitForFunction(
      (y) =>
        Math.abs(
          document.querySelector('dialog dialog').getBoundingClientRect().top -
            y,
        ) > 15,
      before,
    );
  }
  assert.equal(await panel.locator('[role=option][tabindex="0"]').count(), 1);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator(':focus').innerText(), '一层');
  await page.getByRole('option', { name: '一层' }).click();
  await click('提交表单');
  await page.locator('output').getByText('A', { exact: true }).waitFor();
  await click('起租日期');
  await dialog('起租日期').waitFor();
  await checkLayers(2);
  await checkBackdrop(outer, transparent);
  await checkBackdrop(dialog('起租日期'), width < 601 ? mask : transparent);
  assert.equal(
    await page.evaluate(() =>
      document.activeElement.getAttribute('aria-label'),
    ),
    '2026-04-17',
  );
  if (width < 601) {
    await keyboard(page, 390);
    assert(
      (await dialog('起租日期').evaluate(
        (el) => el.getBoundingClientRect().bottom,
      )) <= 391,
    );
    await keyboard(page, 844);
  }
  await page.getByRole('button', { name: /^年份，/ }).click();
  await dialog('年份').waitFor();
  assert.equal(
    await backdrop(dialog('年份')),
    width < 601 ? mask : 'rgba(0, 0, 0, 0)',
  );
  await checkLayers(3);
  await checkBackdrop(outer, transparent);
  await checkBackdrop(page.locator('dialog:modal').nth(1), transparent);
  const yearHeight = await dimensions(dialog('年份'));
  await dialog('年份').getByRole('searchbox').fill('2027');
  assert.equal((await dimensions(dialog('年份')))[0], yearHeight[0]);
  await page.keyboard.press('ArrowDown');
  assert.match(await page.locator(':focus').innerText(), /2027/);
  await esc();
  await dialog('年份').waitFor({ state: 'hidden' });
  await checkLayers(2);
  await checkBackdrop(outer, transparent);
  await checkBackdrop(dialog('起租日期'), width < 601 ? mask : transparent);
  assert(await dialog('起租日期').isVisible());
  await page.getByRole('button', { name: '2026-04-17', exact: true }).focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(
    await page.locator(':focus').getAttribute('aria-label'),
    '2026-04-16',
  );
  await page.keyboard.press('ArrowDown');
  assert.equal(
    await page.locator(':focus').getAttribute('aria-label'),
    '2026-04-23',
  );
  await page.keyboard.press('ArrowRight');
  assert.equal(
    await page.locator(':focus').getAttribute('aria-label'),
    '2026-04-24',
  );
  await page.keyboard.press('ArrowUp');
  assert.equal(
    await page.locator(':focus').getAttribute('aria-label'),
    '2026-04-17',
  );
  await page.getByRole('button', { name: '2026-04-15', exact: true }).click();
  await click('完成');
  await dialog('起租日期').waitFor({ state: 'hidden' });
  await checkLayers(1);
  await checkBackdrop(outer, mask, 'blur(4px)');
  await button('起租日期').filter({ hasText: '2026-04-15' }).waitFor();
  assert.equal(
    await page.evaluate(() =>
      document.activeElement?.getAttribute('aria-label'),
    ),
    '起租日期',
  );
  await click('确认保存');
  await dialog('确认保存').getByText('保存本次输入？').waitFor();
  await dialog('确认保存').getByRole('button', { name: '确认保存' }).click();
  await page.locator('output').getByText('表单快照').waitFor();
  await click('筛选公寓，全部公寓');
  await page.getByRole('option', { name: '东楼' }).click();
  await click('刷新房源');
  await button('102').waitFor();
  await click('保存入住');
  assert(
    await button('入住日期').evaluate(
      (el) =>
        el === document.activeElement &&
        !!document.getElementById(el.getAttribute('aria-describedby')),
    ),
  );
  await click('入住日期');
  const datePanel = dialog('入住');
  await datePanel.waitFor();
  const dateLayout = () =>
    datePanel.evaluate((el) => [
      el.offsetHeight,
      el.lastElementChild.getBoundingClientRect().top,
    ]);
  const calendarLayout = await dateLayout();
  await datePanel.locator('button[aria-pressed="false"]').first().click();
  await datePanel.getByRole('listbox', { name: '小时' }).waitFor();
  assert.deepEqual(await dateLayout(), calendarLayout);
  await datePanel.locator('button[aria-pressed="false"]').first().click();
  assert.deepEqual(await dateLayout(), calendarLayout);
  await esc();
  await click('入住日期');
  await datePanel.waitFor();
  await page.keyboard.press('ArrowUp');
  assert.equal(
    await page.locator(':focus').getAttribute('aria-label'),
    '2026-04-17',
  );
  await page.keyboard.press('ArrowDown');
  assert.equal(
    await page.locator(':focus').getAttribute('aria-label'),
    '2026-04-17',
  );
  await esc();
  await dialog('入住').waitFor({ state: 'hidden' });
  await click('入住时间');
  const hours = page.getByRole('listbox', { name: '小时' });
  const minutes = page.getByRole('listbox', { name: '分钟' });
  await hours.press('End');
  await minutes.press('End');
  assert.equal(
    await minutes.evaluate(
      (el) =>
        document.getElementById(el.getAttribute('aria-activedescendant'))
          .textContent,
    ),
    '15',
  );
  await hours.press('Home');
  await minutes.press('PageDown');
  await minutes.getByRole('option', { name: '35', selected: true }).waitFor();
  await minutes.evaluate((el) => {
    el.style.setProperty('--tick', '40px');
    return new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  });
  await page.waitForFunction(
    () =>
      document.querySelector('[role=listbox][aria-label=分钟]').scrollTop ===
      1400,
  );
  await minutes.evaluate((el) => {
    el.scrollTop = 1600;
  });
  await minutes.getByRole('option', { name: '40', selected: true }).waitFor();
  await click('完成');
  await click('保存入住');
  await page.locator('output').getByText('2026-04-17T09:40').waitFor();
  await click('连续提示');
  for (const message of ['第一条', '错误提示', '第二条']) {
    await page.getByText(message, { exact: true }).waitFor();
    await click('关闭提示');
  }
  assert.equal(await page.locator('[popover]:popover-open').count(), 0);
  if (width === 390) {
    // 切换模态宿主后，旧错误仍应按时让位给下一条提示。
    await click('连续提示');
    await click('关闭提示');
    const dimensions = (layer) =>
      layer.evaluate((el) => [
        el.offsetHeight,
        el.getBoundingClientRect().top,
        el.querySelector(':scope > footer')?.getBoundingClientRect().top,
      ]);
    const heights = [];
    for (const size of ['compact', 'short', 'standard', 'large']) {
      await click(size);
      const sheet = dialog('高度测试');
      const before = await dimensions(sheet);
      heights.push(before[0]);
      await click('切换内容');
      assert.deepEqual(await dimensions(sheet), before);
      const body = sheet.locator('[data-drawer-body]');
      assert(await body.evaluate((el) => el.scrollHeight > el.clientHeight));
      await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
      assert.deepEqual(await dimensions(sheet), before);
      await click('切换内容');
      assert.deepEqual(await dimensions(sheet), before);
      await click('保存并关闭');
      await sheet.waitFor({ state: 'hidden' });
    }
    assert(
      heights[0] < heights[1] &&
        heights[1] < heights[2] &&
        heights[2] < heights[3] &&
        heights[3] > 844 * 0.85,
    );
    await click('基础弹窗');
    await dialog('示例').getByText('错误提示').waitFor();
    await esc();
    await page.getByText('第二条', { exact: true }).waitFor({ timeout: 5500 });
    await click('关闭提示');
  }
  await page.getByText('服务暂时不可用，请稍后重试').waitFor();
  assert(await button('加载中…').isDisabled());
  await page.getByText('数据校验未通过，请检查输入').waitFor();
  await page.getByText('房间名称重复').waitFor();
  await page.getByText('加载失败，请检查网络').waitFor();
  await click('保存备注');
  const note = page.getByRole('textbox', { name: '选填备注' });
  assert.equal(await note.getAttribute('aria-invalid'), 'true');
  assert(
    await note.evaluate(
      (el) =>
        el === document.activeElement &&
        (document.getElementById(el.getAttribute('aria-describedby'))
          ?.textContent.length ?? 0) > 0,
    ),
  );
  await note.fill('备注内容');
  assert.equal(await note.getAttribute('aria-invalid'), null);
  await click('房型，房型 1');
  const kindDialog = dialog('房型');
  await kindDialog.waitFor();
  await kindDialog.getByRole('searchbox', { name: '搜索房型' }).fill('房型 12');
  await kindDialog.getByRole('option', { name: '房型 12' }).click();
  await kindDialog.waitFor({ state: 'hidden' });
  await click('房型，房型 12');
  await kindDialog.waitFor();
  await kindDialog.getByRole('searchbox', { name: '搜索房型' }).fill('房型 11');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator(':focus').innerText(), '房型 11');
  await page.keyboard.press('Enter');
  await kindDialog.waitFor({ state: 'hidden' });
  await button('房型，房型 11').waitFor();
  await click('房型，房型 11');
  await kindDialog.waitFor();
  const choiceHeight = await dimensions(kindDialog);
  await kindDialog.getByRole('searchbox', { name: '搜索房型' }).fill('不存在');
  await kindDialog.getByText('没有匹配的选项').waitFor();
  assert.deepEqual(await dimensions(kindDialog), choiceHeight);
  await esc();
  const closedByFirstEscape = await kindDialog
    .waitFor({ state: 'hidden', timeout: 500 })
    .then(() => true)
    .catch(() => false);
  if (!closedByFirstEscape) {
    await esc();
    await kindDialog.waitFor({ state: 'hidden' });
  }
  assert.equal(
    await page.evaluate(() =>
      document.activeElement?.getAttribute('aria-label'),
    ),
    '房型，房型 11',
  );
  const low = page.getByRole('spinbutton', { name: '最低预算范围' });
  assert.equal(await low.getAttribute('aria-invalid'), 'true');
  assert.equal(
    await low.evaluate(
      (el) =>
        document.getElementById(el.getAttribute('aria-describedby'))
          ?.textContent,
    ),
    '最低值不能超过最高值',
  );
  await page.getByRole('spinbutton', { name: '最高预算范围' }).fill('600');
  await page.getByText('最低值不能超过最高值').waitFor({ state: 'hidden' });
  assert.equal(await low.getAttribute('aria-invalid'), null);
  const enabled = page.getByRole('checkbox', { name: '允许选择' });
  const disabled = page.getByRole('checkbox', { name: '禁止选择' });
  const enabledLabel = page.getByText('允许选择', { exact: true });
  const disabledLabel = page.getByText('禁止选择', { exact: true });
  await enabledLabel.hover();
  assert.equal(
    await enabledLabel.evaluate((el) => getComputedStyle(el).cursor),
    'pointer',
  );
  await enabledLabel.click();
  assert(await enabled.isChecked());
  await disabledLabel.hover();
  assert.notEqual(
    await disabledLabel.evaluate((el) => getComputedStyle(el).cursor),
    'pointer',
  );
  assert(await disabled.isDisabled());
  await disabledLabel.click({ force: true });
  assert(!(await disabled.isChecked()));
  const reading = page.locator('input[name=water]');
  const submitReading = button('提交读数');
  const usage = page.getByText(/本期用量/);
  assert(await submitReading.isDisabled());
  await click('切换抄表模式');
  for (const [value, message] of [
    ['9', '不能小于 10'],
    ['26', '不能大于 25'],
    ['12.345', '最多保留两位小数'],
    ['', '请填写此项'],
  ]) {
    if (!value) await click('切换抄表模式');
    await reading.fill(value);
    assert(await submitReading.isDisabled());
    assert.equal(await usage.innerText(), '本期用量 —');
    assert.equal(await reading.getAttribute('aria-invalid'), 'true');
    assert(await page.getByText(message, { exact: true }).isVisible());
  }
  await click('切换抄表模式');
  for (const [value, expected] of [
    ['10', '0'],
    ['12.34', '2.34'],
    ['25', '15'],
  ]) {
    await reading.fill(value);
    assert(await submitReading.isEnabled());
    assert.equal(await usage.innerText(), '本期用量 ' + expected + ' 吨');
    assert.equal(await reading.getAttribute('aria-invalid'), null);
  }
  assert(
    await submitReading.evaluate((el) => {
      const footer = el.closest('footer');
      const drawer = el.closest('dialog');
      const body = drawer.querySelector('[data-drawer-body]');
      if (
        footer?.parentElement !== drawer ||
        el.form !== body.querySelector('input[name=water]').form
      )
        return false;
      return [0, body.scrollHeight / 2, body.scrollHeight].every((y) => {
        body.scrollTop = y;
        return (
          Math.abs(
            footer.getBoundingClientRect().bottom -
              drawer.getBoundingClientRect().bottom,
          ) < 1 &&
          body.getBoundingClientRect().bottom <=
            footer.getBoundingClientRect().top + 1
        );
      });
    }),
  );
  await click('切换读数锁定');
  assert(await submitReading.isDisabled());
  await click('切换读数锁定');
  await submitReading.click();
  await button('返回修改 25').waitFor();
  assert.equal(await submitReading.count(), 0);
  await click('返回修改 25');
  assert.equal(await reading.inputValue(), '25');
  assert(await submitReading.isEnabled());
  const room301 = page.getByRole('button', { name: '301', exact: true });
  const room302 = page.getByRole('button', { name: '302', exact: true });
  assert.equal(await room301.getAttribute('aria-pressed'), 'true');
  assert.notEqual(
    await room301.evaluate((el) => getComputedStyle(el).backgroundColor),
    await room302.evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  await room302.click();
  assert.equal(await room302.getAttribute('aria-pressed'), 'true');
  await room301.click();
  assert.equal(await room301.getAttribute('aria-pressed'), 'false');
  await esc();
  await page.waitForFunction(() => document.body.dataset.closed === 'yes');
  await checkLayers(0);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width, 'passed');
}
async function verifyRoomFeedback(browser, serve) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(4000);
  await page.route('**/*', serve);
  const submissions = [];
  await page.route('**/meter-readings/batch', (route) => {
    const { readings } = route.request().postDataJSON();
    submissions.push(readings.map((r) => r.waterValue));
    return route.fulfill({
      json: readings.map(({ waterValue }) =>
        waterValue < 10
          ? { success: false, error: '本期读数小于上期读数' }
          : { success: true },
      ),
    });
  });
  await page.goto('http://127.0.0.1/');
  const water = page.locator('[name=aw]');
  await water.fill('9');
  await page.locator('[name=bw]').fill('12');
  await page.getByRole('button', { name: '确认提交 2 项' }).click();
  const failure = page.getByText('本期读数小于上期读数');
  await failure.waitFor();
  await water.fill('15');
  await page.getByText(/本期用量.*5 吨/).waitFor();
  assert.equal(await failure.count(), 0);
  assert(await page.locator('[name=bw]').isDisabled());
  const retry = page.getByRole('button', { name: '确认提交 1 项' });
  await water.fill('');
  assert(await retry.isDisabled());
  await water.fill('15');
  await retry.click();
  await page.getByText('已录入').nth(1).waitFor();
  assert.deepEqual(submissions, [[9, 12], [15]]);

  for (const [view, targetRent] of [
    ['room', 2000],
    ['room', null],
    ['leased', 2000],
    ['leased', null],
  ]) {
    const { promise, resolve } = Promise.withResolvers();
    await page.route(
      '**/rooms/101',
      async (route) => {
        await promise;
        await route.fulfill({ json: { targetRent, furnishings: [] } });
      },
      { times: 1 },
    );
    await page.goto('http://127.0.0.1/?' + view);
    await page.getByText('挂牌月租').waitFor();
    await page
      .locator('div')
      .filter({ hasText: /^挂牌月租\s*—$/ })
      .first()
      .waitFor();
    assert.equal(await page.getByText('待定价').count(), 0);
    resolve();
    await page.getByText(targetRent == null ? '待定价' : /2,000\.00/).waitFor();
  }
  await page.close();
  console.log('room feedback passed');
}

const serve = await fixture();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  await verifyRoomFeedback(
    browser,
    await fixture('test/RoomFeedbackFixture.jsx'),
  );
  for (const width of [320, 390, 768, 1440])
    await verify(browser, serve, width);
} finally {
  await browser.close();
}
