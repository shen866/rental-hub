import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenario } from './session.mjs';

async function checkAssistantHeaders(page) {
  const assistant = page.getByRole('link', { name: '小栖AI' });
  for (const path of ['/', '/bills', '/recruit', '/rooms', '/leases']) {
    await page.goto(path);
    await assistant.waitFor();
    const source = page.url();
    const fits = await assistant.evaluate((link) => {
      const header = link.closest('header');
      return header.scrollWidth <= header.clientWidth + 1;
    });
    assert.ok(fits, '页头横向溢出 ' + path);
    await assistant.click();
    await page.waitForURL('**/assistant');
    await page.getByRole('button', { name: '新建会话' }).waitFor();
    assert.equal(await assistant.count(), 0);
    await page.getByRole('button', { name: '‹ 返回' }).click();
    await page.waitForURL(source);
    await assistant.waitFor();
  }
}

await scenario(async (client) => {
  const { page, dialog, go, fill, press, field, idle, check } =
    await client(1366);
  await page.addInitScript(
    (token) => localStorage.setItem('token', token),
    process.env.TEST_TOKEN,
  );
  await go('/system/model');
  await dialog.getByText('智能助手').waitFor();
  await dialog.getByRole('heading', { name: 'AI 功能配置' }).waitFor();
  await dialog.getByRole('heading', { name: '模型配置' }).waitFor();
  await press('服务商与模型');
  await page.waitForURL('**/admin/services/ai/models');
  await page.getByRole('button', { name: '编辑服务商' }).click();
  await fill({ apiKey: 'secret-value' });
  await press('保存服务商');
  await press('取消');
  assert.equal(await field('apiKey').inputValue(), 'secret-value');
  await press('保存服务商');
  await press('确认执行');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByText('保存服务商成功').waitFor();
  await page.getByRole('button', { name: '关闭提示' }).click();
  assert.equal(await page.getByRole('button', { name: '模型管理' }).count(), 0);
  const provider = page.getByRole('article').filter({ hasText: 'fixture' });
  await provider.getByText('添加模型', { exact: true }).waitFor();
  await provider.getByText('编辑模型', { exact: true }).click();
  await dialog.getByText('fixture', { exact: true }).waitFor();
  await fill({ name: '测试模型草稿' });
  await press('测试连接');
  await press('确认执行');
  await page.getByText('测试连接成功').waitFor();
  await page.getByRole('button', { name: '关闭提示' }).click();
  assert.equal(await field('name').inputValue(), '测试模型草稿');
  await press('保存模型');
  await page.getByText('保存模型成功').waitFor();
  await page.getByRole('button', { name: '关闭提示' }).click();
  await idle();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.waitForURL('**/admin/services/ai');
  await press('智能助手');
  await dialog.getByText('助手模型').waitFor();
  await page.getByRole('switch', { name: '启用 AI 辅助' }).click();
  assert.equal(
    await dialog.getByText('保存助手设置', { exact: true }).count(),
    0,
  );
  await press('确认执行');
  await page.getByText('保存助手设置成功').waitFor();
  await page.getByRole('button', { name: '关闭提示' }).click();
  await page.keyboard.press('Escape');
  await press('智能导入');
  await page.getByRole('switch', { name: '启用 AI 辅助' }).click();
  assert.equal(
    await dialog.getByText('保存导入设置', { exact: true }).count(),
    0,
  );
  await press('确认执行');
  await page.getByText('保存导入设置成功').waitFor({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: /智能导入.*已启用/ }).waitFor();
  await press('智能导入');
  assert.equal(
    await page
      .getByRole('switch', { name: '启用 AI 辅助' })
      .getAttribute('aria-checked'),
    'true',
  );
  await page.reload();
  await press('智能导入');
  assert.equal(
    await page
      .getByRole('switch', { name: '启用 AI 辅助' })
      .getAttribute('aria-checked'),
    'true',
  );
  await go('/assistant');
  await page.getByText('查空房', { exact: true }).waitFor();
  await field('q').fill('帮我看看有多少间房还没租出去');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await page.getByText(/已核对空房情况.*空置.*间/s).waitFor();
  await page.getByText(/AI 生成.*空房/).waitFor();
  const result = page.getByRole('article').filter({ hasText: '空置' });
  await result.getByText(/覆盖 .*栋/).waitFor();
  await result.getByRole('button', { name: '查看空房' }).waitFor();
  const sendQuestion = async (question) => {
    await field('q').fill(question);
    const request = page.waitForRequest((r) =>
      r.url().endsWith('/workspace/ask'),
    );
    await page.getByRole('button', { name: '发送', exact: true }).click();
    return (await request).postDataJSON();
  };
  const next = await sendQuestion('再查一次');
  assert.deepEqual(next.context, [{ tools: ['vacancy'] }]);
  await result.nth(1).waitFor();
  await page.getByRole('button', { name: '新建会话' }).click();
  assert.equal(await result.count(), 0);
  const fresh = await sendQuestion('查空房');
  assert.equal(fresh.context, undefined);
  await result.first().waitFor();
  await page.getByRole('button', { name: '历史', exact: true }).click();
  await dialog.getByRole('button', { name: /空房.*2 轮/ }).click();
  await result.nth(1).waitFor();
  const resumed = await sendQuestion('现在呢');
  assert.deepEqual(resumed.context, [
    { tools: ['vacancy'] },
    { tools: ['vacancy'] },
  ]);
  await result.nth(2).waitFor();
  const snapshot = await result.allTextContents();
  await page.reload();
  await result.nth(2).waitFor();
  assert.deepEqual(await result.allTextContents(), snapshot);
  assert.equal(await page.getByText('重新查询', { exact: true }).count(), 0);
  await page
    .locator('div')
    .filter({ hasText: /^空房$/ })
    .waitFor();
  assert.equal(await page.getByText('帮我看看有多少间房还没租出去').count(), 0);
  const other = await client(390);
  await other.page.addInitScript(
    (token) => localStorage.setItem('token', token),
    process.env.TEST_TOKEN,
  );
  await other.go('/assistant');
  const restored = other.page.getByRole('article').filter({ hasText: '空置' });
  await restored.nth(2).waitFor();
  assert.deepEqual(await restored.allTextContents(), snapshot);
  await other.text('现在呢').waitFor();
  await page.getByRole('button', { name: '历史', exact: true }).click();
  await dialog.getByRole('button', { name: /重命名会话 空房/ }).click();
  await field('title').fill('   ');
  assert.equal(
    await dialog.getByRole('button', { name: '保存' }).isDisabled(),
    true,
  );
  await field('title').fill('  空房跟进  ');
  await press('保存');
  await dialog.getByText('空房跟进', { exact: true }).waitFor();
  await other.page.getByRole('button', { name: '历史', exact: true }).click();
  await other.dialog.getByText('空房跟进', { exact: true }).waitFor();
  const removeOther = other.page.getByRole('button', {
    name: '删除会话 查空房',
  });
  let deletes = 0;
  other.page.on('request', (req) => {
    if (req.url().endsWith('/assistant-history/delete')) deletes++;
  });
  await removeOther.click();
  await other.dialog.getByText(/「查空房」.*1 轮.*无法恢复/).waitFor();
  await other.press('取消');
  await removeOther.waitFor();
  assert.equal(deletes, 0);
  await removeOther.click();
  await other.press('确认删除');
  await removeOther.waitFor({ state: 'detached' });
  await other.dialog.getByText('空房跟进', { exact: true }).waitFor();
  assert.equal(deletes, 1);
  assert.equal(await removeOther.count(), 0);
  await other.check();
  await other.page.keyboard.press('Escape');
  assert.deepEqual(await restored.allTextContents(), snapshot);
  await other.page.route('**/workspace/summary', (route) =>
    route.fulfill({ status: 400, json: { message: '实时摘要暂不可用' } }),
  );
  await other.page.reload();
  await restored.nth(2).waitFor();
  await other.page
    .getByRole('status')
    .filter({ hasText: '实时摘要暂不可用，以下为已保存的历史记录' })
    .waitFor();
  assert.equal(await restored.getByRole('button').count(), 0);
  await other.check();
  await other.page.unroute('**/workspace/summary');
  await checkAssistantHeaders(other.page);
  await other.page.close();
  await dialog.getByRole('button', { name: '删除会话 空房跟进' }).click();
  await dialog.getByText(/「空房跟进」.*3 轮/).waitFor();
  await press('确认删除');
  await dialog.getByText('暂无历史').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await result.count(), 0);
  await page.reload();
  await page.getByRole('button', { name: '历史', exact: true }).click();
  await dialog.getByText('暂无历史').waitFor();
  await page.keyboard.press('Escape');
  await sendQuestion('张三 301 收款 138-0000-0000');
  await page.getByText(/本次提问未发送给外部模型/).waitFor();
  await page.getByRole('button', { name: /查看账单/ }).waitFor();
  await page.reload();
  await page.getByText('查看账单', { exact: true }).waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(), /张三|138-0000/);
  await checkAssistantHeaders(page);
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
    await dialog.getByText('确认当前解析方案').waitFor({ state: 'hidden' });
    await idle();
  }
  await dialog
    .getByText(/大模型建议/)
    .first()
    .waitFor();
  await dialog.getByText('保密表名', { exact: true }).waitFor();
  await dialog
    .getByText(/G2 · .*13900000001/)
    .filter({ visible: true })
    .first()
    .waitFor();
  const fields = dialog.getByRole('button', { name: '确认字段', exact: true });
  await idle();
  await fields.nth(2).waitFor();
  assert.equal(await fields.count(), 3);
  for (let remaining = 3; remaining > 0; remaining--) {
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'PUT' && r.url().includes('/review'),
    );
    await fields.first().click();
    assert.equal((await saved).status(), 200);
    await fields.nth(remaining - 1).waitFor({ state: 'hidden' });
    await idle();
  }
  assert(await dialog.getByRole('button', { name: '确认迁入' }).isDisabled());
  await press('确认以上关联');
  await dialog.getByText('撤销关联确认').waitFor();
  const confirmations = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/confirm'))
      confirmations.push(r.url());
  });
  await press('确认迁入');
  await dialog.getByText(/历史收付将写入经营记录/).waitFor();
  await page.keyboard.press('Escape');
  await dialog.getByText(/历史收付将写入经营记录/).waitFor({ state: 'hidden' });
  await press('刷新批次结果');
  await idle();
  await dialog.getByText('撤销关联确认').waitFor();
  assert.deepEqual(confirmations, []);
  await new Promise((resolve, reject) => {
    process.once('message', (ok) =>
      ok ? resolve() : reject(Error('取消后存在正式业务数据')),
    );
    process.send('cancelled');
  });
  await press('确认迁入');
  await dialog.getByRole('button', { name: '确认迁入' }).click();
  await dialog.getByText(/已迁入 ·/).waitFor();
  assert.equal(confirmations.length, 1);
  await check();
});
