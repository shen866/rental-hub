import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenario } from './session.mjs';

await scenario(async (client) => {
  const { page, dialog, go, fill, press, field, idle, check } =
    await client(1366);
  await page.addInitScript(
    (token) => localStorage.setItem('token', token),
    process.env.TEST_TOKEN,
  );
  await go('/profile/model');
  await dialog
    .locator('summary')
    .filter({ hasText: 'fixture' })
    .first()
    .click();
  await fill({ apiKey: 'secret-value' });
  await field('probe').check();
  await press('测试连接');
  await press('确认执行');
  await page.getByText('测试连接成功').waitFor();
  await field('probe').uncheck();
  await fill({ apiKey: 'secret-value' });
  await press('保存模型');
  await idle();
  await press('开启智能导入');
  await page.getByText('智能导入 · 已开启').waitFor();
  await go('/imports');
  await press('合成公寓浏览器');
  await field('smart').check();
  await field('file').setInputFiles({
    name: 'fixture.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: readFileSync(0),
  });
  await press('上传并识别');
  await page.getByText('查看原表与复核').waitFor();
  await idle();
  if (await dialog.getByText('确认当前解析方案').count()) {
    await press('确认当前解析方案');
    await idle();
  }
  await dialog
    .getByText(/大模型建议/)
    .first()
    .waitFor();
  const fields = dialog.getByRole('button', { name: '确认字段', exact: true });
  await fields.nth(2).waitFor();
  for (let remaining = 3; remaining > 0; remaining--) {
    await fields.first().click();
    await fields.nth(remaining - 1).waitFor({ state: 'hidden' });
  }
  assert(await dialog.getByRole('button', { name: '确认迁入' }).isDisabled());
  await press('确认以上关联');
  await dialog.getByText('撤销关联确认').waitFor();
  await press('确认迁入');
  await dialog.getByRole('button', { name: '确认迁入' }).click();
  await dialog.getByText(/已迁入 ·/).waitFor();
  await check();
});
