import assert from 'node:assert/strict';
import { scenario, enableVisits } from './session.mjs';

await scenario(async (client) => {
  const d = await client(375);
  const { dialog, go, press, field } = d;
  const requests = [];
  d.page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/auth/visits'))
      requests.push(request.method());
  });
  await d.login(process.env.TEST_ACCOUNT, 'e2e-pass-123456');
  await d.click('全部公寓');
  await press('仅甲栋');
  await dialog.waitFor({ state: 'hidden' });
  await go('/leases?view=archive');
  await d.click('全部办理记录');
  await d.text('预订与定金').waitFor();
  assert.equal(await d.text('带看').count(), 0);
  await go('/all');
  assert.equal(await d.text('预约带看').count(), 0);
  for (const path of ['/recruit?view=visit', '/recruit?view=visits']) {
    await go(path);
    await d.page.waitForURL('**/rooms?filter=available');
    await d.page
      .getByRole('button', { name: /^101.*空置/ })
      .first()
      .waitFor();
    assert.equal(await d.text('可带看').count(), 0);
    assert.equal(await d.text('预约带看').count(), 0);
    assert.equal(await dialog.count(), 0);
    assert.equal(await d.text('直接签约').count(), 0);
    assert.equal(await d.text('新增预订').count(), 0);
    assert.equal(await d.text('预订').count(), 0);
    assert.equal(await d.page.getByPlaceholder('搜房号').count(), 0);
    await d.check();
  }
  const filters = () =>
    d.page
      .getByRole('button', { name: /^筛选(?: \d+)?$/ })
      .first()
      .click();
  const matrix = d.page.locator('[data-room-cell]');
  await d.page.getByLabel('速览', { exact: true }).click();
  await filters();
  await press('1室');
  await press('查看 1 间房');
  await d.page
    .getByText(/匹配 1 间/)
    .first()
    .waitFor();
  assert(await matrix.filter({ hasText: '101' }).isDisabled());
  assert(await matrix.filter({ hasText: '102' }).isEnabled());
  await filters();
  await press('2室');
  await press('查看 3 间房');
  await filters();
  await press('重置');
  await press('查看 3 间房');
  assert.equal(await matrix.count(), 3);
  assert.equal(await d.text('清除条件').count(), 0);
  for (const action of ['新增预订', '直接签约']) {
    await d.click('101');
    await press(action);
    await field('name').waitFor();
    assert.match(await dialog.innerText(), /101/);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  }
  await go('/recruit?view=reserve');
  await dialog.getByPlaceholder('搜房号').waitFor();
  await d.text('101', dialog).waitFor();
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await go('/recruit?view=sign');
  await d.text('101', dialog).waitFor();
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  assert.deepEqual(requests, []);
  await enableVisits(d.page);
  await go('/recruit?view=visits');
  await d.text('暂无待跟进带看').waitFor();
  await d.click('直接签约');
  await d.text('101', dialog).waitFor();
  assert.equal(await d.text('201', dialog).count(), 0);
  await press('101');
  await field('name').waitFor();
  assert.equal(await field('name').inputValue(), '');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await d.text('暂无待跟进带看').waitFor();
  await go('/recruit?view=visit');
  await field('region').waitFor();
  assert.equal(await dialog.getByText(/预约公寓/).count(), 0);
  assert.equal(await d.text('101', dialog).count(), 0);
  await d.fill({
    name: '意向租客',
    phone: '13900004003',
    region: '验收路',
    layout: '2室',
    minRent: '1800',
    maxRent: '1950',
  });
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await d.click('取消');
  assert.equal(await field('name').inputValue(), '意向租客');
  assert.equal(await field('phone').inputValue(), '13900004003');
  assert.equal(await field('maxRent').inputValue(), '1950');
  await d.check();
  await press('保存预约');
  await dialog.waitFor({ state: 'hidden' });
  await go('/recruit?view=visits');
  await d.click('意向租客');
  await press('匹配房间');
  await dialog.getByText(/ · 101$/).waitFor();
  assert.equal(await dialog.getByText(/ · (102|103)$/).count(), 0);
  await d.check();
  await press('乙栋 · 201');
  await d.text('新增预订', dialog).waitFor();
  assert.equal(await d.text('安排带看', dialog).count(), 0);
  await press('新增预订');
  assert.equal(await field('phone').inputValue(), '13900004003');
  assert.match(await dialog.innerText(), /乙栋/);
  await press('核对预订');
  await press('确认预订');
  await dialog.waitFor({ state: 'hidden' });
  await d.text('暂无待跟进带看').waitFor();
  await go('/');
  await d.text('仅甲栋').waitFor();
  await d.check();
  await d.click('仅甲栋');
  await press('全部公寓');
  await dialog.waitFor({ state: 'hidden' });
  await d.click('查看任务');
  await press('意向签约');
  await d.page.waitForURL('**/rooms?filter=reserved');
  await d.page
    .getByRole('button', { name: /201.*已预订/ })
    .first()
    .waitFor();
  await d.page.unroute('**/recruit*');
  await go('/recruit');
  await d.page.waitForURL('**/rooms?filter=available');
  await d.page.getByLabel('速览', { exact: true }).click();
  const booked = matrix.filter({ hasText: '201' });
  const available = matrix.filter({ hasText: '101' });
  await booked.waitFor();
  assert.equal(await booked.getAttribute('aria-label'), '201 已预订');
  assert(await booked.isDisabled());
  assert(await available.isEnabled());
  const background = (card) =>
    card.evaluate((element) => getComputedStyle(element).backgroundColor);
  const foreground = (card) =>
    card.evaluate((element) => getComputedStyle(element).color);
  const availableColor = await background(available);
  await available.click();
  await d.text('新增预订', dialog).waitFor();
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await background(available), availableColor);
  assert.equal(await available.getAttribute('aria-pressed'), null);
  assert.equal(await d.page.getByText(/^已选 ·/).count(), 0);
  await filters();
  await press('重置');
  await press('查看 4 间房');
  await booked.waitFor();
  assert(await booked.isEnabled());
  assert.notEqual(await background(booked), availableColor);
  assert.notEqual(await foreground(booked), await foreground(available));
  for (const width of [375, 1366, 320]) {
    await d.page.setViewportSize({ width, height: 844 });
    const sizes = await matrix.evaluateAll((cards) =>
      cards.map((card) => ({
        width: card.offsetWidth,
        height: card.offsetHeight,
        overflow: card.scrollHeight > card.clientHeight,
      })),
    );
    assert.equal(sizes.length, 4);
    for (const size of sizes) {
      assert(size.height > 0 && size.width > 0);
      assert.equal(size.height, sizes[0].height);
      assert.equal(size.overflow, false);
    }
    await d.check();
  }
  await d.page.setViewportSize({ width: 375, height: 844 });
  let pickerRoomNumberSize;
  for (const view of ['reserve', 'sign']) {
    await go('/recruit?view=' + view);
    await d.text('101', dialog).waitFor();
    assert.equal(await d.text('201', dialog).count(), 0);
    const first = dialog.getByRole('button', { name: /^101.*可出租/ });
    const number = await first
      .getByText('101', { exact: true })
      .evaluate((n) => ({
        size: parseFloat(getComputedStyle(n).fontSize),
        align: getComputedStyle(n).textAlign,
      }));
    pickerRoomNumberSize = number.size;
    assert.equal(number.align, 'left');
    assert(
      (await first
        .locator('b')
        .evaluate((n) => parseFloat(getComputedStyle(n).fontSize))) >
        number.size,
    );
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  }
  await go('/recruit?view=bookings');
  await d.page.waitForURL('**/rooms?filter=reserved');
  await d.page.getByLabel('列表', { exact: true }).click();
  await d.page
    .getByText(/匹配 1 间/)
    .first()
    .waitFor();
  assert.equal(
    await d.page.getByRole('button', { name: /^101.*空置/ }).count(),
    0,
  );
  await d.page
    .getByRole('button', { name: /201.*已预订/ })
    .first()
    .click();
  await d.text('办理签约', dialog).waitFor();
  await press('预订详情');
  await d.text('意向租客', dialog).waitFor();
  await d.check();
  await go('/rooms');
  await booked.waitFor();
  assert.equal(await booked.getAttribute('aria-label'), '201 已预订');
  assert.notEqual(await background(booked), availableColor);
  const roomNumber = await booked
    .getByText('201', { exact: true })
    .evaluate((number) => ({
      size: parseFloat(getComputedStyle(number).fontSize),
      centered: getComputedStyle(number.parentElement).alignItems === 'center',
    }));
  assert(roomNumber.centered && roomNumber.size > pickerRoomNumberSize);
  await d.check();
});
