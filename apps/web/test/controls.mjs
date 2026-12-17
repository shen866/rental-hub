import { mockApartment } from './apartment-session.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const account = {
  initialized: true,
  id: 'test',
  username: '测试',
};
const statement = {
  id: 'test',
  ref: 'ZD001',
  totalAmount: 12345678.9,
  collectibleAmount: 12345678.9,
  refundAmount: 0,
  dueDate: '2026-12-15',
  fees: [
    {
      id: 'rent',
      name: '租金',
      lease: { room: { roomNo: '101', apartment: { name: '示例公寓' } } },
    },
  ],
};

/** 标题相对整栏居中，左右按钮保留独立热区。 */
async function verifyPageHeader(page) {
  const header = page.locator('header').filter({ has: page.locator('h1') });
  const layout = await header.evaluate((bar) => {
    const bounds = bar.getBoundingClientRect();
    const title = bar.querySelector('h1').getBoundingClientRect();
    const buttons = [...bar.querySelectorAll('button')]
      .filter((button) => !button.closest('h1'))
      .map((button) => button.getBoundingClientRect());
    const row = bar.querySelector('.page-header-row');
    const start =
      row.getBoundingClientRect().left +
      parseFloat(getComputedStyle(row).paddingLeft);
    const back = bar.querySelector('button[aria-label="返回"]');
    const target = back.getBoundingClientRect();
    const icon = back.querySelector('svg').getBoundingClientRect();
    return {
      backAligned:
        Math.abs(target.left - start) < 0.5 &&
        target.width === 44 &&
        target.height === 44 &&
        Math.abs(icon.left + icon.right - 2 * start - 44) < 1 &&
        Math.abs(icon.top + icon.bottom - 2 * bounds.top - 52) < 1,
      centered:
        Math.abs(title.left + title.right - bounds.left - bounds.right) <= 1,
      readable: title.width > 0 && bar.scrollWidth <= bar.clientWidth,
      accessible:
        buttons.length > 0 &&
        buttons.every(
          (box, index) =>
            box.width >= 44 &&
            box.height >= 44 &&
            box.left >= bounds.left &&
            box.right <= bounds.right &&
            (box.right <= title.left || box.left >= title.right) &&
            (!index || buttons[index - 1].right <= box.left),
        ),
    };
  });
  assert.deepEqual(
    layout,
    { backAligned: true, centered: true, readable: true, accessible: true },
    page.url(),
  );
}

/** 只加载生产构建与合成数据，校验小屏和桌面共用的控件行为。 */
async function verifyControls(width, colorScheme) {
  const page = await browser.newPage({
    viewport: { width, height: width === 320 ? 568 : 844 },
    colorScheme,
    hasTouch: width < 768,
  });
  page.setDefaultTimeout(5000);
  await page.addInitScript((user) => {
    localStorage.setItem('token', 'test');
    localStorage.setItem('user', JSON.stringify(user));
  }, account);
  await page.route('**/*', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/api/')) {
      const data = path.endsWith('/fee-types')
        ? [{ id: 'fee', name: '物业管理费' }]
        : path.endsWith('/bookings') ||
            path.endsWith('/rooms') ||
            path.endsWith('/work-orders') ||
            path.endsWith('/leases')
          ? { items: [], total: 0 }
          : path.endsWith('/pending-by-lease')
            ? []
            : path.endsWith('/statements')
              ? { items: [statement], total: 1 }
              : path.endsWith('/bills')
                ? { items: [], total: 0 }
                : account;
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

  const button = (name) => page.getByRole('button', { name, exact: true });
  await mockApartment(page);
  await page.goto('http://ui.test/a/fixture/leases');
  await page.getByText('尚无租约记录').waitFor();
  assert.equal(await page.getByText('找找其他的吧').count(), 0);
  await verifyPageHeader(page);
  const create = button('创建租约');
  const before = await create.boundingBox();
  await button('筛选').click();
  const activity = page.getByRole('option', { name: '不限' });
  await activity.focus();
  await page.keyboard.press('Tab');
  assert.equal(
    await page.evaluate(() => document.activeElement.innerText),
    '按房间号顺序',
  );
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  const sort = page.getByRole('option', { name: '按签约时间顺序' });
  assert.equal(await sort.getAttribute('aria-selected'), 'true');
  await button('应用筛选').click();
  await page.getByText(/按签约时间排序 ·/).waitFor();
  await page.locator('button[aria-label="筛选"]:focus').waitFor();
  assert.deepEqual(await create.boundingBox(), before);

  await button('筛选').click();
  await activity.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await button('应用筛选').click();
  await button('筛选，已应用 1 项').waitFor();
  assert.deepEqual(await create.boundingBox(), before);
  await button('清除筛选条件').click();
  await page.getByText('尚无租约记录').waitFor();
  assert.equal(new URL(page.url()).search, '');
  await page.goto('http://ui.test/a/fixture/finance/bills');
  await page.getByText('待收金额').waitFor();
  await verifyPageHeader(page);
  const amounts = page.getByText('¥12,345,678.90', { exact: true });
  assert.equal(await amounts.count(), 4);
  for (const amount of await amounts.all()) {
    assert.ok(
      await amount.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return (
          range.getClientRects().length === 1 &&
          el.scrollWidth <= el.clientWidth
        );
      }),
    );
  }
  for (const name of ['更多账单操作']) {
    const box = await button(name).boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44);
  }
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    width,
  );
  await page.getByPlaceholder('搜索账单号、租客或房间').click();
  await page.locator('input:focus').waitFor();
  for (const [url, empty] of [
    ['/operations/bookings?keyword=test', '暂无预订记录'],
    ['/operations/work-orders?scope=OPEN', '暂无工单'],
    ['/leases/new?keyword=101', '今天暂无可出租房间'],
  ]) {
    await page.goto('https://ui.test/a/fixture' + url);
    await button('清除筛选条件').click();
    await page.getByText(empty, { exact: true }).waitFor();
    assert.equal(await page.getByText('找找其他的吧').count(), 0);
    assert.equal(await button('清除筛选条件').count(), 0);
    assert.equal(page.url(), 'https://ui.test/a/fixture' + url);
    await verifyPageHeader(page);
  }
  await page.goto('https://ui.test/a/fixture/manage/fee-types');
  const fee = page.getByLabel('附加费类型 物业管理费 的操作');
  const rename = fee.getByRole('button', { name: '改名' });
  await fee.scrollIntoViewIfNeeded();
  await verifyPageHeader(page);
  const row = await fee.boundingBox();
  assert.ok((await rename.boundingBox()).x >= row.x + row.width - 1);
  if (width === 768) {
    await rename.focus();
    await rename.press('Enter');
  } else {
    const x = row.x + row.width - 20;
    const y = row.y + row.height / 2;
    if (width < 768) {
      const session = await page.context().newCDPSession(page);
      const touch = (type, offset) =>
        session.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: x - offset, y }],
        });
      await touch('touchStart', 0);
      for (const offset of [10, 50, 100, 160]) await touch('touchMove', offset);
      await touch('touchEnd');
      await session.detach();
      await rename.tap();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 160, y, { steps: 12 });
      await page.mouse.up();
      await rename.click();
    }
  }
  const input = page.getByPlaceholder('输入新名称');
  assert.equal(await input.inputValue(), '物业管理费');
  assert.ok(await input.evaluate((el) => el === document.activeElement));
  await button('关闭修改附加费类型').click();
  await button('新增类型').click();
  assert.equal(await page.getByPlaceholder('输入类型名称').inputValue(), '');
  await button('添加').click();
  await page.getByText('请输入附加费类型名称').waitFor();
  await page.goto('https://ui.test/a/fixture/operations/bookings/collect');
  await button('返回预订').click();
  await page.getByText('暂无预订记录').waitFor();
  await mockApartment(page, [], {
    name: '超长公寓名称'.repeat(12),
    address: '测试路'.repeat(20),
  });
  await page.goto('https://ui.test/a/fixture/dashboard');
  await page.getByText('当前岗位没有业务权限，请联系公寓所有者。').waitFor();
  await verifyPageHeader(page);
  if (width < 1024) {
    await button('全部功能').click();
    const close = button('关闭全部功能');
    await close.waitFor();
    assert.ok(
      await close.evaluate((el) => {
        const heading = el.closest('header').querySelector('h1, h2');
        return (
          heading.getBoundingClientRect().right <
          el.getBoundingClientRect().left
        );
      }),
    );
    await close.click();
  }
  await page.route('**/staff/auth/{apartments,invitations}', (route) =>
    route.fulfill({ json: { data: [] } }),
  );
  await page.route('**/staff/auth/access', (route) =>
    route.fulfill({
      json: { data: { grants: ['audit'], owned: 0, apartments: -1 } },
    }),
  );
  await page.goto('https://ui.test/my-apartments');
  await button('切换到系统管理').press('Enter');
  await page.waitForURL('**/platform');
  await button('切换到我的公寓').click();
  await page.waitForURL('**/my-apartments');
  const heading = await page
    .getByRole('heading', { name: '我的公寓', exact: true })
    .boundingBox();
  const accountNav = await page
    .getByRole('navigation', { name: '账号导航' })
    .boundingBox();
  assert.ok(
    heading.x + heading.width <= accountNav.x &&
      accountNav.x + accountNav.width <= width,
  );
  await page.route('**/staff/auth/access', (route) =>
    route.fulfill({ json: { data: { grants: [], owned: 0, apartments: 0 } } }),
  );
  await page.goto('https://ui.test/platform');
  await page.waitForURL('**/my-apartments');
  await page.getByRole('heading', { name: '我的公寓' }).waitFor();
  assert.equal(await page.locator('h1 button').count(), 0);
  await button('个人账号').waitFor();
  await page.close();
}

try {
  for (const width of [320, 390, 768, 1440])
    await verifyControls(width, width === 768 ? 'dark' : 'light');
  console.log('组件交互与金额布局检查通过');
} finally {
  await browser.close();
}
