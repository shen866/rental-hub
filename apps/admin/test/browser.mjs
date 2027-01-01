import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// 两个独立构建产物共用一个来源。只允许账号和平台请求，不提供公寓数据。
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const prefix = (process.env.VITE_BASE_PATH || '/').replace(/\/$/, '');
  assert.match(prefix, /^(?:\/[a-zA-Z0-9_-]+)*$/);
  const origin = 'http://rental.test' + prefix;
  const dist = process.argv[2] ?? 'dist';
  const unexpected = [];
  let reviewed = false;
  let revokeReview = false;
  let expireAccess = false;
  let handovers = 0;
  let grants = ['audit'];
  let reads = 0;
  let failure = 0;
  let health = 'ok';
  let opsReads = 0;
  let replayCount = 0;
  let eventReads = 0;
  let overviewFailure = false;
  let empty = false;
  const snapshot = {
    users: 126,
    apartments: 58,
    rooms: 2348,
    fullUsers: 42,
    fullRooms: 18,
    fullMembers: 29,
    exceededUsers: 4,
    exceeded: 2,
  };
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.href.startsWith(origin + '/')) {
      unexpected.push(url.pathname);
      return route.abort();
    }
    const path = url.pathname.slice(prefix.length);
    const ok = (data) => route.fulfill({ json: { data } });
    if (path.startsWith('/client-errors/'))
      return route.fulfill({ status: 204 });
    if (path === '/api/v1/setup/status') return ok({ setupRequired: false });
    if (path === '/api/v1/staff/auth/login')
      return ok({ accessToken: 'first' });
    if (path.startsWith('/api/')) {
      if (
        !['Bearer first', 'Bearer second'].includes(
          request.headers().authorization,
        ) ||
        request.headers()['x-target-apartment-id']
      )
        unexpected.push(path);
      if (path === '/api/v1/staff/auth/access' && expireAccess)
        return route.fulfill({ status: 401, json: { message: 'expired' } });
      if (path === '/api/v1/staff/imports/model' && grants.includes('model')) {
        assert.equal(request.method(), 'GET');
        return ok({
          models: [],
          services: [],
          assistant: { enabled: false },
          policy: { enabled: false },
        });
      }
      if (path === '/api/v1/staff/auth/access')
        return ok({ id: '1', username: '值班员', grants, owned: 0, joined: 0 });
      if (
        path === '/api/v1/platform/overview' &&
        (grants.includes('overview') || grants.includes('admin'))
      )
        return overviewFailure
          ? route.fulfill({ status: 503, json: { message: '读取失败' } })
          : ok(
              empty
                ? Object.fromEntries(
                    Object.keys(snapshot).map((key) => [key, 0]),
                  )
                : snapshot,
            );
      if (
        path === '/api/health/ready' ||
        path === '/api/health' ||
        path === '/api/v1/platform/operations'
      ) {
        assert.equal(request.method(), 'GET');
        if (
          !grants.includes('admin') &&
          !(grants.includes('health') && path.endsWith('/ready'))
        )
          unexpected.push(path);
        opsReads++;
        if (health === 'offline') return route.abort();
        if (path === '/api/v1/platform/operations') {
          if (health === 'revoked')
            return route.fulfill({ status: 403, json: { message: 'denied' } });
          return ok({
            collectedAt: '2026-12-31T08:00:00Z',
            version: 'local.Abc12345',
            release: { result: 'success', completedAt: '2026-12-31T07:00:00Z' },
            backup: {
              result: 'success',
              completedAt:
                health === 'bad-time' ? 'invalid' : '2026-12-28T02:00:00Z',
            },
            restore: { result: 'missing' },
          });
        }
        if (path.endsWith('ready') && health === 'db')
          return route.fulfill({ status: 503, json: { message: 'probe' } });
        return ok({
          status: health === 'invalid' ? 'error' : 'ok',
          timestamp: '2026-12-31T08:00:00Z',
          uptime: 90000,
        });
      }
      if (grants.includes('admin')) {
        if (path === '/api/v1/platform/operations/billing-failures')
          return ok([
            {
              id: '6bd79559-2341-4557-b460-22eceeedb431',
              apartmentName: '测试公寓',
              side: 'PAYABLE',
              throughDate: '2026-12-31',
              createdAt: '2026-12-31T07:00:00Z',
              diagnosis: 'DB_CONNECTION_TIMEOUT',
            },
          ]);
        if (path === '/api/v1/platform/failed-events') {
          eventReads++;
          const event = {
            id: 'event-1',
            apartmentName: '春江公寓',
            apartmentId: 'apt-1',
            eventType: 'payment.recorded',
            attempts: 5,
            lastError: 'DB_CONNECTION_TIMEOUT',
            createdAt: '2026-12-01T00:00:00Z',
            suspended: false,
          };
          return ok(
            replayCount
              ? []
              : [
                  event,
                  {
                    ...event,
                    id: 'event-2',
                    apartmentName: '停服样本',
                    suspended: true,
                    apartmentId: 'apt-2',
                  },
                ],
          );
        }
        if (
          path === '/api/v1/platform/apartments/apt-1/events/event-1/replay'
        ) {
          assert.equal(request.method(), 'POST');
          replayCount++;
          return ok({ success: true });
        }
        if (path === '/api/v1/platform/appeals')
          return ok(
            reviewed
              ? []
              : [
                  {
                    id: 'case',
                    phone: '13800000000',
                    expiresAt: '2030-01-01T00:00:00Z',
                  },
                ],
          );
        if (path === '/api/v1/platform/appeals/case') {
          assert.deepEqual(request.postDataJSON(), { enabled: false });
          if (revokeReview) {
            grants = ['audit'];
            return route.fulfill({
              status: 403,
              json: { message: '授权已撤销' },
            });
          }
          reviewed = true;
          return ok({});
        }
        if (path === '/api/v1/platform/users')
          return ok([
            {
              id: '2',
              account: 'next',
              username: '接任人',
              smsRegistered: true,
              activated: true,
              grants: [],
              roleNames: [],
            },
          ]);
        if (path === '/api/v1/platform/users/2/handover') {
          handovers++;
          if (request.postDataJSON().password !== 'correct123')
            return route.fulfill({
              status: 400,
              json: { message: '交接密码错误' },
            });
          return ok({});
        }
      }
      if (path === '/api/v1/platform/audits') {
        if (!grants.includes('audit') && !grants.includes('admin'))
          unexpected.push(path);
        reads++;
        if (failure)
          return route.fulfill({
            status: failure,
            json: { message: '加载失败' },
          });
        return ok([
          {
            action: 'auth.login',
            summary: '失败',
            createdAt: '2026-02-01T09:10:00Z',
            actorId: 'test',
          },
          {
            action: 'quota.apartment',
            summary: '成员 -1',
            createdAt: '2026-01-31T16:30:01Z',
            actorId: 'operator',
          },
        ]);
      }
      unexpected.push(path);
      return route.abort();
    }
    const admin = path.startsWith('/admin/');
    const file = admin ? path.slice('/admin'.length) : path;
    const asset = /^\/assets\/[\w.-]+$/.test(file);
    return route.fulfill({
      body: await readFile(
        (admin ? dist : '../client/' + dist) + (asset ? file : '/index.html'),
      ),
      contentType: asset
        ? file.endsWith('.js')
          ? 'text/javascript'
          : 'text/css'
        : 'text/html',
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => unexpected.push(e.message));
  const visible = (text) =>
    page.getByText(text, { exact: false }).first().waitFor();
  await page.goto(origin + '/system/audit');
  await page.waitForURL(origin + '/login?admin=audit');
  await page.locator('[name=account]').fill('operator');
  await page.locator('[name=password]').fill('example123');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL(origin + '/admin/audit');
  await visible('成员 不限');
  const report = page.waitForRequest(
    origin + '/client-errors/error/entry.js/7/4',
  );
  await page.evaluate(
    (base) =>
      window.dispatchEvent(
        new ErrorEvent('error', {
          filename: base + '/admin/assets/entry.js?hidden',
          lineno: 7,
          colno: 4,
        }),
      ),
    origin,
  );
  assert.equal((await report).method(), 'POST');
  assert.equal(await page.locator('[download]').count(), 0);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByRole('searchbox').fill('不存在');
  await visible('暂无记录');
  await page.getByText('清空搜索').click();
  await visible('成员 不限');
  await page.setViewportSize({ width: 1440, height: 920 });
  grants = ['admin'];
  await page.goto(origin + '/profile/audit');
  await visible('导出日志');
  await page.locator('summary').filter({ hasText: '调整公寓配额' }).click();
  await visible('操作人 · operator');
  failure = 403;
  await page.reload();
  await visible('当前账号没有访问权限');
  assert.equal(await page.locator('[download]').count(), 0);
  failure = 503;
  await page.reload();
  await visible('重新加载');
  failure = 0;
  await page.getByText('重新加载').click();
  await visible('成员 不限');
  const before = reads;
  grants = [];
  await page.goto(origin + '/admin/');
  await visible('没有平台管理权限');
  assert.equal(
    await page.getByRole('link', { name: '切换到经营端' }).getAttribute('href'),
    prefix + '/',
  );
  grants = ['overview'];
  await page.goto(origin + '/admin/audit');
  await visible('没有系统审计权限');
  await page.getByRole('link', { name: '管理端首页' }).click();
  await page.waitForURL(origin + '/admin/');
  await visible('平台管理');
  await visible('2,348');
  await visible('用户超额 4 人');
  assert.equal(await page.getByText('运行状态').count(), 0);
  assert.equal(await page.getByText('最近操作').count(), 0);
  overviewFailure = true;
  await page.getByRole('button', { name: '刷新概览' }).click();
  await visible('重新加载');
  assert.equal(await page.getByText('2,348').count(), 0);
  overviewFailure = false;
  empty = true;
  await page.getByText('重新加载').click();
  await visible('用户超额 0 人');
  assert.doesNotMatch(await page.locator('main').innerText(), /NaN|Infinity/);
  await page.getByRole('button', { name: '查看配额' }).click();
  await page.waitForURL(origin + '/admin/quotas');
  await visible('公寓达限');
  await page.keyboard.press('Escape');
  await page.waitForURL(origin + '/admin/');
  empty = false;
  await page.goto(origin + '/admin/audit');
  await visible('没有系统审计权限');
  assert.equal(reads, before);
  const other = await context.newPage();
  await other.goto(origin + '/admin/');
  await other.getByText('用户配额').waitFor();
  assert.equal(await other.getByText('系统用户').count(), 0);
  grants = ['audit'];
  await page.evaluate(() => {
    for (const key of [
      'assistant:active:test',
      'operating-selection:1',
      'directory-admin:1',
      'unrelated',
    ])
      sessionStorage.setItem(key, 'x');
  });
  await other.evaluate(() => localStorage.setItem('token', 'second'));
  await visible('成员 不限');
  assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage)), [
    'unrelated',
  ]);
  await page.keyboard.press('Escape');
  await page.waitForURL(origin + '/admin/');
  await page.getByText('退出登录').click();
  await other.waitForURL(/\/login\?admin=/, { timeout: 5000 });
  await page.waitForURL(origin + '/login');
  await page.locator('[name=account]').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
  await other.close();
  failure = 401;
  await page.evaluate(() => localStorage.setItem('token', 'first'));
  await page.goto(origin + '/admin/audit');
  await page.waitForURL(origin + '/login?admin=audit');
  await page.locator('[name=account]').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
  failure = 0;
  expireAccess = true;
  await page.evaluate(() => localStorage.setItem('token', 'first'));
  await page.goto(origin + '/admin/quotas');
  await page.waitForURL(origin + '/login?admin=quota');
  await page.locator('[name=account]').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
  expireAccess = false;
  grants = ['admin'];
  await page.goto(origin + '/system/appeals');
  await page.waitForURL(origin + '/login?admin=appeals');
  await page.locator('[name=account]').fill('operator');
  await page.locator('[name=password]').fill('example123');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL(origin + '/admin/accounts/appeals');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await button('拒绝').click();
  await button('取消').click();
  assert.equal(reviewed, false);
  revokeReview = true;
  await button('拒绝').click();
  await button('确认执行').click();
  await visible('没有该平台权限');
  assert.equal(await button('拒绝').count(), 0);
  assert.equal(
    await page.evaluate(() => localStorage.getItem('token')),
    'first',
  );
  revokeReview = false;
  grants = ['admin'];
  await page.reload();
  await button('拒绝').click();
  await button('确认执行').click();
  await visible('暂无待处理申诉');
  assert.equal(reviewed, true);
  await page.goto(origin + '/admin/');
  await visible('用户超额 4 人');
  await visible('当前版本');
  await visible('local.Abc12345');
  await visible('调整公寓配额');
  await visible('账号登录');
  await page.getByText('失败', { exact: true }).waitFor();
  for (const width of [1440, 320, 390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.emulateMedia({ colorScheme: width === 390 ? 'dark' : 'light' });
    if (process.env.SNAPSHOT_DIR)
      await page.screenshot({
        animations: 'disabled',
        path: process.env.SNAPSHOT_DIR + '/' + width + '.png',
        fullPage: true,
      });
  }
  await button('管理功能').click();
  assert(
    await page
      .getByRole('navigation', { name: '管理功能' })
      .evaluate((el) => document.activeElement === el),
  );
  await button('查看审计').click();
  await visible('成员 不限');
  await page.keyboard.press('Escape');
  await page.waitForURL(origin + '/admin/');
  await button('异常事件管理').click();
  await page.waitForURL(origin + '/admin/ops/events');
  await visible('春江公寓 · 收款入账');
  await visible('已尝试 5 次');
  await visible('DB_CONNECTION_TIMEOUT');
  await visible('公寓已停用');
  assert.equal(await button('提交重放').count(), 1);
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.getByLabel('搜索异常事件').fill('event-1');
  assert.equal(await page.getByText('公寓已停用', { exact: false }).count(), 0);
  await button('提交重放').click();
  await visible('重新加入投递队列');
  assert.equal(replayCount, 0);
  await button('确认执行').click();
  await visible('没有匹配的异常事件');
  await page.getByLabel('搜索异常事件').fill('');
  await visible('暂无异常事件');
  assert.equal(replayCount, 1);
  await button('返回').click();
  await page.setViewportSize({ width: 1440, height: 920 });
  await button('系统运维').click();

  await page.waitForURL(origin + '/admin/ops');
  await visible('已运行 1 天 1 小时');
  await visible('已就绪');
  await visible('记录已过期');
  await visible('测试公寓 · 应付出账');
  await visible('数据库连接超时 · DB_CONNECTION_TIMEOUT');
  await visible('暂无记录');
  await visible('local.Abc12345');
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  health = 'db';
  await button('刷新状态').click();
  await visible('未就绪');
  await visible('运行正常');
  health = 'bad-time';
  await button('刷新状态').click();
  await visible('无法获取运维记录');
  await visible('已就绪');
  assert.equal(await page.getByText('local.Abc12345').count(), 0);
  health = 'offline';
  await button('刷新状态').click();
  await visible('无法获取运维记录');
  await page.getByText('无法获取', { exact: true }).first().waitFor();
  await button('刷新状态').waitFor();
  await visible('最近成功 · 2026');
  assert.equal(await page.getByText('运行正常').count(), 0);
  health = 'invalid';
  await button('刷新状态').click();
  await visible('探针异常');
  health = 'revoked';
  await button('刷新状态').click();
  await visible('当前账号没有运维查看权限');
  assert.equal(await page.getByText('local.Abc12345').count(), 0);
  await page.setViewportSize({ width: 1440, height: 920 });
  health = 'ok';
  grants = ['health'];
  const count = opsReads;
  await page.goto(origin + '/admin/ops');
  await visible('没有该平台权限');
  assert.equal(opsReads, count);
  await page.goto(origin + '/admin/');
  await visible('运行状态');
  await visible('已就绪');
  assert.equal(await page.getByText('当前版本').count(), 0);
  await button('刷新状态').click();
  await visible('已就绪');
  assert.equal(await button('系统运维').count(), 0);
  assert.equal(await button('异常事件管理').count(), 0);
  const beforeEvents = eventReads;
  await page.goto(origin + '/admin/ops/events');
  await visible('没有该平台权限');
  assert.equal(eventReads, beforeEvents);
  grants = ['model'];
  await page.goto(origin + '/admin/');
  await visible('AI 功能');
  assert.equal(await page.getByText('用户总数').count(), 0);
  assert.equal(await page.getByText('运行状态').count(), 0);
  await page.goto(origin + '/admin/services/ai/models');
  await visible('暂无服务商');
  assert.equal(await button('添加服务商').count(), 0);
  await button('返回').click();
  await visible('智能助手');
  grants = ['admin'];
  await page.goto(origin + '/admin/accounts/handover');
  await page.locator('summary').click();
  const submit = async (password) => {
    await page.locator('[name=password]').fill(password);
    await button('确认交接').click();
    await button('确认执行').click();
  };
  await submit('wrong123');
  await visible('交接密码错误');
  assert.equal(
    await page.evaluate(() => localStorage.getItem('token')),
    'first',
  );
  await submit('correct123');
  await page.waitForURL(origin + '/login');
  assert.equal(handovers, 2);
  assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
  assert.deepEqual(unexpected, []);
  console.log(
    'Admin login, audit, operations, retry, permissions and logout passed',
  );
} finally {
  await browser.close();
}
