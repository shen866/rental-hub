import { RolesService } from './roles.service';
describe('公寓自定义岗位', () => {
  const roles = new RolesService();
  it('补齐读取权限并去重', () => {
    expect(
      roles.normalizePermissions(['lease:manage', 'lease:manage']),
    ).toEqual(expect.arrayContaining(['lease:manage', 'lease:view']));
  });
  it.each([
    '*',
    'ledger:rooms',
    'ledger:evidence',
    'ledger:copy',
    'user:manage',
    'role:manage',
    'apartment:delete',
    'ownership:transfer',
  ])('禁止分配 %s', (permission) => {
    expect(() => roles.normalizePermissions([permission])).toThrow('无效权限');
  });
});
