import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test, { beforeEach } from 'node:test';

// 在 Node 中按打包器的扩展名规则加载真实 orval 产物。
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier.startsWith('.') &&
      !specifier.endsWith('.ts') &&
      context.parentURL?.endsWith('.ts')
    )
      return next(specifier + '.ts', context);
    return next(specifier, context);
  },
});
const { createOperatingSession } = await import('../src/operating-session.ts');
const { getBillsControllerListQueryOptions, getBillsControllerListQueryKey } =
  await import('../src/generated/bills/bills.ts');
const { bindAccount, customInstance, readAuthenticatedFile } =
  await import('../src/custom-instance.ts');
hooks.deregister();

const all = { type: 'ALL', permission: 'bill:view' };
const staff = '/api/v1/staff/';
const ok = (data) => Response.json({ data });
const member = (id) => ({
  apartmentId: id,
  membershipId: 'member-' + id,
  memberVersion: 1,
  accessVersion: 2,
  permissions: ['bill:view'],
});
let storage;
beforeEach(() => {
  storage = new Map([['token', 'account']]);
  globalThis.localStorage = {
    get length() {
      return storage.size;
    },
    key: (i) => [...storage.keys()][i],
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  globalThis.window = {
    location: { pathname: '/bills' },
  };
  bindAccount('account');
});
function mockApi(t, handle, overrides = {}) {
  return t.mock.method(globalThis, 'fetch', (url, init) => {
    const auth = init.headers.get('Authorization');
    if (url.startsWith(staff + 'auth/')) {
      assert.equal(auth, 'Bearer account');
      assert.equal(init.headers.has('X-Target-Apartment-Id'), false);
      const { apartmentId } = JSON.parse(init.body);
      return apartmentId
        ? ok({
            ...member(apartmentId),
            apartmentToken: 'secret-' + apartmentId,
            ...overrides.enter,
          })
        : ok({
            accountId: 'user',
            sessionVersion: 1,
            apartments: [member('a'), member('b')],
            ...overrides.scope,
          });
    }
    const id = init.headers.get('X-Target-Apartment-Id');
    assert.equal(auth, 'Bearer secret-' + id);
    assert.equal(
      init.headers.get('X-Target-Authorization'),
      'member-' + id + '/1/2',
    );
    return handle(id, init);
  });
}

test('独立视图并发访问同房号，orval 请求与缓存分区一致', async (t) => {
  const fetch = mockApi(t, (id) => ok(id));
  const [one, two] = await Promise.all([
    createOperatingSession().select(all),
    createOperatingSession().select(all),
  ]);
  const [a, b, again] = await Promise.all([
    one.enter('a'),
    two.enter('b'),
    one.enter('a'),
  ]);
  assert.equal(a, again);
  assert.equal(fetch.mock.callCount(), 4);
  await assert.rejects(one.enter('outside'), { status: 403 });
  const query = (target) =>
    getBillsControllerListQueryOptions(
      { roomNo: '301' },
      target.queryOptions(getBillsControllerListQueryKey({ roomNo: '301' })),
    );
  const queries = [query(a), query(b)];
  assert.notDeepEqual(queries[0].queryKey, queries[1].queryKey);
  assert.ok(
    !JSON.stringify(queries.map((q) => q.queryKey)).includes('secret-'),
  );
  const rows = await Promise.all(queries.map((q) => q.queryFn({})));
  assert.deepEqual(
    rows.map((r) => r.data),
    ['a', 'b'],
  );
  await assert.rejects(customInstance(staff + 'auth/profile', a.request), {
    status: 403,
  });
});

test('账号、组合版本、筛选、岗位及成员版本变化时不复用旧缓存', async (t) => {
  const scope = {};
  mockApi(t, () => ok(null), { scope });
  const client = createOperatingSession();
  const key = async (input = all) => (await client.select(input)).queryKey;
  const original = await key();
  assert.notDeepEqual(
    original,
    await key({ ...all, apartmentIds: ['a', 'b'] }),
  );
  assert.notDeepEqual(original, await key({ ...all, type: 'GROUP', id: 'g' }));
  for (const change of [
    { accountId: 'other' },
    { sessionVersion: 2 },
    { groupVersion: 2 },
    { apartments: [{ ...member('a'), permissions: ['*'] }, member('b')] },
    { apartments: [{ ...member('a'), memberVersion: 2 }, member('b')] },
  ]) {
    Object.assign(scope, change);
    assert.notDeepEqual(original, await key());
    for (const k of Object.keys(change)) delete scope[k];
  }
});

test('切换后丢弃迟到的 401，账号切换禁止旧请求、缓存和下载', async (t) => {
  const late = Promise.withResolvers();
  mockApi(t, () => late.promise);
  const client = createOperatingSession();
  const first = await client.select(all);
  const a = await first.enter('a');
  const pending = customInstance(staff + 'bills', a.request);
  const next = await client.select(all);
  late.resolve(
    Response.json({ code: 'ACCOUNT_SESSION_INVALID' }, { status: 401 }),
  );
  await assert.rejects(pending, { status: 409 });
  assert.equal(storage.get('token'), 'account');
  const b = await next.enter('b');
  storage.set('token', 'other');
  await assert.rejects(next.enter('b'), { status: 409 });
  await assert.rejects(customInstance(staff + 'bills', b.request), {
    status: 409,
  });
  await assert.rejects(
    readAuthenticatedFile('/photo', (f) => f.text(), undefined, b.request),
    { status: 409 },
  );
  assert.throws(() => b.queryOptions(['bills']), { status: 409 });
});

test('进入时岗位变化拒绝绑定，切换公寓组合不复用在途凭证', async (t) => {
  const overrides = { enter: { permissions: [] } };
  mockApi(t, () => ok(null), overrides);
  const client = createOperatingSession();
  const scope = await client.select(all);
  await assert.rejects(scope.enter('a'), { status: 409 });
  overrides.enter = {};
  const late = scope.enter('a');
  client.close();
  await assert.rejects(late, { status: 409 });
});

test('切换时收款结果未知只锁定原公寓，保留原请求号，禁止自动重放', async (t) => {
  const late = Promise.withResolvers();
  const fetch = mockApi(t, (id, init) => {
    assert.equal(JSON.parse(init.body).requestId, 'same');
    return id === 'a' ? late.promise : ok('b');
  });
  const client = createOperatingSession();
  const pay = (target) =>
    customInstance(staff + 'payments', {
      ...target.request,
      method: 'POST',
      body: JSON.stringify({ requestId: 'same' }),
    });
  const pending = pay(await (await client.select(all)).enter('a'));
  const next = await client.select(all);
  late.resolve(ok('a'));
  await assert.rejects(pending, { status: 409 });
  assert.equal((await pay(await next.enter('b'))).data, 'b');
  const a = await next.enter('a');
  const before = fetch.mock.callCount();
  await assert.rejects(pay(a), { status: 409 });
  assert.equal(fetch.mock.callCount(), before);
  assert.ok([...storage.keys()].some((k) => k.startsWith('pending:member-a:')));
});

test('跨公寓查询沿用组合与账号凭证，切换后不消费上一组合响应', async (t) => {
  const late = Promise.withResolvers();
  const requests = [];
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer account');
    if (url.endsWith('/resolve'))
      return ok({
        accountId: 'u',
        sessionVersion: 1,
        apartments: [member('a')],
      });
    const input = JSON.parse(options.body);
    requests.push(input);
    return url.endsWith('/statements') ? late.promise : ok({ total: 1 });
  });
  const client = createOperatingSession();
  const { workspace } = await client.select({
    ...all,
    type: 'GROUP',
    id: 'group',
    apartmentIds: ['a'],
  });
  await workspace.summary({});
  await workspace.rooms({ vacantOnly: true });
  await workspace.leases({ view: 'EXPIRING' });
  const pending = workspace.statements({
    cursor: 'page2',
    requireComplete: true,
  });
  assert.equal(requests.length, 4);
  for (const request of requests) {
    assert.equal(request.type, 'GROUP');
    assert.equal(request.id, 'group');
    assert.deepEqual(request.apartmentIds, ['a']);
    assert.equal(request.permission, undefined);
  }
  assert.equal(requests[3].cursor, 'page2');
  await client.select(all);
  late.resolve(ok({ total: 3 }));
  await assert.rejects(pending, { status: 409 });
  await assert.rejects(workspace.rooms({}), { status: 409 });
});

test('收款在发出前断网时，只允许用同一公寓原请求号和原金额重试', async (t) => {
  const attempts = [];
  mockApi(t, (id, init) => {
    assert.equal(id, 'a');
    if (init.method === 'GET') return ok({ items: [] });
    attempts.push(JSON.parse(init.body));
    if (attempts.length === 1) throw Error('offline');
    return ok([{ id: 'payment' }]);
  });
  const scope = await createOperatingSession().select(all);
  const { cash } = await scope.enter('a');
  const input = {
    leaseId: 'lease',
    requestId: 'original',
    statementId: 'statement',
    method: 'CASH',
    amount: 11.23,
  };
  await assert.rejects(cash.collect(input), /offline/);
  assert.equal((await cash.reconcile()).matched, false);
  await assert.rejects(cash.collect({ ...input, amount: 22 }), { status: 409 });
  await assert.rejects(cash.collect({ ...input, requestId: 'other' }), {
    status: 409,
  });
  await cash.collect(input);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[1], attempts[0]);
  assert.equal(storage.size, 1);
});

for (const ids of [[], ['second', 'first']]) {
  test(
    '断网后原号重试保留分摊顺序 ' + (ids.join(',') || '默认账期'),
    async (t) => {
      const attempts = [];
      mockApi(t, (_, init) => {
        if (init.method === 'GET') return ok({ items: [] });
        attempts.push(JSON.parse(init.body));
        if (attempts.length === 1) throw Error('offline');
        return ok([{ id: 'paid' }]);
      });
      const { cash } = await (
        await createOperatingSession().select(all)
      ).enter('a');
      await assert.rejects(
        cash.collect({
          leaseId: 'lease',
          requestId: 'original',
          statementId: ids[0] ?? null,
          additionalStatementIds: ids.slice(1),
          method: 'CASH',
          amount: 180,
        }),
        /offline/,
      );
      const { receipt } = await cash.reconcile();
      await cash.collect(receipt);
      assert.deepEqual(attempts[0].statementIds, ids.length ? ids : undefined);
      assert.deepEqual(attempts[1], attempts[0]);
    },
  );
}

test('切换公寓组合后延迟到账的收款只能在原公寓匹配流水，不能误认其他租约', async (t) => {
  const late = Promise.withResolvers();
  const input = {
    leaseId: 'lease',
    requestId: 'original',
    statementId: 'statement',
    method: 'CASH',
    amount: 101,
  };
  let found = false;
  mockApi(t, (id, init) => {
    assert.equal(id, 'a');
    if (init.method === 'GET')
      return ok({ items: [{ ...input, leaseId: found ? 'lease' : 'other' }] });
    return late.promise;
  });
  const client = createOperatingSession();
  const previous = await (await client.select(all)).enter('a');
  const pending = previous.cash.collect(input);
  await client.select({ type: 'APARTMENT', id: 'b', permission: 'bill:view' });
  late.resolve(ok([]));
  await assert.rejects(pending, { status: 409 });
  await assert.rejects(previous.cash.reconcile(), { status: 409 });
  const { cash } = await (await client.select(all)).enter('a');
  assert.equal((await cash.reconcile()).matched, false);
  found = true;
  assert.equal((await cash.reconcile()).matched, true);
  assert.equal(storage.size, 1);
});

test('退房提交结果未知时，重新准备必须由原租约锁内校验通过', async (t) => {
  let ready = false;
  mockApi(t, (_, init) => {
    if (init.method === 'GET') return ok({ items: [] });
    if (init.body) throw Error('断网');
    return ready
      ? ok([])
      : Response.json({ message: '已退房' }, { status: 400 });
  });
  const { cash } = await (
    await createOperatingSession().select(all)
  ).enter('a');
  await assert.rejects(cash.settle('lease', { expectedNetAmount: 0 }), /断网/);
  const { receipt } = await cash.reconcile();
  await assert.rejects(cash.reopen('other'), { status: 409 });
  await assert.rejects(cash.reopen(receipt.attempt), { status: 400 });
  assert.equal(storage.size, 2);
  ready = true;
  await cash.reopen(receipt.attempt);
  assert.equal(storage.size, 1);
});
