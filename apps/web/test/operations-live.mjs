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
const account = process.env.TEST_ACCOUNT;
const password = 'e2e-pass-123456';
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
    await see('密码登录');
    await page.getByPlaceholder('手机号或待绑定的旧账号').fill(user);
    await page.getByPlaceholder('请输入密码').fill(pass);
    await click('登录');
    await page.waitForURL('**/my-apartments');
    await click('青松验收公寓');
    await page.waitForURL('**/a/*/dashboard');
  };
  return { page, text, press, click, fill, see, login };
}

/** 桌面端从新公寓开始，合同从上海当天起租，签约时使用公寓默认水电价。 */
async function sign({ page, text, click, fill, see, press, login }) {
  await page.goto(origin + '/login');
  await login(account, password);
  await click('登记拿房合同');
  await click('新增房东');
  await see('保存');
  await fill('name', '测试房东');
  await fill('phone', '13900004001');
  await click('保存');
  await see('测试房东 · 139****4001');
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
  await click('房源');
  await press(page.getByRole('button', { name: '房间管理', exact: true }));
  await click('新增房间');
  await page
    .getByRole('textbox', { name: '房号前缀（选填）', exact: true })
    .fill('A-');
  await click('添加楼层');
  for (const value of ['3', '01', '添加 1 间房间', '保存新增的 1 间房'])
    await click(value);
  await see('A-301');
  await see('已选 0 / 1 间');
  await click('新增房间');
  await page
    .getByRole('textbox', { name: '房号前缀（选填）', exact: true })
    .fill('');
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
  await page.waitForURL('**/a/*/rooms');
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

/** 手机登记收款，桌面发起退租。手机核对尾期费用后退款，再由桌面复核。 */
async function checkout(d, m) {
  await m.page.goto(origin + '/login');
  await m.login(account, password);
  await m.click('账单');
  await m.page.waitForURL('**/a/*/finance/bills');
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
  await m.page.getByRole('button', { name: '返回', exact: true }).click();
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
  await m.page.waitForURL('**/a/*/dashboard');
  await m.click('租约');
  await m.page.waitForURL('**/a/*/leases');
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
  await d.click('房源');
  await d.see('102');
  await d.click('拿房合同');
  await d.see('青松验收公寓');
  await d.click('账单');
  await d.click('收支流水');
  await d.see('共 2 笔');
  await d.see('¥3,600.00');
  await d.see('¥-1,655.00');
  await d.page.goBack();
}

/** 管家使用自己的公寓授权登录，验证没有成员管理入口。 */
async function verifyMember() {
  const staff = await client(true);
  await staff.page.goto(origin + '/login');
  await staff.login(process.env.TEST_MEMBER, password);
  await staff.page.getByRole('button', { name: '全部功能' }).click();
  const menu = staff.page.getByRole('navigation', { name: '公寓功能' });
  await menu.waitFor();
  assert.equal(await menu.getByText('成员管理').count(), 0);
  await menu.getByRole('link', { name: '租约', exact: true }).click();
  await staff.see('测试租客');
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
    await verifyMember();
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
