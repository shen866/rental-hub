import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { customInstance, ApiError } from '../src/custom-instance.ts';

beforeEach(() => {
  const storage = new Map([
    ['token', 'old'],
    ['user', 'alice'],
  ]);
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.window = { location: { pathname: '/bills', href: '/bills' } };
});
const staff = '/api/v1/staff/';
const unauthorized = () =>
  Response.json({ message: '凭证无效' }, { status: 401 });

for (const path of ['bills', 'auth/profile', 'auth/login']) {
  test(path + ' 返回 401 时仅业务请求和身份刷新清除会话', async (t) => {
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
  assert.equal(headers.get('authorization'), 'Bearer old');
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
