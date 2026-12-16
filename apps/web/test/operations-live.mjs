import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const origin = process.env.TEST_APP_ORIGIN;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
console.error('启动经营验收浏览器');
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const errors = [];
const account = 'owner04';
const password = 'TestRent004';
const teamPassword = 'TeamRent004';

/** 各独立会话只加载本次构建和临时库 API。手机使用触摸事件。 */
async function client(mobile) {
  const page = await browser.newPage({
    viewport: mobile
      ? { width: 375, height: 812 }
      : { width: 1366, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  });
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (r) => {
    if (r.status() >= 500) errors.push(r.status() + ' ' + r.url());
  });
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname.startsWith('/client-errors/'))
      return route.fulfill({ status: 204 });
    if (u.pathname.startsWith('/api/')) return route.continue();
    const path = u.pathname.startsWith('/assets/') ? u.pathname : '/index.html';
    return route.fulfill({
      path: fileURLToPath(new URL('../dist' + path, import.meta.url)),
    });
  });
  const text = (label) => page.getByText(label, { exact: true }).last();
  const press = (locator) => (mobile ? locator.tap() : locator.click());
  const click = (label) => press(text(label));
  const fill = (field, value) =>
    page.locator('input#' + field + ':visible').fill(value);
  const see = async (label) => {
    await page.getByText(label).last().waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      '页面横向溢出 ' + page.url(),
    );
  };
  const login = async (user, pass) => {
    await see('账号登录');
    await page.getByPlaceholder('请输入账号').fill(user);
    await page.getByPlaceholder('请输入密码').fill(pass);
    await click('登录');
    await page.waitForURL((url) =>
      ['/apartments', '/more'].includes(url.pathname),
    );
  };
  return { page, text, press, click, fill, see, login };
}

/** 桌面端从空库开始，合同从上海当天起租，签约时使用公寓默认水电价。 */
async function sign({ page, text, click, fill, see, press, login }) {
  await page.goto(origin);
  await page.waitForURL('**/setup');
  await text('完成初始化').waitFor();
  for (const [field, value] of Object.entries({
    organizationName: '四期测试',
    account,
    username: '测试店长',
    password,
    confirmPassword: password,
  }))
    await fill(field, value);
  await click('完成初始化');
  await page.waitForURL('**/login');
  await login(account, password);
  await see('我的公寓');
  await press(page.getByRole('button', { name: '添加公寓' }));
  await click('开始承包');
  await see('公寓基本信息');
  for (const [field, value] of Object.entries({
    name: '青松验收公寓',
    address: '验收路 1 号',
    defaultWaterUnitPrice: '4',
    defaultPowerUnitPrice: '1',
  }))
    await fill(field, value);
  await click('创建');
  await click('录入合同');
  await click('新增房东');
  await see('保存');
  await fill('name', '测试房东');
  await fill('phone', '13900004001');
  await click('保存');
  await see('测试房东 · 13900004001');
  await page.getByText('请选择日期', { exact: true }).first().click();
  await click('确定');
  await click('24个月');
  await click('已接管');
  await fill('rentAmount', '3000');
  await fill('paymentDay', '1');
  await fill('depositAmount', '3000');
  await click('请选择日期');
  await click('确定');
  await click('录入合同');
  await see('合同生效');
  await click('房间');
  await press(page.getByRole('button', { name: '房间管理', exact: true }));
  await click('新增单间');
  await fill('roomNo', 'A-301');
  await click('保存房间');
  await see('已选 0 / 1 间');
  await click('批量建房');
  await click('添加楼层');
  for (const value of ['1', '01', '02', '添加 2 间房间', '保存新增的 2 间房'])
    await click(value);
  await see('已选 0 / 3 间');
  const floor = page.getByRole('group', { name: '1 层', exact: true });
  await press(floor.getByRole('button', { name: '选中本层' }));
  await click('批量定价');
  await fill('targetRent', '1950');
  await click('为 2 间房定价');
  await page
    .locator('.adm-dialog')
    .getByText(/青松验收公寓/)
    .waitFor();
  await click('确认定价');
  await see('已选 0 / 3 间');
  assert.equal(await floor.getByText('¥1,950.00').count(), 2);
  await see('未定价');
  await press(page.getByRole('button', { name: '返回', exact: true }));
  await page.waitForURL('**/apartments/*/rooms');
  await press(page.getByRole('link', { name: /查看房间 101/ }));
  await click('立即签约');
  await page.getByPlaceholder('请输入姓名').fill('测试租客');
  await page.getByPlaceholder('请输入手机号').fill('13900004002');
  await click('12个月');
  await fill('rentAmount', '1800');
  await fill('roomDepositAmount', '1800');
  await fill('initialWaterReading', '10');
  await fill('initialPowerReading', '50');
  await click('确认签约');
  await see('3,600.00');
  await see('发起退租');
}

/** 组织级记录明确范围，支持公寓筛选的列表携带来源公寓。 */
async function verifyPropertyMenu({ page, press }) {
  const id = new URL(page.url()).pathname.split('/')[2];
  await press(page.getByRole('button', { name: '全部功能', exact: true }));
  const menu = page.getByRole('navigation', { name: '公寓功能' });
  await menu
    .getByRole('link', { name: '预订（全组织）', exact: true })
    .waitFor();
  for (const name of ['水电抄表', '工单', '收支流水', '支出记录']) {
    const href = await menu
      .getByRole('link', { name, exact: true })
      .getAttribute('href');
    assert.equal(new URL(href, origin).searchParams.get('apartmentId'), id);
  }
  await press(menu.getByRole('link', { name: '工单', exact: true }));
  await page.waitForURL('**/work-orders?apartmentId=' + id);
  await page.getByRole('tab', { name: '全部工单' }).waitFor();
  await page.goBack();
  await page.waitForURL('**/apartments/*/dashboard');
}

/** 手机登记收款，桌面发起退租。手机核对尾期费用后退款，再由桌面复核。 */
async function checkout(d, m) {
  await m.page.goto(origin + '/login');
  await m.login(account, password);
  await m.click('经营总览');
  await m.press(m.page.getByRole('link', { name: /空房数量/ }));
  await m.see('102');
  assert.equal(await m.text('101').count(), 0);
  await m.page.goBack();
  const pending = m.page.getByRole('link', { name: /账单收款/ });
  await pending.getByText(/3,600/).waitFor();
  await m.press(pending);
  await m.see('全部月份 · 未收齐');
  await m.see('¥3,600.00');
  await m.page.goBack();
  await m.click('全部账单');
  await m.page.waitForURL('**/bills');
  const back = m.page.getByRole('button', { name: '返回', exact: true });
  await back.click();
  await m.page.waitForURL('**/dashboard');
  await back.click();
  await m.page.waitForURL('**/apartments');
  await m.click('青松验收公寓');
  await m.page.waitForURL('**/apartments/*/dashboard');
  await m.page
    .getByRole('heading', { name: '青松验收公寓', exact: true })
    .waitFor();
  const overview = m.page.getByRole('region', { name: '公寓概况' });
  await overview.getByText('有效 1 份').waitFor();
  await overview.getByText('¥3,600.00').waitFor();
  await verifyPropertyMenu(m);
  await m.click('账单');
  await m.page.waitForURL('**/apartments/*/bills');
  await m.see('¥3,600.00');
  await m.press(m.page.getByRole('button', { name: '账单统计' }));
  const stats = m.page.getByRole('region', { name: '账单状态' });
  await m.press(stats.getByRole('button', { name: /未收齐.*3,600/ }));
  await m.see('全部月份 · 未收齐');
  await m.click('按月查看');
  await m.press(m.page.getByText(/ZD-/).first());
  await m.page.waitForURL('**/bills/*');
  await m.click('登记收款');
  await m.click('微信');
  await m.click('确认收款');
  await m.click('返回修改');
  await m.page.setViewportSize({ width: 667, height: 375 });
  assert.equal(
    await m.page.locator('input:visible').first().inputValue(),
    '3600.00',
  );
  await m.click('确认收款');
  await m.click('确认登记');
  await m.see('已结清');
  await back.click();
  await m.see('0 张待收账单');
  await m.page.setViewportSize({ width: 375, height: 812 });
  await m.page.reload();
  await m.see('0 张待收账单');
  await d.page.reload();
  await d.see('已收');
  await d.click('发起退租');
  await d.click('确认发起退租');
  await d.see('办理退房结算');
  await m.page.getByRole('button', { name: '返回', exact: true }).click();
  await m.page.waitForURL('**/apartments/*/dashboard');
  await m.click('租约');
  await m.page.waitForURL('**/apartments/*/leases');
  await m.press(m.page.getByText(/测试租客/).first());
  await m.click('办理退房结算');
  await m.page.getByPlaceholder('吨', { exact: true }).fill('15');
  await m.page.getByPlaceholder('度', { exact: true }).fill('75');
  await m.page.setViewportSize({ width: 375, height: 485 });
  await m.fill('damageDeduction', '100');
  await m.click('下一步 · 核对结算单');
  await m.page.setViewportSize({ width: 375, height: 812 });
  for (const amount of ['¥20.00', '¥25.00', '¥100.00', '¥1,655.00'])
    await m.see(amount);
  await m.click('确认结算单');
  await m.click('微信');
  await m.click('确认已退款');
  await m.see('退租结算已完成');
  await d.page.reload();
  await d.click('账单流水');
  await d.see('¥-1,655.00');
  await d.see('¥3,600.00');
  const nav = d.page.getByRole('navigation', { name: '主导航' });
  await nav.getByRole('link', { name: '全部房间' }).click();
  await d.see('102');
  await nav.getByRole('link', { name: '拿房合同', exact: true }).click();
  await d.see('青松验收公寓');
  await d.click('我的');
  await d.click('收支流水');
  await d.see('共 2 笔');
  await d.see('¥3,600.00');
  await d.see('¥-1,655.00');
  await d.page.goBack();
}

/** 管家手机登录后由桌面停用再启用。旧会话不得恢复，重新登录后只显示获授权入口。 */
async function verifyMember(d) {
  await d.click('员工与角色');
  await d.click('添加');
  await d.see('添加成员');
  await d.fill('account', 'clerk04');
  await d.fill('username', '测试管家');
  await d.fill('password', teamPassword);
  await d.click('租房管家');
  await d.click('添加成员');
  await d.see('已启用');
  const staff = await client(true);
  // 登录重定向不能等待浏览器为详情动画捕获快照。
  await staff.page.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    if (!start) return;
    document.startViewTransition = (...args) => {
      if (location.pathname === '/login')
        throw new Error('登录重定向不应启动详情转场');
      return start(...args);
    };
  });
  await staff.page.goto(origin + '/more');
  await staff.page.waitForURL('**/login');
  await staff.login('clerk04', teamPassword);
  await staff.page.waitForURL('**/more');
  await staff.see('测试管家');
  assert.equal(await staff.text('员工与角色').count(), 0);
  await staff.click('租客档案');
  await staff.press(staff.page.getByText(/测试租客/).first());
  await staff.see('关联租约');
  assert.equal(await staff.text('删除租客').count(), 0);
  assert.equal(await staff.text('房东').count(), 0);
  await staff.page.goto(origin + '/more');
  await staff.see('测试管家');
  await d.page.getByRole('button', { name: /员工 测试管家 .*clerk04/ }).click();
  await d.click('停用账号');
  await d.see('已停用');
  await d.page.getByRole('button', { name: /员工 测试管家 .*clerk04/ }).click();
  await d.click('启用账号');
  await d.see('已启用');
  await staff.page.reload();
  await staff.login('clerk04', teamPassword);
  await staff.click('我的');
  await staff.click('修改密码');
  const nextPassword = 'TeamRent005';
  await staff.see('账号安全');
  await staff.fill('oldPassword', teamPassword);
  await staff.fill('newPassword', nextPassword);
  await staff.fill('confirmation', 'Mismatch123');
  await staff.click('确认修改');
  await staff.see('两次输入的新密码不一致');
  await staff.fill('confirmation', nextPassword);
  await staff.click('确认修改');
  await staff.login('clerk04', nextPassword);
  await staff.page.waitForURL('**/apartments');
  await staff.click('我的');
  await staff.see('测试管家');
}

/** 只收窄客户端收到的岗位权限，验证独立查询入口不会依赖公寓查看或永久删除。 */
async function verifyReadOnlyMenu({ page, press, see }) {
  await page.route('**/staff/auth/profile', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.role.permissions = [
      'room:view',
      'master_lease:view',
      'landlord:view',
    ];
    await route.fulfill({ response, json });
  });
  await page.goto(origin + '/apartments');
  await see('当前账号没有查看公寓的权限');
  for (const [name, record] of [
    ['全部房间', '102'],
    ['拿房合同', '青松验收公寓'],
    ['房东档案', '测试房东'],
  ]) {
    await press(page.getByRole('button', { name: '全部功能', exact: true }));
    const menu = page.getByRole('navigation', { name: '公寓功能' });
    await menu.waitFor();
    assert.equal(
      await menu
        .getByRole('link', { name: /租客|全部租约|全部账单|公寓档案/ })
        .count(),
      0,
    );
    await press(menu.getByRole('link', { name, exact: true }));
    await menu.waitFor({ state: 'hidden' });
    await see(record);
  }
}
try {
  const d = await client(false);
  const m = await client(true);
  try {
    console.error('桌面建档和签约');
    await sign(d);
    const report = d.page.waitForRequest('**/client-errors/error/**');
    await d.page.evaluate(() =>
      window.dispatchEvent(
        new ErrorEvent('error', {
          message: 'token=secret',
          filename: '/assets/main.js?password=secret',
          lineno: 12,
          colno: 3,
        }),
      ),
    );
    const beacon = await report;
    assert.equal(beacon.url(), origin + '/client-errors/error/main.js/12/3');
    assert.equal(beacon.postData(), null);
    console.error('跨端收款和退房');
    await checkout(d, m);
    console.error('成员权限及重新登录');
    await verifyMember(d);
    await verifyReadOnlyMenu(m);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(errors);
    for (const page of browser.contexts().flatMap((c) => c.pages()))
      console.error(
        page.url(),
        (await page.locator('body').innerText()).slice(-540),
      );
    throw error;
  }
} finally {
  console.error('关闭经营验收浏览器');
  await browser.close();
}
