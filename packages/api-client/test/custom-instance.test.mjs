import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  customInstance,
  ApiError,
  bindAccount,
  bindBusiness,
  readAuthenticatedFile,
} from '../src/custom-instance.ts';

beforeEach(() => {
  const storage = new Map([
    ['token', 'old'],
    ['user', 'alice'],
  ]);
  globalThis.localStorage = {
    get length() {
      return storage.size;
    },
    key: (i) => Array.from(storage.keys())[i],
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  bindAccount('old');
  localStorage.setItem('apartmentEpoch', 'a');
  bindBusiness({ token: 'first', epoch: 'a', membershipId: 'one' });
  globalThis.window = {
    dispatchEvent: () => true,
    location: { pathname: '/bills', href: '/bills' },
  };
});
const staff = '/api/v1/staff/';
const unauthorized = () =>
  Response.json({ message: '凭证无效' }, { status: 401 });

for (const path of ['imports/model', 'auth/profile', 'auth/login']) {
  test(path + ' 返回 401 时仅平台请求和身份刷新清除会话', async (t) => {
    t.mock.method(globalThis, 'fetch', unauthorized);
    await assert.rejects(customInstance(staff + path), {
      name: 'ApiError',
      status: 401,
      message: '凭证无效',
    });
    const login = path === 'auth/login';
    assert.equal(localStorage.getItem('token'), login ? 'old' : null);
    assert.equal(localStorage.getItem('user'), login ? 'alice' : null);
    assert.equal(window.location.href, login ? '/bills' : '/login');
  });
}

test('仅有账号令牌不能读写经营数据或下载公寓文件', async (t) => {
  bindBusiness();
  const fetch = t.mock.method(globalThis, 'fetch', unauthorized);
  await assert.rejects(customInstance(staff + 'bills'), ApiError);
  await assert.rejects(
    customInstance(staff + 'payments', { method: 'POST', headers: aptHeaders }),
    ApiError,
  );
  await assert.rejects(
    readAuthenticatedFile('/photo', (blob) => blob.text()),
    ApiError,
  );
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(localStorage.getItem('token'), 'old');
});
test('重新登录后旧请求的 401 不影响新账号', async (t) => {
  const pending = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', () => pending.promise);
  const old = customInstance(staff + 'bills');
  localStorage.setItem('token', 'new');
  localStorage.setItem('user', 'bob');
  pending.resolve(unauthorized());
  await assert.rejects(old, ApiError);
  assert.equal(localStorage.getItem('token'), 'new');
  assert.equal(localStorage.getItem('user'), 'bob');
  assert.equal(window.location.href, '/bills');
});

test('使用当前令牌并保留调用方请求头、响应元数据和零值', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () =>
    Response.json({ data: 0 }, { status: 201, headers: { 'x-id': '1' } }),
  );
  const result = await customInstance(staff + 'payments', {
    headers: { 'x-test': 'abc' },
  });
  const { headers } = fetch.mock.calls[0].arguments[1];
  assert.equal(headers.get('authorization'), 'Bearer first');
  assert.equal(headers.get('x-test'), 'abc');
  assert.equal(result.data, 0);
  assert.equal(result.status, 201);
  assert.equal(result.headers.get('x-id'), '1');
});

test('冲突保留阻塞明细并合并多条校验信息', async (t) => {
  const body = {
    message: ['租约未结束', '押金未退'],
    extra: { ids: ['lease'] },
  };
  t.mock.method(globalThis, 'fetch', () =>
    Response.json(body, { status: 409 }),
  );
  await assert.rejects(customInstance(staff + 'leases'), {
    name: 'ApiError',
    status: 409,
    message: '租约未结束；押金未退',
    body,
  });
  assert.equal(localStorage.getItem('token'), 'old');
});

const apartmentPath = staff + 'apartment-admin/settings';
const aptHeaders = { Authorization: 'Bearer first', 'X-Apartment-Epoch': 'a' };
test('切换期间丢弃旧响应，旧表单不得向新会话提交', async (t) => {
  const pending = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, 'fetch', () => pending.promise);
  localStorage.setItem('apartmentEpoch', 'a');
  const old = customInstance(apartmentPath, { headers: aptHeaders });
  const enter = customInstance(staff + 'auth/apartment-session');
  localStorage.setItem('apartmentEpoch', 'b');
  pending.resolve(Response.json({ data: 'old' }));
  await assert.rejects(old, ApiError);
  await assert.rejects(enter, ApiError);
  await assert.rejects(
    customInstance(apartmentPath, { method: 'PATCH', headers: aptHeaders }),
    ApiError,
  );
  assert.equal(fetch.mock.callCount(), 2);
});
test('影像解码期间切换公寓，旧文件不返回页面', async (t) => {
  t.mock.method(globalThis, 'fetch', () => new Response('image'));
  await assert.rejects(
    readAuthenticatedFile('/photo', (blob) => {
      localStorage.setItem('apartmentEpoch', 'b');
      return blob.text();
    }),
    ApiError,
  );
});
test('公寓失效只退出公寓，账号失效需要登录', async (t) => {
  const events = [];
  window.dispatchEvent = (e) => events.push(e.type);
  localStorage.setItem('apartmentEpoch', 'a');
  let code = 'APARTMENT_SESSION_INVALID';
  t.mock.method(globalThis, 'fetch', () =>
    Response.json({ code }, { status: 401 }),
  );
  await assert.rejects(
    customInstance(apartmentPath, { headers: aptHeaders }),
    ApiError,
  );
  assert.deepEqual(events, ['apartment-expired']);
  assert.equal(localStorage.getItem('token'), 'old');
  code = 'ACCOUNT_SESSION_INVALID';
  await assert.rejects(
    customInstance(apartmentPath, { headers: aptHeaders }),
    ApiError,
  );
  assert.equal(localStorage.getItem('token'), null);
  assert.equal(window.location.href, '/login');
});
test('旧页面不能借用新账号凭证', async (t) => {
  bindAccount('old');
  localStorage.setItem('token', 'new');
  const fetch = t.mock.method(globalThis, 'fetch', unauthorized);
  await assert.rejects(
    customInstance(staff + 'auth/apartments', { method: 'POST' }),
    ApiError,
  );
  assert.equal(fetch.mock.callCount(), 0);
});

test('收款断网后拦截原寓重复提交，其他公寓独立', async (t) => {
  bindAccount('old');
  localStorage.setItem('apartmentEpoch', 'a');
  window.dispatchEvent = () => true;
  const send = () =>
    customInstance(staff + 'leases/id/payments', { method: 'POST' });
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('offline');
  });
  bindBusiness({ token: 'first', epoch: 'a', membershipId: 'one' });
  await assert.rejects(send(), /offline/);
  await assert.rejects(send(), {
    name: 'ApiError',
    status: 409,
    message: /结果未知.*收支流水.*核对/,
  });
  bindBusiness({ token: 'second', epoch: 'a', membershipId: 'two' });
  await assert.rejects(send(), /offline/);
  assert.equal(fetch.mock.callCount(), 2);
  bindBusiness();
});

for (const path of [
  'expenses/manual',
  'leases/id/payments',
  'payments/id/refunds',
  'expenses/id/recover',
]) {
  for (const failure of ['lost', 'server', 'broken']) {
    test(
      path + ' 提交后响应异常，刷新仍需核对，核对后可再次操作 ' + failure,
      async (t) => {
        const send = () =>
          customInstance(staff + path, {
            method: 'POST',
            body: JSON.stringify({ paid: true }),
          });
        const events = [];
        window.dispatchEvent = (e) => events.push(e.type);
        const fetch = t.mock.method(globalThis, 'fetch', () => {
          if (failure === 'lost') throw Error('响应丢失');
          return failure === 'server'
            ? new Response(null, { status: 503 })
            : new Response('{');
        });
        await assert.rejects(send());
        assert.deepEqual(events, ['apartment-write-uncertain']);
        const refreshed = await import(
          '../src/custom-instance.ts?reload=' + crypto.randomUUID()
        );
        refreshed.bindAccount('old');
        refreshed.bindBusiness({
          token: 'renewed',
          epoch: 'a',
          membershipId: 'one',
        });
        const retry = () =>
          refreshed.customInstance(staff + path, {
            method: 'POST',
            body: '{}',
          });
        await assert.rejects(retry(), { status: 409 });
        assert.equal(fetch.mock.callCount(), 1);
        const keys = Array.from({ length: localStorage.length }, (_, i) =>
          localStorage.key(i),
        ).filter((k) => k.startsWith('pending:one:'));
        assert.equal(keys.length, 1);
        localStorage.removeItem(keys[0]);
        fetch.mock.mockImplementation(() =>
          Response.json({ data: { id: 'ok' } }),
        );
        assert.deepEqual((await retry()).data, { id: 'ok' });
        assert.equal(fetch.mock.callCount(), 2);
      },
    );
  }
}
test('手工支出缺省为已付款，待付款制单不占用资金核对标记', async (t) => {
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('断网');
  });
  const send = (body) =>
    customInstance(staff + 'expenses/manual', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  await assert.rejects(send({ paid: false }), /断网/);
  await assert.rejects(send({}), /断网/);
  await assert.rejects(send({ paid: true }), { status: 409 });
});
