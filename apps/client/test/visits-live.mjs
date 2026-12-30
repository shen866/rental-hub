import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

await scenario(async (client) => {
  const d = await client(375);
  const { dialog, go, press, field } = d;
  await d.login(process.env.TEST_ACCOUNT, 'e2e-pass-123456');
  await d.click('全部公寓');
  await press('仅甲栋');
  await dialog.waitFor({ state: 'hidden' });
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
});
