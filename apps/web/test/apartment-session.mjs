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
  await page.route('**/staff/auth/apartment-session', (route) =>
    route.fulfill({
      json: {
        data: {
          apartmentId: 'fixture',
          apartmentToken: 'business',
          membershipId: 'member',
          name,
          address,
          role: '测试岗位',
          permissions,
        },
      },
    }),
  );
}
