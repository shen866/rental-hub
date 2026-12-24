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

/** 详情无删除入口，房间管理按选中数量显示定价和删除操作。所有写入只在测试页拦截。 */
async function verifyRoomManagement(page) {
  const root = 'https://ui.test/a/fixture/rooms';
  const permissions = ['room:view', 'room:manage'];
  const rooms = ['101', '102'].map((roomNo) => ({
    id: roomNo,
    roomNo,
    floor: 1,
    status: 'VACANT',
    apartment: { status: 'OPERATING' },
  }));
  const writes = [];
  const button = (name) => page.getByRole('button', { name, exact: true });
  await mockApartment(page, [...permissions, 'data:purge']);
  await page.route('**/staff/rooms**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== 'GET') {
      writes.push([request.method(), path, request.postDataJSON()]);
      return route.fulfill({ json: { data: { success: true } } });
    }
    return route.fulfill({
      json: {
        data: path.endsWith('/101')
          ? rooms[0]
          : { items: rooms, total: rooms.length },
      },
    });
  });
  await page.goto(root + '/101');
  await button('编辑房间').waitFor();
  assert.equal(await page.getByText(/更多房间操作|删除房间/).count(), 0);
  await page.goto(root + '/batch');
  await button('批量删除').waitFor();
  assert(await button('批量删除').isDisabled());
  assert(await button('批量定价').isDisabled());
  const first = button(/选择房间 101/);
  const bounds = await first.boundingBox();
  assert(
    bounds && bounds.height >= 44 && bounds.height < 96 && bounds.width < 148,
  );
  await first.click();
  await button('删除房间').click();
  await page.getByText('永久删除 1 间房？').waitFor();
  await button('取消').click();
  await button('永久删除').waitFor({ state: 'hidden' });
  assert.equal(writes.length, 0);
  for (const ids of [['101'], ['101', '102']]) {
    if (ids.length === 2) await button('全选').click();
    const label = ids.length === 1 ? '房间定价' : '批量定价';
    await button(label).click();
    const pricing = page.getByRole('dialog', { name: label, exact: true });
    await pricing.locator('#targetRent').waitFor();
    await pricing.getByText(ids.join('、'), { exact: true }).waitFor();
    await pricing.getByRole('button', { name: '关闭' + label }).click();
    await pricing.waitFor({ state: 'hidden' });
    await button(ids.length === 1 ? '删除房间' : '批量删除').click();
    await page.getByText(ids.join('、'), { exact: true }).last().waitFor();
    await page.getByText(/账单和资金记录将一起删除，无法恢复/).waitFor();
    await button('永久删除').click();
    await page.getByText('已选 0 / 2 间').waitFor();
    assert.deepEqual(writes.at(-1), [
      'POST',
      '/api/v1/staff/rooms/batch-delete',
      { roomIds: ids },
    ]);
  }
  assert.equal(writes.length, 2);
  await mockApartment(page, permissions);
  await page.goto(root + '/batch');
  await first.click();
  assert.equal(await page.getByRole('button', { name: /删除/ }).count(), 0);
  await button('清空').click();
  await page.route('**/staff/auth/apartments', (route) =>
    route.fulfill({ json: { data: [] } }),
  );
  const endpoint = '**/staff/apartments/fixture/rooms/batch';
  const created = [];
  await page.route(endpoint, (route) => {
    const payload = route.request().postDataJSON();
    created.push(payload);
    return route.fulfill({ status: 201, json: { data: payload.rooms } });
  });
  const editor = page.getByRole('dialog', { name: '新增房间', exact: true });
  for (const numbers of [['01'], ['01', '02']]) {
    const floor = numbers.length + 1;
    await button('新增房间').click();
    await editor.getByRole('button', { name: '添加楼层' }).click();
    const picker = page.getByRole('dialog', { name: '添加楼层', exact: true });
    await picker.getByText(String(floor), { exact: true }).click();
    for (const number of numbers)
      await picker.getByText(number, { exact: true }).click();
    await button(`添加 ${numbers.length} 间房间`).click();
    await picker.waitFor({ state: 'hidden' });
    await button(`保存新增的 ${numbers.length} 间房`).click();
    await editor.waitFor({ state: 'hidden' });
    assert.deepEqual(created.at(-1), {
      rooms: numbers.map((number) => ({ floor, roomNo: floor + number })),
    });
  }
  assert.equal(created.length, 2);
  await page.unroute(endpoint);
  await page.unroute('**/staff/auth/apartments');
  await page.unroute('**/staff/rooms**');
  await mockApartment(page);
}

/** 业务切换不跳转。直达参数只影响目标列表，返回恢复原来的列表状态。 */
async function verifyOperations(page, width) {
  const root = 'https://ui.test/a/fixture';
  const nav = page.getByRole('navigation', {
    name: width < 1024 ? '底部导航' : '主导航',
  });
  const link = (name) => nav.getByRole('link', { name, exact: true });
  const option = (name) => page.getByRole('option', { name, exact: true });
  const select = async (name) => {
    const url = page.url();
    await option(name).click();
    await page
      .getByRole('option', { name, exact: true, selected: true })
      .waitFor();
    assert.equal(page.url(), url);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  };
  await page.goto(root + '/finance/expenses?view=TODO');
  await page.getByRole('tab', { name: /待处理/, selected: true }).waitFor();
  assert(
    await page
      .getByRole('listbox', { name: '账单业务' })
      .getByRole('option')
      .evaluateAll(
        (nodes) =>
          nodes.length === 4 &&
          nodes.every((el) => el.scrollWidth <= el.clientWidth),
      ),
  );
  await select('应收账单');
  await page.getByPlaceholder('搜索账单号、租客或房间').fill('101');
  await select('押金台账');
  await page.getByText('暂无租客押金记录').waitFor();
  await select('收支流水');
  await page.getByText('暂无收支流水').waitFor();
  await select('应收账单');
  assert.equal(
    await page.getByPlaceholder('搜索账单号、租客或房间').inputValue(),
    '101',
  );
  await link('房源').click();
  await select('工单');
  await page.getByRole('tab', { name: '未完成' }).click();
  await select('水电抄表');
  await page.getByText('当前时段暂无抄表任务').waitFor();
  await select('工单');
  await link('招租').click();
  await page.getByText('选房签约').waitFor();
  await page.goBack();
  await page.getByRole('tab', { name: '未完成', selected: true }).waitFor();
  await link('租约').click();
  await select('退房结算');
  await page.getByText('暂无退房验收单').waitFor();
  await select('租约列表');
  await page.goto(root + '/operations/meter-readings/new');
  await page.waitForURL('**/operations/meter-readings?action=record');
  await page.getByText('当前时段暂无抄表任务').waitFor();
  await page.route('**/staff/meter-readings/tasks?*', (route) =>
    route.fulfill({
      json: {
        data: {
          total: 1,
          items: [
            {
              taskId: 'test',
              leaseId: 'lease',
              roomId: 'room',
              roomNo: '101',
              apartmentName: '示例公寓',
              apartmentId: 'fixture',
              month: '2026-12',
              billingDate: '2026-12-31',
              readingStatus: 'PENDING',
            },
          ],
        },
      },
    }),
  );
  await page.reload();
  const reading = page.getByRole('dialog', { name: '录入水电读数' });
  await reading.waitFor();
  await reading
    .getByRole('button', { name: width < 1024 ? '返回' : '关闭录入水电读数' })
    .click();
  await reading.waitFor({ state: 'hidden' });
  await select('房间');
  await select('水电抄表');
  await page.getByText('选房录入读数').waitFor();
  assert.equal(await reading.count(), 0);
  await mockApartment(page, ['expense:view']);
  await page.goto(root + '/finance/expenses');
  await page.getByText('暂无应付支出').waitFor();
  assert.equal(await option('应收账单').count(), 0);
  assert.equal(await option('押金台账').count(), 0);
  assert.equal(await link('房源').count(), 0);
  await select('收支流水');
  await mockApartment(page);
}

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
            /\/(expenses|deposits|landlord-deposits|checkouts|payments|disbursements|tasks)$/.test(
              path,
            ) ||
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

  // 表单早于遮罩卸载。等弹层退场，避免点击被遮罩拦截后自动滚动底页。
  const filterOverlay = page.locator('.adm-popup, .adm-modal');
  await filterOverlay.waitFor({ state: 'detached' });
  await button('筛选').click();
  await activity.press('End');
  assert.equal(
    await page.evaluate(() => document.activeElement.innerText),
    '待换房',
  );
  await page.keyboard.press('Enter');
  await button('应用筛选').click();
  await button('筛选，已应用 1 项').waitFor();
  await filterOverlay.waitFor({ state: 'detached' });
  assert.deepEqual(await create.boundingBox(), before);
  await button('清除筛选条件').click();
  await page.getByText('尚无租约记录').waitFor();
  assert.equal(new URL(page.url()).search, '');
  if (width === 320) await verifyMobileRouteTransition(page, create);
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
  if (width === 320 || width === 1440) await verifyRoomManagement(page);
  await verifyOperations(page, width);
  await page.goto('https://ui.test/a/fixture/manage/fee-types');
  const fee = page.getByLabel('附加费类型 物业管理费 的操作');
  const rename = fee.getByRole('button', { name: '改名' });
  await fee.scrollIntoViewIfNeeded();
  await verifyPageHeader(page);
  const row = await fee.boundingBox();
  assert.ok((await rename.boundingBox()).x >= row.x + row.width - 1);
  await revealAction(page, row, rename);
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
  await button('切换至系统管理').press('Enter');
  await page.waitForURL('**/platform');
  await button('切换至运营面板').click();
  await page.waitForURL('**/my-apartments');
  const heading = await page
    .getByRole('heading', { name: '运营面板', exact: true })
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
  await page.getByRole('heading', { name: '运营面板' }).waitFor();
  assert.equal(await page.locator('h1 button').count(), 0);
  await button('个人账号').waitFor();
  await verifyApartmentPanel(page, button);
  await page.close();
}

/** 验证实际移动轨迹、返回页恢复、退场禁止交互及切换桌面后的清理。 */
async function verifyMobileRouteTransition(page, create) {
  const errors = [];
  const collectError = (error) => errors.push(error.message);
  page.on('pageerror', collectError);
  const viewport = page.viewportSize();
  await page.evaluate(() => {
    window.routeMotionSamples = [];
    const sample = () => {
      for (const frame of document.querySelectorAll('[data-route-motion]')) {
        window.routeMotionSamples.push({
          direction: frame.dataset.routeMotion,
          x: frame.getBoundingClientRect().left,
          inert: frame.inert,
        });
      }
      window.routeMotionFrame = requestAnimationFrame(sample);
    };
    window.routeMotionFrame = requestAnimationFrame(sample);
  });
  const detail = page.locator('[data-detail-page-frame][data-route-motion]');
  await create.click();
  await page.waitForURL('**/leases/new');
  await page.getByText('选择签约房间').waitFor();
  await page.waitForFunction(() => {
    const frame = document.querySelector('[data-route-motion="forward"]');
    return frame && Math.abs(frame.getBoundingClientRect().left) < 1;
  });
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL('**/leases');
  await detail.waitFor({ state: 'detached' });
  await page.getByText('尚无租约记录').waitFor();
  const samples = await page.evaluate(() => window.routeMotionSamples);
  assert.ok(
    samples.some(
      ({ direction, x, inert }) => direction === 'forward' && x > 1 && !inert,
    ),
  );
  assert.ok(
    samples.some(
      ({ direction, x, inert }) => direction === 'back' && x > 1 && inert,
    ),
  );

  await create.click();
  await page.waitForURL('**/leases/new');
  await page.getByText('选择签约房间').waitFor();
  await page.goBack();
  await page.waitForURL('**/leases');
  await page.setViewportSize({ width: 1440, height: viewport.height });
  await page.getByText('尚无租约记录').waitFor();
  await page
    .locator('[data-mobile-route-scene][inert]')
    .waitFor({ state: 'detached' });
  assert.equal(await detail.count(), 0);
  await create.click();
  await page.waitForURL('**/leases/new');
  await page.getByText('选择签约房间').waitFor();
  assert.equal(await detail.count(), 0);
  await page.goBack();
  await page.getByText('尚无租约记录').waitFor();
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await create.click();
  await page.waitForURL('**/leases/new');
  await page
    .locator('[data-detail-page-frame][data-route-motion="none"]')
    .waitFor();
  await page.goBack();
  await page.getByText('尚无租约记录').waitFor();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => cancelAnimationFrame(window.routeMotionFrame));
  assert.deepEqual(errors, []);
  page.off('pageerror', collectError);
}

/** 手机用触摸滑动，平板用键盘，桌面用鼠标拖动。 */
async function revealAction(page, row, action) {
  const { width } = page.viewportSize();
  if (width === 768) {
    await action.focus();
    await action.press('Enter');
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
      await action.tap();
    } else {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 160, y, { steps: 12 });
      await page.mouse.up();
      await action.click();
    }
  }
}

/** 负责运营与创建和所有权独立，三个查找分类均不加载统计。 */
async function verifyApartmentPanel(page, button) {
  const joined = {
    name: '同名公寓'.repeat(10),
    address: '甲路',
    apartmentId: 'fixture',
    membershipId: 'joined',
    role: '运营',
    isCreator: false,
    isOwner: true,
    pinned: false,
  };
  const owned = {
    ...joined,
    address: '乙路',
    apartmentId: 'other',
    membershipId: 'owned',
    isOwner: false,
    isCreator: true,
  };
  const apartments = [
    owned,
    joined,
    ...Array.from({ length: 11 }, (_, i) => ({
      ...owned,
      apartmentId: 'apt' + i,
      membershipId: 'member' + i,
      address: '新路' + i,
    })),
  ];
  let count = 1;
  const summaries = [];
  await page.route('**/staff/auth/apartments', (route) =>
    route.fulfill({ json: { data: apartments.slice(0, count) } }),
  );
  await page.route('**/staff/auth/apartments/joined/pin', (route) => {
    joined.pinned = route.request().postDataJSON().pinned;
    return route.fulfill({ json: { data: { pinned: joined.pinned } } });
  });
  await page.route('**/staff/auth/apartment-summaries*', (route) => {
    const url = new URL(route.request().url());
    summaries.push(url.href);
    const ids = url.searchParams
      .getAll('membershipIds')
      .flatMap((value) => value.split(','));
    assert(ids.length > 0 && ids.length <= 12);
    return route.fulfill({
      json: {
        data: apartments
          .slice(0, count)
          .filter(({ membershipId }) => ids.includes(membershipId))
          .map(({ membershipId }) => ({
            membershipId,
            rooms: 12,
            vacant: 2,
            plannedCheckouts: 1,
            readingTasks: 3,
            ...(membershipId === 'joined'
              ? {}
              : { collectibleCount: 1, collectibleAmount: 12.34 }),
            unavailable: [],
          })),
      },
    });
  });
  const search = page.getByPlaceholder('搜索公寓');
  const all = page.getByRole('radio', { name: /全部公寓/, checked: true });
  const overview = page.getByRole('region', { name: '经营汇总' });
  const cards = page.getByRole('article');
  const managed = page.getByRole('radio', { name: /负责运营/, checked: true });
  for (count of [1, 2, 13, 9, 8, 3]) {
    const assigned = count === 2 || count === 13;
    for (const apartment of apartments) apartment.pinned = assigned;
    summaries.length = 0;
    await page.goto('https://ui.test/my-apartments');
    await cards.first().waitFor();
    if (count === 1 || assigned) {
      await cards.first().getByText('空房', { exact: true }).waitFor();
    } else {
      await all.waitFor();
      assert.equal(summaries.length, 0);
    }
    assert.equal(await cards.count(), Math.min(count, 12));
    assert.equal(await overview.count(), Number(assigned));
    if (assigned) {
      await managed.waitFor();
      await overview.getByText(String(count * 12), { exact: true }).waitFor();
      await overview.getByText('仅汇总有权限且已获取的数据').waitFor();
    }
    if (count === 13) {
      await overview.getByText('¥148.08').waitFor();
      await button('紧凑视图').click();
      assert.equal(await cards.getByText('全部房间').count(), 0);
      await button('卡片视图').click();
      await cards.first().getByText('全部房间').waitFor();
      await search.fill('甲路');
      await overview.getByText('12', { exact: true }).waitFor();
      await overview.getByText('—', { exact: true }).waitFor();
      summaries.length = 0;
      await page.getByRole('radio', { name: /全部公寓/ }).click();
      await search.fill('');
      await cards.getByTitle('负责运营').first().waitFor();
      assert.equal(await overview.count(), 0);
      assert.equal(await cards.getByText('空房').count(), 0);
      assert.equal(summaries.length, 0);
    }
    assert.equal(
      await page.getByRole('radiogroup').count(),
      Number(count >= 2),
    );
    assert.equal(await search.count(), Number(count >= 9));
    assert.equal(
      await button('搜索公寓').count(),
      Number(count >= 2 && count <= 8),
    );
    if (count === 8) {
      await button('搜索公寓').click();
      await search.fill('甲路');
      assert.equal(await cards.count(), 1);
      await button('关闭搜索').click();
      assert.equal(await cards.count(), 8);
      assert.equal(summaries.length, 0);
    }
  }
  const group = (name) => page.getByRole('radio', { name });
  const row = page.getByRole('button', { name: /进入.*甲路/ });
  const other = page.getByRole('button', { name: /进入.*乙路/ });
  await group(/负责运营/).click();
  await page.getByText('暂无负责运营的公寓', { exact: true }).waitFor();
  await group(/负责运营/).press('ArrowRight');
  await row.waitFor();
  await other.waitFor();
  await group(/我创建的/).click();
  assert.equal(await overview.count(), 0);
  await other.waitFor();
  assert.equal(await row.count(), 0);
  await group(/我加入的/).click();
  assert.equal(await overview.count(), 0);
  assert.equal(await button('紧凑视图').count(), 0);
  await row.waitFor();
  assert.equal(await other.count(), 0);
  await button('搜索公寓').click();
  await search.fill('甲路');
  for (const action of ['设为负责运营', '取消负责运营']) {
    await row.waitFor();
    assert(
      await row.evaluate(
        (el) => el.getBoundingClientRect().right <= innerWidth,
      ),
    );
    await row.scrollIntoViewIfNeeded();
    await revealAction(page, await row.boundingBox(), button(action));
    assert.equal(new URL(page.url()).pathname, '/my-apartments');
    if (action === '设为负责运营') {
      await page.getByTitle('负责运营').waitFor();
      assert.equal(summaries.length, 0);
      summaries.length = 0;
      await page.reload();
      await managed.waitFor();
      await cards.getByText('空房', { exact: true }).waitFor();
      assert.equal(await page.getByRole('article').count(), 1);
      assert(
        summaries.length &&
          summaries.every(
            (url) => url.includes('joined') && !url.includes('owned'),
          ),
      );
    } else {
      await all.waitFor();
      await other.waitFor();
    }
  }
  await page.route('**/staff/apartment-admin/authorization', (route) =>
    route.fulfill({ json: { data: { ...joined, permissions: [] } } }),
  );
  await page.route('**/staff/auth/apartment-session', (route) =>
    route.fulfill({
      json: {
        data: { ...joined, apartmentToken: 'business', permissions: [] },
      },
    }),
  );
  await group(/全部公寓/).click();
  await button('搜索公寓').click();
  await search.fill('甲路');
  await other.waitFor({ state: 'hidden' });
  summaries.length = 0;
  await row.click();
  await page.waitForURL('**/a/fixture/dashboard');
  await page.getByRole('heading', { name: joined.name, exact: true }).waitFor();
  await button('返回').click();
  await page.getByRole('radio', { name: /全部公寓/, checked: true }).waitFor();
  assert.equal(await overview.count(), 0);
  assert.equal(summaries.length, 0);
  assert.equal(await page.getByPlaceholder('搜索公寓').inputValue(), '甲路');
}

try {
  for (const width of [320, 390, 768, 1440])
    await verifyControls(width, width === 768 ? 'dark' : 'light');
  console.log('组件交互与金额布局检查通过');
} finally {
  await browser.close();
}
