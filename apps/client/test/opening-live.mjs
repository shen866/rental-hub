import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
const { TEST_APP_ORIGIN, ACCOUNT, PHONE, CODE, TODAY, END } = process.env;
assert.match(TEST_APP_ORIGIN, /^http:\/\/127\.0\.0\.1:\d+$/);
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 0, proxy: { '/api': TEST_APP_ORIGIN } },
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const errors = [];
const password = 'e2e-pass-123456';
/** 两个独立浏览器上下文分别保存所有者和受邀人的会话。 */
async function actor(width) {
  const page = await browser.newPage({ viewport: { width, height: 850 } });
  page.setDefaultTimeout(4200);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  page.on('response', async (r) => {
    if (r.status() >= 400)
      console.error(
        r.status(),
        new URL(r.url()).pathname,
        (await r.json().catch(() => ({}))).message,
      );
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  const tab = (name) => page.getByRole('link', { name, exact: true }).click();
  const fill = (name, value) =>
    page.getByLabel(name, { exact: true }).fill(value);
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  async function login(account) {
    await fill('手机号或账号', account);
    await fill('密码', password);
    await click('登录');
    await page.locator('.switch:enabled').waitFor();
  }
  return { page, click, tab, fill, see, login };
}
const owner = await actor(1440);
const member = await actor(390);
const { page, click, fill, tab, see } = owner;
try {
  await member.click('注册账号');
  await member.fill('姓名', '测试管家');
  await member.fill('手机号', PHONE);
  await member.fill('短信验证码', CODE);
  await member.fill('新密码', password);
  await member.click('确认注册账号');
  await member.see('操作成功，请使用密码登录');
  await member.login(PHONE);
  await owner.login(ACCOUNT);
  const ids = [];
  await page.route('**/auth/apartments', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    ids.push(route.request().postDataJSON().requestId);
    if (ids.length !== 1) return route.continue();
    const response = await route.fetch();
    assert.ok(response.ok());
    return route.abort('failed');
  });
  for (const name of ['云庭', '青禾']) {
    await tab('全部');
    await click('新建公寓');
    await fill('公寓名称', name);
    await fill('详细地址', name + '路');
    await fill('水费（元/吨）', '4');
    await fill('电费（元/度）', '0.8');
    await click('创建并进入');
    if (name === '云庭') {
      await page.getByRole('alert').waitFor();
      await click('创建并进入');
    }
    await page.getByRole('button', { name, exact: true }).waitFor();
  }
  assert.equal(ids.length, 3);
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[0], ids[2]);
  await tab('全部');
  await tab('公寓档案');
  await click('编辑档案');
  await fill('详细地址', '青禾路 1 号');
  await click('保存档案');
  await see('青禾路 1 号');
  await click('签拿房合同并接管');
  await click('新增房东');
  await fill('房东姓名', '测试房东');
  await fill('房东手机号', '13800000001');
  await click('保存房东');
  await fill('合同开始日', TODAY);
  await fill('合同结束日', END);
  await fill('整栋月租（元）', '3000');
  await click('签约并确认接管');
  await click('确认执行');
  await see('运营中');
  await tab('全部');
  await tab('成员与岗位');
  await click('岗位');
  await click('新增岗位');
  await fill('岗位名称', '建房管家');
  await page.getByLabel('房间管理', { exact: true }).check();
  await click('保存岗位');
  await see('建房管家 · 自定义');
  await click('编辑岗位');
  await fill('岗位名称', '建房专员');
  await click('保存岗位');
  await see('建房专员 · 自定义');
  await click('成员');
  await click('邀请成员');
  await fill('成员手机号', PHONE);
  await page
    .getByLabel('主岗位', { exact: true })
    .selectOption({ label: '建房专员' });
  await click('生成邀请凭证');
  const token = await page.locator('dialog code').innerText();
  await click('关闭');
  await member.tab('全部');
  await member.click('加入公寓');
  await member.click('核对邀请');
  await member.fill('邀请凭证', token);
  await member.click('确认加入');
  await member.see('青禾');
  await member.tab('全部');
  await member.tab('新增房间');
  await member.click('批量');
  await member.fill('结束楼层', '101');
  await member.fill('起始楼层', '100');
  await member.fill('每层间数', '2');
  await member.fill('室', '1');
  await member.fill('目标月租（元）', '1200');
  await member.click('确认新增 4 间');
  await member.click('完成');
  await member.page.locator('.matrix button').nth(3).waitFor();
  await member.click('新增房间');
  await member.fill('房号', '10001');
  await member.page.getByText(/已存在房号/).waitFor();
  await member.fill('房号', '10103');
  await member.fill('楼层', '101');
  await member.click('确认新增 1 间');
  await member.click('完成');
  await member.page.locator('.matrix button').nth(4).waitFor();
  await member.click('列表');
  await member.click('批量定价');
  await member.click('仅选当前结果');
  await member.fill('目标月租（元）', '1600');
  await member.click('设置 5 间目标价');
  await member.click('确认修改');
  await member.see('匹配 5 间');
  await member.page.locator('.cards button').first().click();
  await member.click('编辑房间');
  await member.fill('面积（㎡）', '33.5');
  await member.click('保存房间');
  await member.page.getByRole('dialog').waitFor({ state: 'hidden' });
  await member.click('日历');
  await member.page.locator('.calendar tbody tr').nth(4).waitFor();
  await member.page.locator('.calendar button').first().click();
  await member.see('目标月租 1600 元');
  await member.page.getByText(/33.5 ㎡/).waitFor();
  assert.equal(await member.page.getByText('直接签约').count(), 0);
  await member.click('关闭');
  await member.click('新增房间');
  await member.fill('房号', '999');
  await tab('全部');
  await click('公寓组合');
  await click('新建组合');
  await fill('组合名称', '双栋');
  await page.getByRole('checkbox').nth(0).check();
  await page.getByRole('checkbox').nth(1).check();
  await click('创建并切换');
  await see('双栋');
  await tab('全部');
  await click('公寓组合');
  await click('编辑');
  await fill('组合名称', '开业组合');
  await click('保存名称并切换');
  await see('开业组合');
  await tab('全部');
  await click('公寓组合');
  await click('编辑');
  await page.getByRole('checkbox').nth(0).uncheck();
  await click('保存公寓并切换');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await tab('全部');
  await click('公寓组合');
  await see('开业组合 · 1 栋');
  await click('编辑');
  await page.getByRole('checkbox').nth(0).check();
  await click('保存公寓并切换');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await tab('全部');
  await click('公寓组合');
  await see('开业组合 · 2 栋');
  await click('新建组合');
  await fill('组合名称', '临时组合');
  await click('创建并切换');
  await see('临时组合');
  await tab('工作台');
  await page.getByText(/当前组合为空/).waitFor();
  await tab('全部');
  await click('公寓组合');
  const temp = page.locator('dialog section').filter({ hasText: '临时组合' });
  await temp.getByText('上移').click();
  await page
    .locator('dialog section')
    .first()
    .filter({ hasText: '临时组合' })
    .waitFor();
  await temp.getByText('删除').click();
  await click('确认执行');
  await see('全部公寓');
  await page.locator('.switch').click();
  await page.getByRole('button', { name: /开业组合/ }).click();
  await page.reload();
  await see('开业组合');
  await tab('工作台');
  await page.locator('.heading .summary').filter({ hasText: '2 栋' }).waitFor();
  await page
    .locator('.building .stats')
    .filter({ hasText: /5 间.*空置 5/ })
    .first()
    .waitFor();
  await tab('房源');
  await page.locator('.matrix button').first().click();
  await see('直接签约');
  await click('关闭');
  await tab('全部');
  await tab('成员与岗位');
  await page
    .getByLabel('管理公寓', { exact: true })
    .selectOption({ label: '青禾' });
  await click('调整岗位');
  await page
    .getByLabel('主岗位', { exact: true })
    .selectOption({ label: '管理员' });
  await click('保存岗位');
  await click('授予成员管理');
  await click('确认执行');
  await click('收回成员管理');
  await click('确认执行');
  await click('调整岗位');
  await page
    .getByLabel('主岗位', { exact: true })
    .selectOption({ label: '建房专员' });
  await click('保存岗位');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await click('停用成员');
  await click('确认执行');
  await see('恢复成员');
  const denied = member.page.waitForResponse((r) =>
    r.url().endsWith('/rooms/batch'),
  );
  await member.click('确认新增 1 间');
  assert.ok([401, 403, 409].includes((await denied).status()));
  await member.page.getByRole('alert').waitFor();
  assert.deepEqual(errors, []);
} catch (error) {
  for (const actor of [owner, member])
    console.error(
      actor.page.url(),
      (await actor.page.locator('body').innerText())
        .replace(/[0-9a-f]{64}/g, '…')
        .slice(-450),
    );
  throw error;
} finally {
  await browser.close();
  await server.close();
}
