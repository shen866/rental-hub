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

  page.setDefaultTimeout(6000);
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
  const login = async (account) => {
    await page.waitForURL('**/login');
    await fill('account', account);
    await fill('password', password);
    await click('登录');
    await see(account === 'platform' ? '平台管理' : '我的公寓');
  };
  await page.goto(origin);
  return { page, fill, click, see, login };
}
/** 检查一级导航和各任务入口生成的实际 URL，浏览器返回必须仍在原公寓。 */
async function verifyRoutes({ page, click, see }) {
  const scope = new URL(page.url()).pathname.split('/').slice(0, 3).join('/');
  assert.match(scope, /^\/a\/[0-9a-f-]{36}$/);
  for (const [label, route] of [
    ['账单', 'finance/bills'],
    ['房间', 'rooms'],
    ['租约', 'leases'],
    ['管理', 'manage'],
  ]) {
    await page
      .getByRole('navigation')
      .getByRole('link', { name: label, exact: true })
      .click();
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
  for (const [label, route] of [
    ['预订', 'operations/bookings'],
    ['退房结算', 'operations/checkouts'],
    ['水电抄表', 'operations/meter-readings'],
    ['工单', 'operations/work-orders'],
    ['经营明细', 'finance/overview'],
    ['收支流水', 'finance/payments'],
    ['支出记录', 'finance/expenses'],
    ['押金台账', 'finance/deposits'],
    ['公寓档案与拿房合同', 'property'],
    ['合同内附加费类型', 'manage/fee-types'],
    ['数据迁移', 'manage/imports/migration'],
  ]) {
    await click(label);
    await page.waitForURL('**' + scope + '/' + route);
    await page.locator('[data-detail-page-frame] h1').first().waitFor();
    assert.equal(await page.getByText('全部公寓', { exact: true }).count(), 0);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      '二级页面横向溢出 ' + label,
    );
    await page.goBack();
    await page.waitForURL('**' + scope + '/manage');
    await see('切换公寓');
  }
}

/** 新增两间并按层调整目标价，核对未选择的单间保持原价。 */
async function verifyRoomMatrix({ page, click, fill, see }) {
  await click('批量建房');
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
  await page.getByRole('button', { name: '关闭批量建房' }).click();
  await click('继续填写');
  await page.getByRole('button', { name: '交换行列' }).click();
  await fill('targetRent', '2300');
  await click('保存新增的 2 间房');
  await see('已选 0 / 3 间');
  await page
    .getByRole('dialog', { name: '批量建房' })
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
  await page
    .getByRole('navigation')
    .getByRole('link', { name: '租约', exact: true })
    .click();
  await page.waitForURL('**/a/*/leases');
  const total = page.getByText('共 1 份租约', { exact: true });
  const checkouts = page.getByRole('button', { name: '待退房 0', exact: true });
  await total.waitFor();
  await checkouts.waitFor();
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
    .getByText(/甲路房东 · 13900004101/)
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
  await page
    .getByRole('navigation')
    .getByRole('link', { name: '账单', exact: true })
    .click();
  await page.getByRole('button', { name: /选择账单月份/ }).waitFor();
  assert.equal(
    await page.getByRole('button', { name: /选择账单月份/ }).count(),
    1,
  );
  await page.getByPlaceholder('搜索账单号、租客或房间').fill('甲路租客');
  await page.getByText(/ZD-/).first().click();
  await page.waitForURL('**/finance/bills/*');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL('**/finance/bills');
  assert.equal(
    await page.getByPlaceholder('搜索账单号、租客或房间').inputValue(),
    '甲路租客',
  );
  await click('去收款');
  await click('微信');
  await click('确认收款');
  const dialog = page.locator('.adm-dialog');
  await dialog.getByText('甲路', { exact: true }).waitFor();
  await dialog
    .getByText(/甲路租客/)
    .first()
    .waitFor();
  await click('确认登记');
  await see('0 张待收账单');
  await page
    .getByRole('navigation')
    .getByRole('link', { name: '工作台', exact: true })
    .click();
  await see('工作台');
}
try {
  const root = await client(1440);
  for (const [key, value] of Object.entries({
    username: '平台管理员',
    account: 'platform',
    password,
    confirmPassword: password,
  }))
    await root.fill(key, value);
  await root.click('完成初始化');
  await root.login('platform');
  if (new URL(root.page.url()).pathname === '/my-apartments')
    await root.click('平台管理');
  await root.click('公寓服务状态');
  await root.page.waitForURL('**/platform/apartments');
  await root.page.goBack();
  await root.click('操作审计');
  await root.page.waitForURL('**/platform/audit');
  await root.page.goBack();
  await root.click('账号与授权');
  await root.click('开通账号');
  await root.fill('account', 'operator');
  await root.fill('username', '经营者');
  await root.click('开户并生成激活凭证');
  await root.see('一次性凭证');
  const credential = await root.page.getByText(/^[a-f0-9]{64}$/).innerText();
  await root.click('关闭');
  const mobile = await client(390);
  await mobile.click('激活账号或重设密码');
  await mobile.fill('token', credential);
  await mobile.click('核对账号');
  await mobile.see('登录账号 · operator');
  await mobile.fill('newPassword', password);
  await mobile.fill('confirmPassword', password);
  await mobile.click('设置密码');
  await mobile.login('operator');
  await mobile.see('暂无可进入的公寓。请联系公寓所有者邀请你加入。');
  await root.page.reload();
  await root.page.getByPlaceholder('搜索姓名或账号').fill('operator');
  await root.click('管理账号');
  await root.click('授予创建公寓');
  await root.fill('reason', '核对通过');
  await root.click('核对变更');
  await root.click('确认变更');
  await root.see('收回创建公寓');
  await root.page.goto(origin + '/my-apartments');
  await mobile.page.reload();
  for (const address of ['甲路', '乙路']) {
    await mobile.click('新建公寓');
    await mobile.fill('name', '同名公寓'.repeat(10));
    await mobile.fill('address', address);
    await mobile.fill('defaultWaterUnitPrice', '4.6');
    await mobile.fill('defaultPowerUnitPrice', '0.85');
    await mobile.click('创建公寓');
    await mobile.page
      .locator('.adm-dialog')
      .getByText('创建公寓', { exact: true })
      .click();
    await mobile.see('工作台');
    await mobile.page.waitForURL('**/a/*/dashboard');
    await mobile.click('房间');
    await mobile.page.waitForURL('**/a/*/rooms');
    if (address === '甲路') await mobile.click('房间管理');
    else {
      const originalRooms = mobile.page.url();
      await mobile.page.goto(originalRooms + '/pricing');
      await mobile.page.waitForURL('**/my-apartments');
      await mobile.click('乙路');
      await mobile.page.waitForURL(originalRooms + '/batch');
    }
    await mobile.page.waitForURL('**/rooms/batch');
    await mobile.see('批量建房');
    assert.equal(await mobile.page.locator('main form').count(), 0);
    const single = mobile.page.getByRole('dialog', {
      name: '新增单间',
      exact: true,
    });
    await mobile.click('新增单间');
    await single.locator('form').waitFor();
    await mobile.fill('roomNo', '301');
    assert(
      await mobile.page
        .locator('#roomNo')
        .evaluate((el) => el === document.activeElement),
    );
    await mobile.click('保存房间');
    await single.waitFor({ state: 'hidden' });
    await mobile.see('未定价');
    assert.equal(
      await mobile.page
        .getByRole('button', { name: /选择房间 10[12]/ })
        .count(),
      0,
    );
    if (address === '甲路') {
      await mobile.click('301');
      await mobile.click('批量定价');
      const pricing = mobile.page.getByRole('dialog', {
        name: '批量定价',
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
      await mobile.click('新增单间');
      await mobile.fill('roomNo', '401');
      const bounds = await single.boundingBox();
      assert(bounds && bounds.width <= 720 && bounds.height === 860);
      await mobile.page.keyboard.press('Escape');
      await mobile.click('放弃修改');
      await single.waitFor({ state: 'hidden' });
      await mobile.see('已选 0 / 3 间');
      await mobile.page.setViewportSize({ width: 390, height: 860 });
    }
    await mobile.page
      .getByRole('button', { name: '返回', exact: true })
      .click();
    await mobile.click('管理');
    await mobile.click('经营设置');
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
    await mobile.click('切换公寓');
    await mobile.see('我的公寓');
  }
  await mobile.see('甲路');
  await mobile.see('乙路');
  await mobile.click('甲路');
  await mobile.page.waitForURL('**/a/*/dashboard');
  await mobile.see('工作台');
  await mobile.see('本公寓经营明细');
  await mobile.page.getByRole('link', { name: /空房数量/ }).click();
  await mobile.page.waitForURL('**/rooms?status=VACANT');
  await mobile.see('没有符合条件的房间');
  await mobile.page.goBack();
  await mobile.see('本公寓经营明细');
  await mobile.click('登记拿房合同');
  await mobile.page.waitForURL('**/contracts/new');
  await mobile.see('录入拿房合同');
  await mobile.page.goBack();
  await mobile.see('工作台');
  await verifyRoutes(mobile);
  const roomTab = mobile.page
    .getByRole('navigation')
    .getByRole('link', { name: '房间', exact: true });
  await roomTab.click();
  const roomSearch = mobile.page.getByPlaceholder('搜索房间号');
  await roomSearch.fill('301');
  await mobile.page.getByRole('link', { name: /查看房间 301/ }).click();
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
  await mobile.page
    .getByRole('navigation')
    .getByRole('link', { name: '管理', exact: true })
    .click();
  await mobile.see('切换公寓');
  for (const width of [320, 390, 768, 1440]) {
    await mobile.page.setViewportSize({ width, height: 860 });
    for (const colorScheme of ['dark', 'light']) {
      await mobile.page.emulateMedia({ colorScheme });
      await mobile.see('个人账号');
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
  await sidebar.getByRole('link', { name: '工单', exact: true }).click();
  await mobile.page.waitForURL('**/operations/work-orders');
  await mobile.click('未完成');
  await mobile.click('维修');
  await mobile.see('没有符合条件的工单');
  await sidebar.getByRole('link', { name: '预订', exact: true }).click();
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
  await mobile.page.waitForURL('**/manage');
  await mobile.page.setViewportSize({ width: 390, height: 860 });
  await mobile.click('个人账号');
  await mobile.page.waitForURL('**/account');
  await mobile.click('修改密码');
  await mobile.page.waitForURL('**/account/password');
  await mobile.page.goBack();
  await mobile.see('个人账号');
  await mobile.page.goBack();
  await mobile.click('成员与角色');
  await mobile.click('邀请成员');
  await mobile.fill('account', 'platform');
  await mobile.click('合伙人');
  await mobile.click('发出邀请');
  await mobile.see('一次性凭证');
  const invite = await mobile.page.getByText(/^[a-f0-9]{64}$/).innerText();
  await root.page.goto(origin + '/my-apartments');
  await root.click('待接受邀请 · 1');
  await root.fill('token', invite);
  await root.click('接受邀请');
  await root.page.waitForURL('**/my-apartments');
  await root.click('甲路');
  await root.click('管理');
  await root.see('切换公寓');
  assert.equal(await root.page.getByText('成员与角色').count(), 0);
  assert.equal(await root.page.getByText('邀请成员').count(), 0);
  assert.equal(await root.page.getByText('本公寓经营设置').count(), 0);
  const memberPath = root.page.url() + '/members';
  await root.page.goto(memberPath);
  await root.see('打开链接');
  await root.click('甲路');
  await root.see('当前角色没有此管理权限。');
  await root.page.goBack();
  await root.see('我的公寓');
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
  await root.click('管理');
  await root.click('切换公寓');
  await root.click('取消切换');
  await root.click('切换公寓');

  await root.see('我的公寓');
  await root.page.goto(origin + '/bills');
  await root.see('我的公寓');
  await root.click('退出登录');
  await root.page.waitForURL('**/login');
  await root.fill('account', 'platform');
  await root.fill('password', password);
  await root.click('登录');
  await root.see('工作台');
  await mobile.click('关闭');
  await mobile.page.getByRole('button', { name: '返回', exact: true }).click();
  await mobile.click('工作台');
  await mobile.see('工作台');
  await mobile.click('本公寓经营明细');
  await mobile.see('导出本月流水');
  await mobile.page.goBack();
  await mobile.see('工作台');
  await verifyCollection(mobile);
  const other = await client(768, mobile.page.context());
  await other.click('乙路');
  await other.see('工作台');
  await other.click('账单');
  await other.see('0 张待收账单');
  assert.equal(
    await other.page.getByPlaceholder('搜索账单号、租客或房间').inputValue(),
    '',
  );
  await other.click('全部');
  await other.see('所选月份暂无账单');
  assert.equal(await other.page.getByText(/甲路租客|ZD-/).count(), 0);
  await mobile.see('我的公寓');
  assert.equal(await mobile.page.getByText('保存设置').count(), 0);
  await other.click('管理');
  await other.click('切换公寓');
  await other.click('甲路');
  await other.page.waitForURL('**/a/*/dashboard');
  const first = other.page.url();
  await other.page.goBack();
  await other.page.waitForURL(first);
  await other.click('管理');
  await other.click('切换公寓');
  await other.click('乙路');
  await other.page.waitForURL('**/a/*/dashboard');
  assert.notEqual(other.page.url(), first);
  await other.click('管理');
  await other.click('切换公寓');
  await other.page.route(
    '**/auth/apartment-session',
    (route) => route.abort(),
    { times: 1 },
  );
  await other.click('甲路');
  await other.click('取消切换');
  await other.see('切换公寓');
  assert.match(await other.page.locator('main').innerText(), /乙路/);
  await other.click('经营设置');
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
