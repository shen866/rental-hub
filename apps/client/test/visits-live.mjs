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
    await d.text('101').waitFor();
    assert.equal(await d.text('可带看').count(), 0);
    assert.equal(await d.text('预约带看').count(), 0);
    assert.equal(await dialog.count(), 0);
    assert.equal(await d.text('直接签约').count(), 0);
    assert.equal(await d.text('新增预订').count(), 0);
    assert.equal(await d.text('预订').count(), 0);
    assert.equal(await d.page.getByPlaceholder('搜房号').count(), 0);
    await d.page.getByRole('button', { name: '筛选户型，全部户型' }).waitFor();
    await d.check();
  }
  await d.click('全部户型');
  await d.page.getByRole('option', { name: '1室', exact: true }).click();
  await d.text('可出租 1 间').waitFor();
  await d.text('102').waitFor();
  assert.equal(await d.text('101').count(), 0);
  await d.click('筛选 1');
  await press('2室');
  await press('查看 3 间房');
  await d.click('已选 2 种户型');
  await d.page.getByRole('option', { name: '全部户型' }).click();
  await d.text('可出租 3 间').waitFor();
  assert.equal(await d.text('清空筛选').count(), 0);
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
  await go('/recruit');
  await d.click('预约带看');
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
  await d.page.unroute('**/recruit*');
  await go('/recruit');
  await d.text('已预订 1 间').waitFor();
  await d.text('可出租 3 间').waitFor();
  await d.text('201').waitFor();
  const booked = d.page.getByRole('button', { name: /201.*已预订/ });
  assert.doesNotMatch(await booked.innerText(), /已预订/);
  const background = (card) =>
    card.evaluate((element) => getComputedStyle(element).backgroundColor);
  const available = d.page.getByRole('button', { name: /101.*可出租/ });
  const bookedColor = await background(booked);
  assert.notEqual(bookedColor, await background(available));
  const foreground = (item) =>
    item.evaluate((element) => getComputedStyle(element).color);
  assert.equal(
    await foreground(available),
    await foreground(d.text('可出租 3 间')),
  );
  assert.equal(
    await foreground(booked),
    await foreground(d.text('已预订 1 间')),
  );
  const availableColor = await background(available);
  await available.click();
  await d.text('新增预订', dialog).waitFor();
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await background(available), availableColor);
  assert.equal(await available.getAttribute('aria-pressed'), null);
  assert.equal(await d.page.getByText(/^已选 ·/).count(), 0);
  const rentalNumber = await available
    .getByText('101', { exact: true })
    .evaluate((number) => ({
      size: parseFloat(getComputedStyle(number).fontSize),
      align: getComputedStyle(number).textAlign,
    }));
  assert.equal(rentalNumber.align, 'left');
  assert(
    (await available
      .locator('b')
      .evaluate((price) => parseFloat(getComputedStyle(price).fontSize))) >
      rentalNumber.size,
  );
  for (const width of [375, 1366, 320]) {
    await d.page.setViewportSize({ width, height: 844 });
    const sizes = await d.page
      .locator('[data-matrix-expanded] button')
      .evaluateAll((cards) =>
        cards.map((card) => ({
          width: card.offsetWidth,
          height: card.offsetHeight,
          overflow: card.scrollHeight > card.clientHeight,
        })),
      );
    assert.equal(sizes.length, 4);
    assert.equal(sizes[0].height, 56);
    for (const size of sizes) {
      assert.equal(size.height, sizes[0].height);
      assert(Math.abs(size.width - sizes[0].width) <= 1);
      assert.equal(size.overflow, false);
    }
    await d.check();
  }
  await d.page.setViewportSize({ width: 375, height: 844 });
  for (const view of ['reserve', 'sign']) {
    await go('/recruit?view=' + view);
    await d.text('101', dialog).waitFor();
    assert.equal(await d.text('201', dialog).count(), 0);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  }
  await d.click('筛选');
  await press('已预订');
  await press('查看 1 间房');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await d.text('101').count(), 0);
  await d.click('201');
  await d.text('办理签约', dialog).waitFor();
  await d.text('意向租客', dialog).waitFor();
  await d.check();
  await go('/rooms');
  const room = d.page
    .locator('[data-room-cell][data-tone="reserved"]')
    .filter({ hasText: '201' });
  await room.waitFor();
  assert.equal(await room.getAttribute('aria-label'), '201 已预订');
  assert.notEqual(await background(room), bookedColor);
  const roomNumber = await room
    .getByText('201', { exact: true })
    .evaluate((number) => ({
      size: parseFloat(getComputedStyle(number).fontSize),
      centered: getComputedStyle(number.parentElement).alignItems === 'center',
    }));
  assert(roomNumber.centered && roomNumber.size > rentalNumber.size);
  await d.check();
});
