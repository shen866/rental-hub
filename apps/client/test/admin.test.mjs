import assert from 'node:assert/strict';
import test from 'node:test';
import { adminTarget } from '../src/auth/admin.ts';

test('登录只回到已登记的管理端入口', () => {
  assert.equal(adminTarget('/login', '?admin=audit', false), undefined);
  assert.equal(adminTarget('/login', '?admin=audit', true), 'audit');
  assert.equal(adminTarget('/profile/audit/', '', false), 'audit');
  for (const invalid of [
    '//example.org',
    'https://example.org',
    'login',
    '../login',
    '/admin/login',
  ]) {
    assert.equal(
      adminTarget('/login', '?admin=' + encodeURIComponent(invalid), true),
      undefined,
    );
  }
});

test('原系统设置和个人中心子项映射到唯一的管理页，登录后回原页', async () => {
  const { adminRoutes, destinationFor } =
    await import('@rental-hub/frontend/adminRoutes');
  for (const [key, path] of Object.entries(adminRoutes)) {
    const legacy = key === 'home' ? 'system' : key;
    assert.equal(adminTarget('/profile/' + legacy, '', true), key);
    assert.equal(
      adminTarget(key === 'home' ? '/system' : '/system/' + key, '', false),
      key,
    );
    assert.equal(destinationFor(path), key);
    assert.equal(adminTarget('/login', '?admin=' + key, true), key);
  }
  assert.equal(adminTarget('/profile/account', '', true), undefined);
  assert.equal(adminTarget('/system/unknown', '', true), undefined);
});
