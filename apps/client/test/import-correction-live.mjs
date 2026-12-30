import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenario } from './session.mjs';

await scenario(async (client) => {
  const { page, dialog, go, press, field, idle, check } = await client(390);
  await page.addInitScript(
    (token) => localStorage.setItem('token', token),
    process.env.TEST_TOKEN,
  );
  await go('/imports');
  await press('错行验收');
  await field('file').setInputFiles({
    name: 'correction.xlsx',
    mimeType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: readFileSync(0),
  });
  await press('上传并识别');
  await idle();
  const confirm = dialog.getByRole('button', { name: '确认迁入', exact: true });
  assert(await confirm.isDisabled());
  await dialog
    .getByRole('button', { name: /公寓.*第 \d+ 行/ })
    .first()
    .click();
  assert.equal(await field('rentAmount').inputValue(), '-500');
  await field('rentAmount').fill('5000');
  await press('保存并校验');
  await idle();
  await press('刷新批次结果');
  await idle();
  await dialog
    .locator('summary')
    .filter({ hasText: /公寓.*1 行/ })
    .click();
  await dialog
    .locator('summary')
    .filter({ hasText: /第 \d+ 行 · 错行验收/ })
    .click();
  await dialog
    .getByText(/租金.*5000/)
    .filter({ visible: true })
    .first()
    .waitFor();
  const confirmations = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/confirm'))
      confirmations.push(r.url());
  });
  await confirm.click();
  await dialog.getByText(/历史收付将写入经营记录/).waitFor();
  await page.keyboard.press('Escape');
  await dialog.getByText(/历史收付将写入经营记录/).waitFor({ state: 'hidden' });
  await idle();
  assert.deepEqual(confirmations, []);
  await check();
});
