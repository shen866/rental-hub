import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const origin = process.env.TEST_APP_ORIGIN;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const password = 'ApartmentPass123';
const failures = [];

/** 只使用本次构建和隔离库，不请求外部服务。 */
async function client(width, context) {
  const page = await (context ?? (await browser.newContext())).newPage();
  await page.setViewportSize({ width, height: 860 });

  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => failures.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.status() + ' ' + r.url());
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname.startsWith('/client-errors/'))
      return route.fulfill({ status: 204 });
    const path = url.pathname.startsWith('/assets/')
      ? url.pathname
      : '/index.html';
    return route.fulfill({
      path: fileURLToPath(new URL('../dist' + path, import.meta.url)),
    });
  });
  const fill = (name, value) =>
    page
      .locator('input#' + name + ':visible')
      .last()
      .fill(value);
  const click = (label) =>
    page.getByText(label, { exact: true }).last().click();
  const see = async (label) => {
    await page.getByText(label, { exact: true }).last().waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      '页面横向溢出',
    );
  };
  const login = async (account, home = '运营面板') => {
    await page.waitForURL('**/login');
    await fill('account', account);
    await fill('password', password);
    await click('登录');
    await see(home);
  };
  await page.goto(origin);
  return { page, fill, click, see, login };
}
/** 所有者调整合伙人岗位后，旧页面重新聚焦必须退出流水，重新进入只展示新授权。 */
async function verifyRoleRefresh(root, teamRequest) {
  // 工作台缓存可先于明细页的概览请求显示。等原岗位的读取完成后再改岗。
  const overview = root.page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/staff/ledger/overview',
  );
  await root.click('本公寓经营明细');
  await root.see('本月暂无经营流水');
  assert.equal((await overview).status(), 200);
  // 手机转场期间工作台仍挂载，等旧页面卸载后再修改岗位。
  await root.page
    .locator('a')
    .filter({ hasText: '本公寓经营明细' })
    .waitFor({ state: 'detached' });
  const headers = {
    authorization: await teamRequest.headerValue('authorization'),
  };
  const teamUrl = teamRequest.url();
  const response = await root.page.request.get(teamUrl, { headers });
  assert.equal(response.status(), 200);
  const { members, roles } = (await response.json()).data;
  const member = members.find(
    (item) => !item.isOwner && item.roles.includes('合伙人'),
  );
  const operator = roles.find((item) => item.code === 'operator');
  const result = await root.page.request.put(
    new URL('members/' + member.membershipId + '/roles', teamUrl).href,
    {
      headers,
      data: { roleId: operator.id },
    },
  );
  assert.equal(result.status(), 200);
  await root.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await root.page.waitForURL('**/my-apartments');
  await root.see('租房管家');
  await root.click('甲路');
  await verifyDashboard(root.page);
  assert.equal(await root.page.getByText('本公寓经营明细').count(), 0);
  assert.equal(await root.page.getByText('本月暂无经营流水').count(), 0);
}

/** 仅修改本次浏览器响应，模拟抄表统计失败，核对大额换行和重试。 */
async function verifyCardRecovery({ page, see }) {
  await page.route(
    '**/auth/apartment-summaries*',
    async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const [card] = json.data;
      delete card.readingTasks;
      Object.assign(card, {
        unavailable: ['readings'],
        collectibleCount: 1,
        collectibleAmount: 12345678.9,
      });
      await route.fulfill({ response, json });
    },
    { times: 1 },
  );
  await page.reload();
  const amount = page.getByText(/12,345,678.90/);
  await amount.waitFor();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme });
      await see('统计暂不可用，点击重试');
      assert(
        await amount.evaluate(
          (el) => el.getBoundingClientRect().right <= innerWidth,
        ),
      );
    }
  }
  assert.equal(await page.getByText('待抄表').count(), 0);
  await page.getByRole('button', { name: /点击重试/ }).click();
  await see('待抄表');
  await amount.waitFor({ state: 'detached' });
}

/** 用键盘将公寓设为本人负责运营。 */
async function markManaged({ page }, address) {
  const card = page.getByRole('article').filter({ hasText: address });
  const pin = card.getByRole('button', { name: '设为负责运营', exact: true });
  await pin.focus();
  // 聚焦时侧滑按钮从屏幕外展开，等它稳定后再按键。
  await pin.click({ trial: true });
  await pin.press('Enter');
  await card
    .getByRole('button', { name: '取消负责运营' })
    .waitFor({ state: 'attached' });
}

/** 卡头键盘进入工作台，统计直达业务列表，返回时恢复焦点，刷新后仍能逐级返回。 */
async function verifyCards({ page, see }) {
  const card = page.getByRole('button', { name: /进入.*甲路/ });
  const apartment = page.getByRole('article').filter({ has: card });
  await apartment.getByText('空房').waitFor();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme });
      await see('全部房间');
      const bounds = await card.boundingBox();
      assert(bounds && bounds.height >= 44 && bounds.x + bounds.width <= width);
      assert.equal(await card.locator('a,button').count(), 0);
    }
  }
  await page.setViewportSize({ width: 390, height: 860 });
  await page.getByRole('radio', { name: /负责运营/, checked: true }).waitFor();
  assert.equal(await page.getByPlaceholder('搜索公寓').count(), 0);
  await card.press('Enter');
  await page.waitForURL('**/a/*/dashboard');
  const dashboard = page.url();
  await page.getByRole('link', { name: '房间', exact: true }).click();
  await page.waitForURL('**/rooms');
  const back = page.getByRole('button', { name: '返回', exact: true });
  await back.click();
  await page.waitForURL(dashboard);
  await back.click();
  await page.waitForURL('**/my-apartments');
  await card.waitFor();
  assert(await card.evaluate((node) => node === document.activeElement));
  await see('乙路');
  const base = dashboard.slice(0, -'dashboard'.length);
  for (const [label, path] of [
    ['全部房间', 'rooms'],
    ['空房', 'rooms?status=VACANT'],
    ['待退房', 'leases?activity=CHECKOUT_PLANNED'],
    ['待抄表', 'operations/meter-readings'],
  ]) {
    await apartment.getByText(label, { exact: true }).click();
    await page.waitForURL(base + path);
    await back.click();
    await page.waitForURL('**/my-apartments');
    await card.waitFor();
  }
  await card.click();
  await page.waitForURL(dashboard);
  await jump(page, '公寓配置');
  await page.waitForURL('**/manage/preferences');
  assert(
    await page.evaluate(
      () => history.state?.epoch === localStorage.getItem('apartmentEpoch'),
    ),
    '配置页应在转场前标记公寓会话',
  );
  await page.reload();
  await see('本公寓经营设置');
  await back.click();
  await page.waitForURL(dashboard);
  await page.goBack();
  await see('运营面板');
}

async function verifyDashboard(page) {
  await page
    .getByRole('heading', {
      name: '同名公寓'.repeat(10),
      level: 1,
      exact: true,
    })
    .waitFor();
}

async function returnToApartments(page) {
  await verifyDashboard(page);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL('**/my-apartments');
}

/** 从业务列表转到本寓其他页面，菜单开关不能污染返回历史。 */
async function jump(page, name) {
  const url = page.url();
  assert.equal(
    await page.getByRole('navigation', { name: '主导航' }).count(),
    0,
  );
  await page.getByRole('button', { name: '全部功能', exact: true }).click();
  const menu = page.getByRole('navigation', { name: '公寓功能' });
  await menu.waitFor();
  assert.equal(page.url(), url);
  assert(
    await menu.evaluate((el) => el.scrollWidth <= el.clientWidth),
    '功能面板溢出',
  );
  await menu.getByRole('link', { name, exact: true }).click();
  await menu.waitFor({ state: 'hidden' });
}

/** 检查一级导航和各任务入口生成的实际 URL，浏览器返回必须仍在原公寓。 */
async function verifyRoutes({ page }) {
  const scope = new URL(page.url()).pathname.split('/').slice(0, 3).join('/');
  assert.match(scope, /^\/a\/[0-9a-f-]{36}$/);
  for (const [label, route] of [
    ['账单', 'finance/bills'],
    ['租约', 'leases'],
    ['房源', 'rooms'],
  ]) {
    await jump(page, label);
    await page.waitForURL('**' + scope + '/' + route);
    await page
      .getByRole('heading', { name: label, exact: true })
      .first()
      .waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      '一级页面横向溢出 ' + label,
    );
  }
  // 返回租约页会同时请求列表、状态统计和待退房数量。分两组验证真实的返回路径。
  const verifyReturn = async (source, targets) => {
    for (const [label, route] of targets) {
      await jump(page, label);
      await page.waitForURL('**' + scope + '/' + route);
      if (label === '招租')
        await page
          .getByRole('heading', { name: '招租', exact: true })
          .waitFor();
      else await page.locator('[data-detail-page-frame] h1').first().waitFor();
      assert.equal(
        await page.getByText('全部公寓', { exact: true }).count(),
        0,
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        '二级页面横向溢出 ' + label,
      );
      await page.goBack();
      await page.waitForURL('**' + scope + '/' + source);
    }
  };
  /** 相邻业务共用当前列表页，切换不应增加返回层级。 */
  async function switchSections(names) {
    const url = page.url();
    for (const name of names) {
      await page.getByRole('option', { name, exact: true }).click();
      await page
        .getByRole('option', { name, exact: true, selected: true })
        .waitFor();
      assert.equal(page.url(), url);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
  }
  await switchSections(['水电抄表', '工单', '房间']);
  await verifyReturn('rooms', [
    ['招租', 'operations/bookings'],
    ['经营明细', 'finance/overview'],
  ]);
  await jump(page, '账单');
  await page.waitForURL('**' + scope + '/finance/bills');
  await switchSections(['收支流水', '应付支出', '押金台账', '应收账单']);
  await jump(page, '租约');
  await page.waitForURL('**' + scope + '/leases');
  await switchSections(['退房结算', '租约列表']);
  await verifyReturn('leases', [
    ['公寓档案', 'property'],
    ['附加费类型', 'manage/fee-types'],
    ['租客与房东', 'manage/people'],
    ['数据迁移', 'manage/imports/migration'],
  ]);
}

/** 底部面板和桌面抽屉共用单行标题栏，关闭入口固定在标题右侧。 */
async function verifyOverlayHeading(dialog, title) {
  const header = dialog.locator('header').filter({
    has: dialog.page().getByRole('heading', { name: title, exact: true }),
  });
  await header
    .getByRole('button', { name: '关闭' + title, exact: true })
    .waitFor();
  assert.equal((await header.innerText()).trim(), title);
  assert.equal(await header.getByRole('button').count(), 1);
  const layout = await header.evaluate((bar) => {
    const text = document.createRange();
    text.selectNodeContents(bar.querySelector('h1, h2'));
    const bounds = text.getBoundingClientRect();
    const button = bar.querySelector('button');
    return {
      top: bounds.top - bar.getBoundingClientRect().top,
      gap: button.getBoundingClientRect().left - bounds.right,
      width: button.offsetWidth,
      height: button.offsetHeight,
    };
  });
  assert(
    layout.top >= 12 &&
      layout.gap > 0 &&
      layout.width >= 44 &&
      layout.height >= 44,
    title + JSON.stringify(layout),
  );
}

/** 下钻后查看单项分布，选择统计值只更新当前列表，返回一步到公寓首页。 */
async function verifyStatistics({ page, see }) {
  const overview = page.getByRole('region', { name: '公寓概况' });
  const back = page.getByRole('button', { name: '返回', exact: true });
  for (const name of ['房间', '租约', '账单']) {
    await overview.getByRole('link', { name, exact: true }).click();
    const trigger = page.getByRole('button', {
      name: name + '统计',
      exact: true,
    });
    await trigger.waitFor();
    const url = page.url();
    assert.equal(
      await page
        .locator('header')
        .getByRole('link', { name: '工作台' })
        .count(),
      0,
    );
    await trigger.click();
    const stats = page.getByRole('region', {
      name: name + '状态',
      exact: true,
    });
    await stats.waitFor();
    await verifyOverlayHeading(
      page.getByRole('dialog', { name: name + '统计', exact: true }),
      name + '统计',
    );
    assert(
      await stats.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          Array.from(el.querySelectorAll('button')).every(
            (button) => button.offsetWidth >= 44 && button.offsetHeight >= 44,
          ),
      ),
      name + '统计面板或点击区域尺寸异常',
    );
    if (name === '房间') {
      assert.equal(await stats.getByText('全部房间').count(), 0);
      await stats.getByRole('button', { name: /空置/ }).click();
      await see('没有符合条件的房间');
      await page.getByRole('tab', { name: '空置', selected: true }).waitFor();
    } else if (name === '租约') {
      await stats.getByText('共 0 份', { exact: true }).waitFor();
      assert.equal(
        await stats.getByRole('button', { name: /^(全部|共)/ }).count(),
        0,
      );
      await stats.getByRole('button', { name: /待退房/ }).click();
      await see('没有符合筛选条件的租约');
      await page
        .getByRole('button', { name: /待退房/, pressed: true })
        .waitFor();
    } else {
      await page.getByRole('button', { name: '全部月份', exact: true }).click();
      await page
        .getByRole('dialog', { name: '全部月份', exact: true })
        .getByText(/年 \d+ 月/)
        .first()
        .click();
      await stats.getByRole('button', { name: /部分收款/ }).click();
      await page
        .getByRole('heading', { name: /^\d{4}-\d{2} · 部分收款$/ })
        .waitFor();
      await trigger.click();
      await page.getByRole('button', { name: '全部月份', exact: true }).click();
      await stats.getByRole('button', { name: /未收齐/ }).click();
      await see('全部月份 · 未收齐');
    }
    await stats.waitFor({ state: 'hidden' });
    assert.equal(page.url(), url);
    await back.click();
    await page.waitForURL('**/dashboard');
  }
}

/** 新增两间并按层调整目标价，核对未选择的单间保持原价。 */
async function verifyRoomMatrix({ page, click, fill, see }) {
  await click('新增房间');
  await click('添加楼层');
  await click('1');
  await click('01');
  await click('02');
  const parentSave = page.getByRole('button', {
    name: '保存新增房间',
    exact: true,
    includeHidden: true,
  });
  assert(
    await parentSave.evaluate((button) => !!button.closest('[inert]')),
    '子抽屉打开时锁定上层保存操作',
  );
  await click('添加 2 间房间');
  await page
    .getByRole('dialog', { name: '添加楼层' })
    .waitFor({ state: 'hidden' });
  await click('添加编号');
  const numbers = page.getByRole('dialog', { name: '添加编号', exact: true });
  await numbers.getByText('03', { exact: true }).click();
  await numbers.getByRole('button', { name: '关闭添加编号' }).click();
  await click('放弃修改');
  await numbers.waitFor({ state: 'hidden' });
  await see('保存新增的 2 间房');
  await page.getByRole('button', { name: '关闭新增房间' }).click();
  await click('继续填写');
  await page.getByRole('button', { name: '交换行列' }).click();
  await fill('targetRent', '2300');
  await click('保存新增的 2 间房');
  await see('已选 0 / 3 间');
  await page
    .getByRole('dialog', { name: '新增房间' })
    .waitFor({ state: 'hidden' });
  const floor = page.getByRole('group', { name: '1 层', exact: true });
  assert.equal(await floor.getByText('¥2,300.00').count(), 2);
  await floor.getByRole('button', { name: '选中本层' }).click();
  await page.getByRole('button', { name: '批量定价', exact: true }).click();
  const pricing = page.getByRole('dialog', { name: '批量定价', exact: true });
  await fill('targetRent', '2500');
  await pricing.getByRole('button', { name: '关闭批量定价' }).click();
  await click('放弃修改');
  await pricing.waitFor({ state: 'hidden' });
  await see('已选 2 / 3 间');
  assert.equal(await floor.getByText('¥2,300.00').count(), 2);
  await page.getByRole('button', { name: '批量定价', exact: true }).click();
  assert.equal(await pricing.locator('#targetRent').inputValue(), '');
  await fill('targetRent', '2800');
  await click('为 2 间房定价');
  const confirmation = page.locator('.adm-dialog');
  await confirmation.getByText(/101、102|102、101/).waitFor();
  await click('确认定价');
  await see('已选 0 / 3 间');
  assert.equal(await floor.getByText('¥2,800.00').count(), 2);
  await see('¥1,600.00');
}

/** 长公寓名不挤压租约统计，待退房筛选可直接切换并恢复列表。 */
async function verifyLeaseSummary(page) {
  await jump(page, '租约');
  await page.waitForURL('**/a/*/leases');

  const total = page.getByText('共 1 份租约', { exact: true });
  const checkouts = page.getByRole('button', { name: '待退房 0', exact: true });
  await total.waitFor();
  await checkouts.waitFor();
  const lease = page.getByRole('button', { name: /甲路租客的租约详情/ });
  await lease.getByText(/未结清/).waitFor();
  assert.equal(await page.getByRole('button', { name: /^收款 / }).count(), 0);
  await lease.press('Enter');
  await page.waitForURL('**/a/*/leases/*');
  await page.getByRole('button', { name: /^收款 .*3,200/ }).waitFor();
  await page.getByText('账单流水', { exact: true }).click();
  await page
    .getByRole('button', { name: /查看账单 ZD-/ })
    .first()
    .click();
  await page.waitForURL('**/finance/bills/*');
  await page.getByRole('button', { name: '分享账单' }).waitFor();
  await page.goBack();
  await page.waitForURL('**/a/*/leases/*');
  await page.goBack();
  await page.waitForURL('**/a/*/leases');
  await page.getByRole('link', { name: '待收款', exact: true }).click();
  await page.waitForURL('**/finance/bills?view=COLLECTIBLE');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL('**/a/*/leases');
  const viewport = page.viewportSize();
  for (const width of [320, 390, 467, 768, 1440]) {
    await page.setViewportSize({ width, height: 792 });
    const count = await total.boundingBox();
    const toggle = await checkouts.boundingBox();
    assert.ok(count && toggle && toggle.height >= 44 && toggle.width >= 44);
    assert.ok(
      Math.abs(count.y + count.height / 2 - toggle.y - toggle.height / 2) <= 1,
      `租约统计未对齐 ${width}px`,
    );
    assert.ok(
      count.x + count.width <= toggle.x &&
        toggle.x + toggle.width <= width - 12,
      `租约统计超出内容区 ${width}px`,
    );
  }
  await page.setViewportSize(viewport);
  await checkouts.click();
  await page.getByText('没有符合筛选条件的租约').waitFor();
  assert.equal(await checkouts.getAttribute('aria-pressed'), 'true');
  await checkouts.click();
  await total.waitFor();
  assert.equal(await checkouts.getAttribute('aria-pressed'), 'false');
}

/** 在甲路实际签约、收款。乙路也有 301，切换时核对数据和筛选范围。 */
async function verifyCollection({ page, click, fill, see }) {
  await click('登记拿房合同');
  await click('新增房东');
  await fill('name', '甲路房东');
  await fill('phone', '13900004101');
  await click('保存');
  await page
    .getByText('甲路房东 · 139****4101', { exact: true })
    .last()
    .waitFor();
  await page.getByText('请选择日期', { exact: true }).first().click();
  await click('确定');
  await click('24个月');
  await click('已接管');
  await fill('rentAmount', '1200');
  await fill('paymentDay', '1');
  await fill('depositAmount', '1200');
  await click('请选择日期');
  await click('确定');
  await click('录入合同');
  await page
    .getByText(/合同生效/)
    .first()
    .waitFor();
  await page.waitForURL('**/property?section=contracts');
  await click('公寓操作');
  await click('查看房间');
  await page.waitForURL('**/rooms');
  await page.getByRole('link', { name: /查看房间 301/ }).click();
  await click('立即签约');
  await page.getByPlaceholder('请输入姓名').fill('甲路租客');
  await page.getByPlaceholder('请输入手机号').fill('13900004102');
  await click('12个月');
  assert.equal(
    await page.locator('input#rentAmount:visible').inputValue(),
    '1600',
  );
  await fill('roomDepositAmount', '1600');
  await fill('initialWaterReading', '10');
  await fill('initialPowerReading', '50');
  await click('确认签约');
  await page
    .getByText(/3,200.00/)
    .first()
    .waitFor();
  await page.goBack();
  await page.waitForURL('**/rooms/*');
  await page.goBack();
  await page.waitForURL('**/rooms');
  await verifyLeaseSummary(page);
  await jump(page, '工作台');
  await returnToApartments(page);
  await page
    .getByRole('article')
    .filter({ hasText: '甲路' })
    .getByText(/3,200.00/)
    .click();
  await page.waitForURL('**/finance/bills?view=COLLECTIBLE');
  await see('全部月份 · 未收齐');
  await page.getByText(/ZD-/).first().waitFor();
  await page.getByRole('button', { name: '按月查看' }).click();

  await page.getByRole('button', { name: /选择账单月份/ }).waitFor();
  assert.equal(
    await page.getByRole('button', { name: /选择账单月份/ }).count(),
    1,
  );
  await page.getByPlaceholder('搜索账单号、租客或房间').fill('甲路租客');
  await page.getByText(/ZD-/).first().click();
  await page.waitForURL('**/finance/bills/*');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL('**/finance/bills?view=COLLECTIBLE');
  assert.equal(
    await page.getByPlaceholder('搜索账单号、租客或房间').inputValue(),
    '甲路租客',
  );
  const bill = page
    .getByRole('button', { name: /查看 .*账单 ZD-.*详情/ })
    .first();
  await bill.waitFor();
  assert.equal(
    await page
      .getByRole('button', { name: /去收款|分享账单|登记追缴/ })
      .count(),
    0,
  );
  await bill.click();
  await page.waitForURL('**/finance/bills/*');
  await click('登记收款');
  await click('微信');
  await click('确认收款');
  const dialog = page.locator('.adm-dialog');
  await dialog.getByText('甲路', { exact: true }).waitFor();
  await dialog
    .getByText(/甲路租客/)
    .first()
    .waitFor();
  await click('确认登记');
  await see('已结清');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await see('0 张待收账单');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL('**/my-apartments');
  await see('运营面板');
  await click('甲路');
  await verifyDashboard(page);
}
/** 服务端已完成付款，但客户端没有收到响应。刷新后仍须核对流水才能继续。 */
async function verifyLostExpense({ page, click, see }) {
  const endpoint = '**/staff/expenses/manual';
  const submitted = [];
  await page.route(endpoint, async (route) => {
    submitted.push(route.request().postDataJSON());
    const response = await route.fetch();
    assert.equal(response.status(), 201);
    await route.abort('failed');
  });
  await click('登记支出');
  const dialog = page.getByRole('dialog', { name: '登记支出', exact: true });
  await dialog.getByText('清洁保洁', { exact: true }).click();
  await dialog.locator('#expenseCategory').fill('乙路保洁核对');
  await dialog.locator('#amount').fill('123.45');
  await dialog.getByText('已付款', { exact: true }).click();
  await dialog.getByText('现金', { exact: true }).click();
  const submit = dialog.getByRole('button', { name: '登记支出', exact: true });
  await submit.click();
  await see('上笔收付款结果待核对');
  assert.equal(submitted[0].paid, true);
  assert.match(submitted[0].requestId, /^[0-9a-f-]{36}$/);
  await submit.click();
  await page.getByText(/上笔收付款结果未知/).waitFor();
  assert.equal(submitted.length, 1);
  await page.unroute(endpoint);
  await page.reload();
  await see('上笔收付款结果待核对');
  await click('前往核对');
  const flow = page.getByText('乙路保洁核对', { exact: true });
  await flow.waitFor();
  assert.equal(await flow.count(), 1);
  await page
    .getByText(/123[.]45/)
    .first()
    .waitFor();
  await click('核对后重新进入公寓');
  await click('返回核对');
  await see('上笔收付款结果待核对');
  await click('核对后重新进入公寓');
  await click('已核对流水');
  await see('运营面板');
  await click('乙路');
  await page.waitForURL('**/a/*/dashboard');
  await see('登记支出');
  assert.equal(await page.getByText('上笔收付款结果待核对').count(), 0);
}

try {
  const root = await client(1440);
  await root.login('13900000100', '系统概览');
  await root.page.waitForURL('**/platform');
  await root.see('系统监测');
  await root.page.getByRole('button', { name: '切换至运营面板' }).click();
  await root.page.waitForURL('**/my-apartments');
  await root.page.getByRole('button', { name: '切换至系统管理' }).click();
  await root.page.waitForURL('**/platform');
  await root.see('服务就绪（含数据库）');
  await root.see('正常');
  await root.click('短信验证码');
  await root.page.waitForURL('**/platform/sms');
  await root.click('配置接口');
  await root.fill('secret', 'sample_template');
  await root.click('保存配置');
  await root.click('确定');
  await root.see('发送测试短信');
  await root.page.setViewportSize({ width: 375, height: 812 });
  await root.click('编辑配置');
  await root.click('自定义接口');
  await root.see('POST JSON');
  await root.click('POST JSON');
  await root.fill('url', 'https://sms.example.com/send');
  await root.fill('header', 'Bearer');
  await root.fill('secret', 'sample_token');
  await root.click('保存配置');
  await root.click('确定');
  await root.see('POST · JSON');
  await root.page.setViewportSize({ width: 1440, height: 860 });
  await root.page.goBack();
  await root.click('公寓管理');
  await root.page.waitForURL('**/platform/apartments');
  await root.page.goBack();
  await root.click('操作审计');
  await root.page.waitForURL('**/platform/audit');
  await root.page.goBack();

  await root.click('角色管理');
  await root.click('新建角色');
  await root.fill('name', '测试审计员');
  await root.click('查看操作日志');
  await root.fill('reason', '测试角色配置');
  await root.click('保存角色');
  await root.click('确定');
  await root.see('测试审计员');
  await root.page.goBack();
  await root.click('用户管理');
  const mobile = await client(390);
  await mobile.login('13900000101');
  await mobile.see('还没有公寓');
  await mobile.see('加入公寓');
  assert(
    await mobile.page.getByRole('button', { name: '新建公寓' }).isDisabled(),
  );
  const accountRow = root.page.getByRole('button', {
    name: '查看用户详情 经营者',
  });
  await accountRow.focus();
  await root.page.keyboard.press('Tab');
  await root.page.keyboard.press('Enter');
  await root.page.getByText('自定义', { exact: true }).first().click();
  await root.page.getByRole('textbox', { name: '拥有公寓上限' }).fill('2');
  await root.fill('reason', '核对通过');
  await root.click('保存配额');
  await root.click('确定');
  await root.page.getByText(/拥有公寓 0 .* 2/).waitFor();
  async function toggleAudit() {
    await accountRow.click();
    await root.click('编辑系统角色');
    await root.page
      .locator('form')
      .getByText('测试审计员', { exact: true })
      .first()
      .click();
    await root.fill('reason', '调整审计角色');
    await root.click('保存系统角色');
    await root.click('确定');
    await root.page
      .getByRole('button', { name: '编辑系统角色', exact: true })
      .waitFor();
    await root.page.getByRole('button', { name: '关闭用户详情' }).click();
    await root.page
      .getByRole('dialog', { name: '用户详情' })
      .waitFor({ state: 'hidden' });
  }
  await toggleAudit();
  const auditor = await client(390);
  await auditor.login('13900000101');
  await auditor.page.getByRole('button', { name: '切换至系统管理' }).click();
  await auditor.see('操作审计');
  for (const label of ['用户管理', '公寓管理', '智能导入模型配置'])
    assert.equal(
      await auditor.page.getByText(label, { exact: true }).count(),
      0,
    );
  await auditor.page.context().close();
  await toggleAudit();
  await root.page.goto(origin + '/my-apartments');
  await mobile.page.reload();
  for (const address of ['甲路', '乙路']) {
    if (address === '乙路') {
      const singleOwner = await client(320);
      await singleOwner.login('13900000101');
      await markManaged(singleOwner, '甲路');
      await singleOwner.see('甲路');
      await singleOwner.see('空房');
      assert.equal(new URL(singleOwner.page.url()).pathname, '/my-apartments');
      await verifyCardRecovery(singleOwner);
      await singleOwner.page.context().close();
    }
    if (address === '乙路') {
      await mobile.page.reload();
      await mobile.see('甲路');
      assert.equal(await mobile.page.getByText('新建公寓').count(), 0);
      await mobile.page.getByRole('button', { name: '个人账号' }).click();
    }
    await mobile.click('新建公寓');
    await mobile.fill('name', '同名公寓'.repeat(10));
    await mobile.fill('address', address);
    await mobile.click('取消');
    await mobile.click('继续填写');
    assert.equal(
      await mobile.page.locator('input#address').inputValue(),
      address,
    );
    await mobile.click('默认水电单价');
    await mobile.fill('defaultWaterUnitPrice', '4.6');
    await mobile.fill('defaultPowerUnitPrice', '0.85');
    await mobile.click('默认水电单价');
    await mobile.see('水 ¥4.60/吨 · 电 ¥0.85/度');
    await mobile.click('创建公寓');
    await verifyDashboard(mobile.page);
    await mobile.page.waitForURL('**/a/*/dashboard');
    await mobile.click('房间');
    await mobile.page.waitForURL('**/a/*/rooms');
    if (address === '甲路') await mobile.click('房间管理');
    else {
      const originalRooms = mobile.page.url();
      await mobile.page.goto(originalRooms + '/pricing');
      await mobile.page.waitForURL('**/my-apartments');
      await mobile.click('打开链接');
      await mobile.page.waitForURL(originalRooms + '/batch');
    }
    await mobile.page.waitForURL('**/rooms/batch');
    await mobile.see('新增房间');
    assert.equal(await mobile.page.locator('main form').count(), 0);
    const editor = mobile.page.getByRole('dialog', {
      name: '新增房间',
      exact: true,
    });
    await mobile.click('新增房间');
    await verifyOverlayHeading(editor, '新增房间');
    await mobile.click('添加楼层');
    await mobile.click('3');
    await mobile.click('01');
    await mobile.click('添加 1 间房间');
    await mobile.click('保存新增的 1 间房');
    await editor.waitFor({ state: 'hidden' });
    await mobile.see('未定价');
    assert.equal(
      await mobile.page
        .getByRole('button', { name: /选择房间 10[12]/ })
        .count(),
      0,
    );
    if (address === '甲路') {
      await mobile.click('301');
      await mobile.click('房间定价');
      const pricing = mobile.page.getByRole('dialog', {
        name: '房间定价',
        exact: true,
      });
      await pricing.locator('form').waitFor();
      await mobile.fill('targetRent', '1600');
      await mobile.click('为 1 间房定价');
      await mobile.click('确认定价');
      await mobile.see('¥1,600.00');
      await pricing.waitFor({ state: 'hidden' });
      await verifyRoomMatrix(mobile);
      for (const width of [320, 390, 768, 1440]) {
        await mobile.page.setViewportSize({ width, height: 860 });
        for (const colorScheme of ['dark', 'light']) {
          await mobile.page.emulateMedia({ colorScheme });
          await mobile.see('已选 0 / 3 间');
        }
      }
      await mobile.click('新增房间');
      await verifyOverlayHeading(editor, '新增房间');
      await mobile.click('添加楼层');
      await mobile.click('4');
      await mobile.click('01');
      await mobile.click('添加 1 间房间');
      await editor.getByRole('button', { name: '保存新增的 1 间房' }).waitFor();
      // 外层抽屉入场时会产生亚像素偏移，等右边界贴齐视口再断言尺寸。
      await mobile.page.waitForFunction(
        (dialog) => dialog.getBoundingClientRect().right === innerWidth,
        await editor.elementHandle(),
      );
      const bounds = await editor.boundingBox();
      assert(
        bounds && bounds.width <= 720 && bounds.height === 860,
        JSON.stringify(bounds),
      );
      await mobile.page.keyboard.press('Escape');
      await mobile.click('放弃修改');
      await editor.waitFor({ state: 'hidden' });
      await mobile.see('已选 0 / 3 间');
      await mobile.page.setViewportSize({ width: 390, height: 860 });
    }
    await mobile.page
      .getByRole('button', { name: '返回', exact: true })
      .click();
    if (address === '乙路') {
      await mobile.see('运营面板');
      await mobile.page.getByRole('radio', { name: /全部公寓/ }).click();
      await markManaged(mobile, '乙路');
      await mobile.page.getByRole('button', { name: /进入.*乙路/ }).click();
      await verifyDashboard(mobile.page);
    } else {
      await mobile.page.waitForURL('**/rooms');
      await jump(mobile.page, '工作台');
    }
    await jump(mobile.page, '公寓配置');
    await mobile.see('本公寓经营设置');
    await mobile.page.reload();
    await mobile.see('本公寓经营设置');
    if (address === '甲路') {
      await mobile.fill('billingLeadDays', '2');
      await mobile.page
        .getByRole('button', { name: '返回', exact: true })
        .click();
      await mobile.click('继续编辑');
      assert.equal(
        await mobile.page.locator('#billingLeadDays').inputValue(),
        '2',
      );
      await mobile.fill('billingLeadDays', '3');
      await mobile.click('保存设置');
      await mobile.see('本公寓设置已保存');
    } else
      assert.equal(
        await mobile.page.locator('#billingLeadDays').inputValue(),
        '7',
      );
    await mobile.page
      .getByRole('button', { name: '返回', exact: true })
      .click();
    await returnToApartments(mobile.page);
  }
  await mobile.see('甲路');
  await mobile.see('乙路');
  await mobile.page.getByRole('radio', { name: /负责运营/ }).click();
  await verifyCards(mobile);
  await mobile.click('甲路');
  await mobile.page.waitForURL('**/a/*/dashboard');
  await verifyDashboard(mobile.page);
  await mobile.see('本公寓经营明细');
  assert.equal(await mobile.page.getByText(/经营毛利/).count(), 0);
  const overview = mobile.page.getByRole('region', { name: '公寓概况' });
  await overview.getByText('共 3 间').waitFor();
  await overview.getByText('有效 0 份').waitFor();
  await overview.getByText('待收 0 张').waitFor();
  assert.equal(await overview.getByText('公寓配置').count(), 0);
  assert.equal(
    await mobile.page
      .getByRole('region', { name: /房间状态|租约状态|账单状态/ })
      .count(),
    0,
  );
  const reminders = mobile.page.getByRole('region', { name: '待办事项' });
  await reminders.getByRole('button', { name: '查看全部' }).click();
  await reminders.getByRole('link', { name: /账单收款/ }).waitFor();
  for (const width of [320, 390, 462, 768, 1440]) {
    await mobile.page.setViewportSize({ width, height: 860 });
    const navigation = mobile.page.getByRole('navigation', { name: '主导航' });
    await navigation.waitFor({ state: width < 1024 ? 'detached' : 'visible' });
    const heading = mobile.page.getByRole('heading', {
      name: '同名公寓'.repeat(10),
      exact: true,
    });
    assert(
      await heading.evaluate((el) => {
        const title = el.getBoundingClientRect();
        const header = el.closest('header').getBoundingClientRect();
        return (
          getComputedStyle(el).textAlign === 'center' &&
          Math.abs(title.left + title.right - header.left - header.right) <= 1
        );
      }),
      '公寓名称未居中 ' + width,
    );
    const headerCard = mobile.page.getByRole('region', {
      name: '公寓信息',
      exact: true,
    });
    await headerCard.getByRole('region', { name: '经营统计' }).waitFor();
    const boxes = await overview
      .getByRole('link')
      .evaluateAll((links) =>
        links.map((link) => link.getBoundingClientRect().toJSON()),
      );
    assert.equal(boxes.length, 4);
    const [rooms, leases, bills, property] = boxes;
    assert(
      rooms.top === leases.top &&
        bills.top === property.top &&
        rooms.bottom <= bills.top &&
        rooms.left === bills.left &&
        leases.left === property.left &&
        rooms.right <= leases.left,
      '公寓入口应按两行两列排列 ' + width,
    );
    for (const name of ['公寓信息', '公寓概况', '待办事项', '经营统计']) {
      const card = mobile.page.getByRole('region', { name, exact: true });
      await card.waitFor();
      const issues = await card.evaluate((el) => {
        const errors = [];
        if (
          el.scrollWidth > el.clientWidth ||
          el.getBoundingClientRect().right > window.innerWidth
        )
          errors.push('卡片超宽');
        for (const link of el.querySelectorAll('a,button')) {
          const rect = link.getBoundingClientRect();
          if (
            rect.width < 44 ||
            rect.height < 44 ||
            link.scrollWidth > link.clientWidth + 1
          )
            errors.push(link.textContent);
        }
        return errors;
      });
      assert.deepEqual(issues, [], name + ' ' + width + ' ' + issues.join(','));
    }
  }
  await mobile.page.setViewportSize({ width: 390, height: 860 });
  await mobile.page
    .getByRole('button', { name: '待收款', exact: true })
    .click();
  await mobile.see('全部月份 · 未收齐');
  await mobile.page.getByRole('button', { name: '返回', exact: true }).click();
  await mobile.page.waitForURL('**/dashboard');
  await verifyStatistics(mobile);
  await mobile.see('本公寓经营明细');
  await mobile.click('登记拿房合同');
  await mobile.page.waitForURL('**/contracts/new');
  await mobile.see('录入拿房合同');
  await mobile.page.setViewportSize({ width: 1440, height: 860 });
  const contract = mobile.page.getByRole('dialog', {
    name: '录入拿房合同',
    exact: true,
  });
  // 等待合同数据加载完成，避免把正在卸载的同名加载页作为抽屉标题栏测量。
  await contract.locator('form').waitFor();
  await verifyOverlayHeading(contract, '录入拿房合同');
  await contract.getByRole('button', { name: '关闭录入拿房合同' }).click();
  await mobile.page.setViewportSize({ width: 390, height: 860 });
  await verifyDashboard(mobile.page);
  await verifyRoutes(mobile);
  await jump(mobile.page, '房源');
  const roomSearch = mobile.page.getByPlaceholder('搜索房间号');
  await roomSearch.fill('301');
  await mobile.page.getByRole('link', { name: /查看房间 301/ }).click();
  await mobile.page.waitForURL('**/rooms/*');
  await jump(mobile.page, '创建租约');
  await mobile.page.waitForURL('**/leases/new');
  await mobile.page.getByRole('button', { name: '返回', exact: true }).click();
  await mobile.page.waitForURL('**/rooms/*');
  await mobile.page.getByRole('button', { name: '核对当前公寓' }).click();
  await mobile.page.locator('.adm-dialog').getByText('甲路').waitFor();
  await mobile.click('知道了');
  await mobile.click('编辑房间');
  const editRoom = mobile.page.getByRole('dialog', {
    name: '编辑房间 301',
    exact: true,
  });
  assert.equal(await editRoom.locator('#roomNo').inputValue(), '301');
  await editRoom.getByRole('button', { name: '关闭编辑房间 301' }).click();
  await editRoom.waitFor({ state: 'hidden' });
  await mobile.page.goBack();
  assert.equal(await roomSearch.inputValue(), '301');
  await jump(mobile.page, '工作台');
  await verifyDashboard(mobile.page);
  await overview.getByRole('link', { name: '公寓档案' }).waitFor();
  await mobile.page
    .getByRole('button', { name: '全部功能', exact: true })
    .click();
  const drawer = mobile.page.getByRole('dialog', { name: '全部功能' });
  await verifyOverlayHeading(drawer, '全部功能');
  for (const width of [320, 390, 768, 1440]) {
    await mobile.page.setViewportSize({ width, height: 860 });
    const narrow = width < 1024;
    const menu = mobile.page.getByRole('navigation', {
      name: narrow ? '公寓功能' : '主导航',
    });
    await menu.waitFor();
    assert.deepEqual(await menu.getByRole('heading').allTextContents(), [
      '日常经营',
      '公寓管理',
    ]);
    const sections = menu.locator('section');
    for (const label of ['工作台', '账单', '招租', '房源', '租约']) {
      await sections
        .first()
        .getByRole('link', { name: label, exact: true })
        .waitFor();
    }
    for (const label of ['公寓档案', '拿房合同', '经营明细', '公寓配置']) {
      await sections
        .last()
        .getByRole('link', { name: label, exact: true })
        .waitFor();
    }
    for (const colorScheme of ['dark', 'light']) {
      await mobile.page.emulateMedia({ colorScheme });
      assert(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth));
      assert.equal(await mobile.page.getByText(/^(个人账号|管理)$/).count(), 0);
      assert.equal(
        await mobile.page
          .locator(
            'a[href$="/manage"], a[href$="/account"], [aria-label="个人账号"]',
          )
          .count(),
        0,
      );
      assert.equal(
        await menu.getByRole('link', { name: /公寓档案/ }).count(),
        1,
      );
    }
    if (width === 768) {
      await drawer.getByRole('button', { name: '关闭全部功能' }).click();
      await drawer.waitFor({ state: 'hidden' });
    }
  }
  const sidebar = mobile.page.getByRole('navigation');
  await mobile.page.setViewportSize({ width: 1280, height: 860 });
  const identity = sidebar.getByRole('button', { name: '切换公寓' });
  await identity.waitFor();
  const apartmentBounds = await identity.boundingBox();
  const firstLink = await sidebar
    .getByRole('link', { name: '工作台', exact: true })
    .boundingBox();
  assert(
    apartmentBounds &&
      firstLink &&
      apartmentBounds.y + apartmentBounds.height <= firstLink.y,
    '当前公寓与主导航重叠',
  );
  await sidebar.getByRole('link', { name: '房源', exact: true }).click();
  await mobile.page.waitForURL('**/rooms');
  await mobile.page.getByText('工单', { exact: true }).click();
  await mobile.click('未完成');
  await mobile.click('维修');
  await mobile.see('没有符合条件的工单');
  await sidebar.getByRole('link', { name: '招租', exact: true }).click();
  await mobile.page.waitForURL('**/operations/bookings');
  await mobile.click('待签约');
  await mobile.see('没有符合筛选条件的预订');
  await mobile.page.goBack();
  await mobile.see('没有符合条件的工单');
  await mobile.page
    .getByRole('option', { name: '维修', selected: true })
    .waitFor();
  await mobile.page
    .getByRole('tab', { name: '未完成', selected: true })
    .waitFor();
  await mobile.page.goBack();
  await mobile.page.waitForURL('**/dashboard');
  await mobile.page.setViewportSize({ width: 390, height: 860 });
  await returnToApartments(mobile.page);
  await mobile.page
    .locator('header')
    .getByRole('button', { name: '个人账号' })
    .click();
  await mobile.page.waitForURL('**/account');
  await mobile.click('修改密码');
  await mobile.page.waitForURL('**/account/password');
  await mobile.page.goBack();
  await mobile.see('个人账号');
  await mobile.page.goBack();
  await mobile.page.waitForURL('**/my-apartments');
  await mobile.click('甲路');
  await verifyDashboard(mobile.page);
  const teamRequest = mobile.page.waitForRequest('**/apartment-admin/team');
  await jump(mobile.page, '成员管理');
  await mobile.click('邀请成员');
  await mobile.fill('phone', '13900000100');
  await mobile.click('合伙人');
  await mobile.click('发出邀请');
  await mobile.see('一次性凭证');
  const invite = await mobile.page.getByText(/^[a-f0-9]{64}$/).innerText();
  await root.page.goto(origin + '/my-apartments');
  await root.see('有 1 条待接受邀请，点击「加入公寓」查看。');
  await root.click('加入公寓');
  await root.page.getByRole('button', { name: /查看邀请 .*甲路/ }).click();
  await root.fill('token', invite);
  await root.click('接受邀请');
  await root.page.waitForURL('**/my-apartments');
  await markManaged(root, '甲路');
  await root.click('甲路');
  await verifyDashboard(root.page);
  assert.equal(await root.page.getByText('个人账号').count(), 0);
  assert.equal(await root.page.getByText('成员与角色').count(), 0);
  assert.equal(await root.page.getByText('邀请成员').count(), 0);
  assert.equal(await root.page.getByText('本公寓经营设置').count(), 0);
  const memberPath = new URL('manage/members', root.page.url()).href;
  await root.page.goto(memberPath);
  await root.see('打开链接');
  await root.click('打开链接');
  await root.see('当前角色没有此管理权限。');
  await root.page.goBack();
  await root.see('运营面板');
  await root.click('甲路');
  await root.page
    .getByRole('navigation')
    .getByRole('link', { name: '工作台' })
    .click();
  await root.page.waitForURL('**/a/*/dashboard');
  await root.click('本公寓经营明细');
  await root.see('经营流水');
  assert.equal(await root.page.getByText('导出本月流水').count(), 0);
  await root.see('本月暂无经营流水');
  await root.page.goBack();
  await verifyDashboard(root.page);
  await root.page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('button', { name: '切换公寓' })
    .click();
  await root.see('运营面板');
  await root.click('甲路');
  await root.page.waitForURL('**/a/*/dashboard');
  await root.page.getByRole('button', { name: '返回', exact: true }).click();

  await root.see('运营面板');
  await root.page.goto(origin + '/bills');
  await root.see('页面不存在');
  await root.click('返回首页');
  await root.see('系统管理');
  await root.click('个人账号');
  await root.click('退出登录');
  await root.page.locator('.adm-dialog').getByText('确定').click();
  await root.page.waitForURL('**/login');
  await root.fill('account', '13900000100');
  await root.fill('password', password);
  await root.click('登录');
  await root.see('系统管理');
  await root.page.waitForURL('**/platform');
  await root.page.getByRole('button', { name: '切换至运营面板' }).click();
  await root.see('合伙人');
  await root.see('甲路');
  assert.equal(await root.page.getByText('空房', { exact: true }).count(), 0);
  assert.equal(await root.page.getByText(/待收款/).count(), 0);
  await root.click('甲路');
  await verifyDashboard(root.page);
  await root.page.setViewportSize({ width: 320, height: 740 });
  await root.page
    .getByRole('button', { name: '全部功能', exact: true })
    .click();
  const partnerMenu = root.page.getByRole('navigation', { name: '公寓功能' });
  await partnerMenu.getByRole('link', { name: '经营明细' }).waitFor();
  assert.equal(
    await partnerMenu
      .getByRole('link', { name: /抄表录入|创建租约|成员管理|待收款|账单/ })
      .count(),
    0,
  );
  await root.page.keyboard.press('Escape');
  await partnerMenu.waitFor({ state: 'hidden' });
  await verifyRoleRefresh(root, await teamRequest);
  await mobile.click('关闭');
  await mobile.page.getByRole('button', { name: '返回', exact: true }).click();
  await verifyDashboard(mobile.page);
  await mobile.click('本公寓经营明细');
  await mobile.see('导出本月流水');
  await mobile.page.goBack();
  await verifyDashboard(mobile.page);
  await verifyCollection(mobile);
  // 开业准备和手动展开的全部待办会占用额外高度。首屏检查使用已开业公寓的默认工作台。
  await reminders.getByRole('button', { name: '查看全部' }).waitFor();
  await reminders.getByText('统计加载中').first().waitFor({ state: 'hidden' });
  for (const width of [320, 390, 462, 768, 1440]) {
    await mobile.page.setViewportSize({ width, height: 860 });
    await mobile.page
      .getByRole('navigation', { name: '主导航' })
      .waitFor({ state: width < 1024 ? 'detached' : 'visible' });
    const shortcuts = mobile.page.getByRole('region', { name: '快捷办理' });
    for (const name of ['创建租约', '抄表录入', '待收款', '成员管理']) {
      const box = await shortcuts
        .getByRole('button', { name, exact: true })
        .boundingBox();
      assert(
        box &&
          box.width >= 44 &&
          box.height >= 44 &&
          box.y >= 0 &&
          box.y + box.height <= 860,
        '首屏快捷入口 ' + name + ' ' + width + ' ' + JSON.stringify(box),
      );
    }
  }
  await mobile.page.setViewportSize({ width: 390, height: 860 });
  await mobile.page
    .getByRole('navigation', { name: '主导航' })
    .waitFor({ state: 'detached' });
  await mobile.click('登记支出');
  const draft = mobile.page.getByRole('dialog', {
    name: '登记支出',
    exact: true,
  });
  await draft.locator('#expenseCategory').fill('甲路未提交');
  await draft.locator('#amount').fill('123');
  const staleWrites = [];
  mobile.page.on('request', (req) => {
    if (
      (req.method() === 'POST' && req.url().endsWith('/expenses/manual')) ||
      (req.method() === 'PATCH' && req.url().includes('/rooms/'))
    )
      staleWrites.push(req.url());
  });
  const other = await client(768, mobile.page.context());
  await other.click('乙路');
  await verifyDashboard(other.page);
  await other.click('账单');
  await other.see('0 张待收账单');
  assert.equal(
    await other.page.getByPlaceholder('搜索账单号、租客或房间').inputValue(),
    '',
  );
  await other.click('全部');
  await other.see('所选月份暂无账单');
  assert.equal(await other.page.getByText(/甲路租客|ZD-/).count(), 0);
  await mobile.see('运营面板');
  await draft.waitFor({ state: 'detached' });
  assert.deepEqual(staleWrites, []);
  assert.equal(await mobile.page.getByText('保存设置').count(), 0);
  await other.page.getByRole('button', { name: '返回', exact: true }).click();
  await returnToApartments(other.page);
  await other.click('甲路');
  await other.page.waitForURL('**/a/*/dashboard');
  const first = other.page.url();
  await other.page.goBack();
  await other.see('运营面板');
  await other.click('甲路');
  await other.page.waitForURL(first);
  await returnToApartments(other.page);
  await mobile.click('甲路');
  await verifyDashboard(mobile.page);
  await jump(mobile.page, '房源');
  await mobile.page.getByRole('link', { name: /查看房间 301/ }).click();
  await mobile.click('编辑房间');
  await editRoom.locator('#roomNo').fill('甲路未提交');
  await other.see('运营面板');
  await other.click('乙路');
  await other.page.waitForURL('**/a/*/dashboard');
  assert.notEqual(other.page.url(), first);
  await mobile.see('运营面板');
  await editRoom.waitFor({ state: 'detached' });
  assert.deepEqual(staleWrites, []);
  await returnToApartments(other.page);
  await other.page.route(
    '**/auth/apartment-session',
    (route) => route.abort(),
    { times: 1 },
  );
  await other.click('甲路');
  await other.see('运营面板');
  await other.click('乙路');
  await other.page.waitForURL('**/a/*/dashboard');
  await other.page
    .getByRole('button', { name: /乙路，核对当前公寓/ })
    .waitFor();
  assert.match(await other.page.locator('main').innerText(), /乙路/);
  await verifyLostExpense(other);
  await jump(other.page, '公寓配置');
  await other.fill('billingLeadDays', '4');
  await other.page.route('**/apartment-admin/settings', (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  );
  await other.click('保存设置');
  await other.see('提交结果待核对');
  assert(await other.page.getByText('保存设置', { exact: true }).isDisabled());
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
