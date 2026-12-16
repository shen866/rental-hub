/** 通过正式的刷新恢复流程建立测试公寓会话，账号资料本身不授予经营权限。 */
export async function mockApartment(
  page,
  permissions = ['*'],
  { name = '测试公寓', address = '测试路' } = {},
) {
  await page.addInitScript(() => {
    localStorage.setItem('apartmentEpoch', 'fixture');
    history.replaceState(
      { idx: 0, epoch: 'fixture', apartmentId: 'fixture' },
      '',
    );
  });
  const authorization = {
    membershipId: 'member',
    roleId: 'role',
    role: '测试岗位',
    isOwner: false,
    permissions,
  };
  await page.route('**/staff/apartment-admin/authorization', (route) =>
    route.fulfill({ json: { data: authorization } }),
  );
  await page.route('**/staff/auth/apartment-session', (route) =>
    route.fulfill({
      json: {
        data: {
          apartmentId: 'fixture',
          apartmentToken: 'business',
          ...authorization,
          name,
          address,
        },
      },
    }),
  );
}
