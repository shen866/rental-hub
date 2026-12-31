import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  customInstance,
  ApiError,
  bindAccount,
  scopeBinding,
  readAuthenticatedFile,
} from '../src/custom-instance.ts';

const target = {
  token: 'first',
  membershipId: 'one',
  apartmentId: 'a',
  memberVersion: 1,
  accessVersion: 1,
};
let active, scope, request;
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
  active = true;
  scope = scopeBinding(() => active);
  request = scope.request(target);
  globalThis.window = {
    location: { pathname: '/bills', href: '/bills' },
  };
});
const staff = '/api/v1/staff/';
const unauthorized = () =>
  Response.json({ message: '凭证无效' }, { status: 401 });

for (const path of [
  'imports/model',
  'auth/profile',
  'auth/access',
  'auth/login',
]) {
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
  const fetch = t.mock.method(globalThis, 'fetch', unauthorized);
  await assert.rejects(customInstance(staff + 'bills'), ApiError);
  await assert.rejects(customInstance(staff + 'imports/model-extra'), ApiError);
  await assert.rejects(
    customInstance(staff + 'payments', {
      method: 'POST',
      headers: { Authorization: 'Bearer first' },
    }),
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
  const old = customInstance(staff + 'bills', request);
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
    ...request,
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
  await assert.rejects(customInstance(staff + 'leases', request), {
    name: 'ApiError',
    status: 409,
    message: '租约未结束；押金未退',
    body,
  });
  assert.equal(localStorage.getItem('token'), 'old');
});

const apartmentPath = staff + 'apartment-admin/settings';
test('切换期间丢弃旧响应，旧表单不得向新会话提交', async (t) => {
  const pending = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, 'fetch', () => pending.promise);
  const old = customInstance(apartmentPath, request);
  const enter = customInstance(
    staff + 'auth/apartment-session',
    scope.request(),
  );
  active = false;
  pending.resolve(Response.json({ data: 'old' }));
  await assert.rejects(old, ApiError);
  await assert.rejects(enter, ApiError);
  await assert.rejects(
    customInstance(apartmentPath, { ...request, method: 'PATCH' }),
    ApiError,
  );
  assert.equal(fetch.mock.callCount(), 2);
});
test('影像解码期间切换公寓，旧文件不返回页面', async (t) => {
  t.mock.method(globalThis, 'fetch', () => new Response('image'));
  await assert.rejects(
    readAuthenticatedFile(
      '/photo',
      (blob) => {
        active = false;
        return blob.text();
      },
      undefined,
      request,
    ),
    ApiError,
  );
});
test('公寓失效保留账号，账号失效需要登录', async (t) => {
  let code = 'APARTMENT_SESSION_INVALID';
  t.mock.method(globalThis, 'fetch', () =>
    Response.json({ code }, { status: 401 }),
  );
  await assert.rejects(customInstance(apartmentPath, request), ApiError);
  assert.equal(localStorage.getItem('token'), 'old');
  code = 'ACCOUNT_SESSION_INVALID';
  await assert.rejects(customInstance(apartmentPath, request), ApiError);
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
  const send = () =>
    customInstance(staff + 'leases/id/payments', {
      ...request,
      method: 'POST',
    });
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('offline');
  });
  await assert.rejects(send(), /offline/);
  await assert.rejects(send(), {
    name: 'ApiError',
    status: 409,
    message: /结果未知.*收支流水.*核对/,
  });
  request = scope.request({
    ...target,
    token: 'second',
    apartmentId: 'b',
    membershipId: 'two',
  });
  await assert.rejects(send(), /offline/);
  assert.equal(fetch.mock.callCount(), 2);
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
            ...request,
            method: 'POST',
            body: JSON.stringify({ paid: true }),
          });
        const fetch = t.mock.method(globalThis, 'fetch', () => {
          if (failure === 'lost') throw Error('响应丢失');
          return failure === 'server'
            ? new Response(null, { status: 503 })
            : new Response('{');
        });
        await assert.rejects(
          send(),
          failure === 'lost' ? /响应丢失/ : /提交结果未知/,
        );
        const refreshed = await import(
          '../src/custom-instance.ts?reload=' + crypto.randomUUID()
        );
        refreshed.bindAccount('old');
        const renewed = refreshed
          .scopeBinding(() => true)
          .request({ ...target, token: 'renewed' });
        const retry = () =>
          refreshed.customInstance(staff + path, {
            ...renewed,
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
      ...request,
      method: 'POST',
      body: JSON.stringify(body),
    });
  await assert.rejects(send({ paid: false }), /断网/);
  await assert.rejects(send({}), /断网/);
  await assert.rejects(send({ paid: true }), { status: 409 });
});

test('请求限流隐藏框架异常，保留中文冷却时间和当前会话', async (t) => {
  for (const [raw, expected] of [
    ['ThrottlerException: Too Many Requests', '请求过于频繁，请稍后重试'],
    ['请在 60 秒后重试', '请在 60 秒后重试'],
  ]) {
    const stub = t.mock.method(globalThis, 'fetch', () =>
      Response.json({ message: raw }, { status: 429 }),
    );
    await assert.rejects(customInstance(staff + 'auth/login'), {
      status: 429,
      message: expected,
    });
    stub.mock.restore();
    assert.equal(localStorage.getItem('token'), 'old');
  }
});
