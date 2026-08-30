import { hasPermission, PERMISSIONS } from './permissions.constants';

describe('hasPermission', () => {
  it('通配符 "*" 匹配任意权限', () => {
    expect(hasPermission(['*'], 'apartment:view')).toBe(true);
    expect(hasPermission(['*'], 'role:manage')).toBe(true);
  });

  it('精确匹配已有权限', () => {
    const granted = [PERMISSIONS.APARTMENT_VIEW, PERMISSIONS.BILL_MANAGE];
    expect(hasPermission(granted, PERMISSIONS.APARTMENT_VIEW)).toBe(true);
    expect(hasPermission(granted, PERMISSIONS.BILL_MANAGE)).toBe(true);
  });

  it('缺少所需权限时返回 false', () => {
    expect(
      hasPermission([PERMISSIONS.APARTMENT_VIEW], PERMISSIONS.BILL_MANAGE),
    ).toBe(false);
  });

  it('空权限集合不满足任何要求', () => {
    expect(hasPermission([], 'apartment:view')).toBe(false);
  });
});

describe('PERMISSIONS', () => {
  it('所有权限值均为 resource:action 格式', () => {
    for (const value of Object.values(PERMISSIONS)) {
      expect(value).toMatch(/^[\w_]+:[\w_]+$/);
    }
  });
});
