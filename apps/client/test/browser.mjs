import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const apartment = {
  apartmentId: 'a',
  name: '青禾里',
  permissions: ['room:view'],
  membershipId: 'm',
};
const items = Array.from({ length: 200 }, (_, index) => ({
  apartmentId: 'a',
  apartmentName: apartment.name,
  roomId: 'room' + index,
  floor: 10 - Math.floor(index / 20),
  roomNo: String((10 - Math.floor(index / 20)) * 100 + (index % 20) + 1),
  days: [
    {
      day: '2026-12-20',
      operation: 'OPERATING',
      occupancy: index % 10 ? 'OCCUPIED' : 'VACANT',
      plan: 'NONE',
      booking: 'NONE',
    },
  ],
}));
const coverage = {
  scopeCount: 1,
  businessDay: '2026-12-20',
  partial: false,
  failedApartmentIds: [],
};

/** 拦截生成客户端的 HTTP 请求，校验账号绑定、范围参数、分页和失败后的重新解析。 */
async function exercise(browser, url, width) {
  const page = await browser.newPage({
    viewport: { width, height: 787 },
    colorScheme: width === 768 ? 'dark' : 'light',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(4000);
  let denied = false;
  let conflict = false;
  let fail = true;
  let partial = false;
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.split('/auth/')[1];
    const input = req.postDataJSON() ?? {};
    const ok = (data) => route.fulfill({ json: { data } });
    const reject = (status) =>
      route.fulfill({ status, json: { message: '请求失败' } });
    if (path === 'login')
      return input.password === 'wrong1'
        ? reject(401)
        : ok({ accessToken: 'example', user: { username: '用户' } });
    assert.equal(req.headers().authorization, 'Bearer example');
    if (path === 'profile') return ok({ username: '用户' });
    if (path === 'apartments') return ok([apartment]);
    if (path === 'apartment-groups')
      return ok([{ id: 'g', name: '空组合', apartmentCount: 0 }]);
    const empty = input.type === 'GROUP';
    if (empty) assert.equal(input.id, 'g');
    if (input.type === 'APARTMENT') assert.equal(input.id, 'a');
    if (path === 'operating-scope/resolve') {
      if (denied) return reject(403);
      return ok({
        accountId: 'user',
        sessionVersion: 1,
        apartments: empty ? [] : [apartment],
      });
    }
    if (path === 'workspace/summary') {
      if (fail) {
        fail = false;
        return reject(503);
      }
      return ok({
        ...coverage,
        scopeCount: 2,
        partial,
        failedApartmentIds: partial ? ['b'] : [],
        rooms: 200,
        vacant: 20,
        expiring: 2,
        collectibleAmount: 12345.67,
        roomScopeCount: 1,
        billScopeCount: 1,
        leaseScopeCount: partial ? 1 : 2,
        apartments: [
          {
            apartmentId: 'a',
            apartmentName: apartment.name,
            rooms: 200,
            vacant: 20,
            expiring: 2,
            collectibleAmount: 12345.67,
          },
          ...(partial
            ? []
            : [{ apartmentId: 'b', apartmentName: '云庭', expiring: 0 }]),
        ],
      });
    }
    if (path === 'workspace/rooms') {
      if (empty)
        return ok({
          ...coverage,
          scopeCount: 0,
          items: [],
          total: 0,
          vacant: 0,
        });
      if (conflict && input.cursor) return reject(409);
      assert.equal(input.limit, 100);
      return ok({
        ...coverage,
        items: input.cursor ? items.slice(100) : items.slice(0, 100),
        total: 200,
        vacant: 20,
        nextCursor: input.cursor ? undefined : 'page2',
      });
    }
    throw Error(path);
  });
  await page.goto(url);
  await page.getByLabel('手机号或账号').fill('test');
  const password = page.getByLabel('密码');
  await password.fill('wrong1');
  await password.press('Enter');
  await page.getByRole('alert').waitFor();
  await password.fill('pass123');
  await password.press('Enter');
  await page.getByText('重新加载').click();
  await page.locator('.mini i').nth(199).waitFor();
  assert.ok(
    await page
      .locator('.mini')
      .evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight,
      ),
  );
  if (process.env.CLIENT_SNAPSHOTS)
    await page.screenshot({
      path: process.env.CLIENT_SNAPSHOTS + '/dashboard-' + width + '.png',
    });
  assert.match(await page.locator('.hero').innerText(), /12,345.67/);
  const restricted = page.locator('article').filter({ hasText: '云庭' });
  await restricted.waitFor();
  assert.doesNotMatch(await restricted.innerText(), /待收|空置/);
  assert.equal(await restricted.locator('.preview').count(), 0);
  const checkWidth = async () =>
    assert.equal(
      await page.evaluate(() =>
        [document.documentElement, document.querySelector('main')].every(
          (el) => el.scrollWidth <= el.clientWidth,
        ),
      ),
      true,
    );
  await checkWidth();
  const nav = await page.locator('nav').boundingBox();
  assert.equal(nav.y === 0, width >= 1024);
  const trigger = page.locator('.switch');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.ok(await trigger.evaluate((el) => el === document.activeElement));
  await page.locator('.preview').click();
  await page.locator('.matrix button').nth(199).waitFor();
  await checkWidth();
  if (process.env.CLIENT_SNAPSHOTS)
    await page.screenshot({
      path: process.env.CLIENT_SNAPSHOTS + '/rooms-' + width + '.png',
    });
  const floor = page.locator('.floor strong').first();
  const x = (await floor.boundingBox()).x;
  await page.locator('.matrix').evaluate((el) => (el.scrollLeft = 320));
  assert.equal((await floor.boundingBox()).x, x);
  await page.locator('.matrix button').last().click();
  await page.getByRole('dialog', { name: '房间详情' }).waitFor();
  await page.getByRole('button', { name: '关闭' }).click();
  await trigger.click();
  await page.getByRole('button', { name: /空组合/ }).click();
  await page.getByText(/当前组合为空/).waitFor();
  assert.equal(await page.locator('.matrix').count(), 0);
  denied = true;
  await trigger.click();
  await page.getByRole('button', { name: '青禾里' }).click();
  await page.getByText(/暂无查看权限/).waitFor();
  denied = false;
  conflict = true;
  await page.getByText('重新加载').click();
  await page.getByText(/数据已变化/).waitFor();
  assert.equal(await page.locator('.matrix').count(), 0);
  conflict = false;
  await page.getByText('重新加载').click();
  await page.locator('.matrix button').nth(199).waitFor();
  partial = true;
  await trigger.click();
  await page.getByRole('button', { name: '全部公寓' }).click();
  await page.getByRole('link', { name: '工作台' }).click();
  await page.getByText(/仅统计已加载公寓/).waitFor();
  assert.equal(await restricted.count(), 0);
  await page.getByRole('button', { name: '个人账号' }).click();
  await page.getByText('退出登录').click();
  await password.waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(width, 'px passed');
}
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 768, 1440])
      await exercise(browser, server.resolvedUrls.local[0], width);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
