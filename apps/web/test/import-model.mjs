import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 830 } });
    const user = {
      initialized: true,
      id: 'test',
      username: '合成账号',
    };
    await page.addInitScript((u) => {
      localStorage.setItem('token', 'mock');
      localStorage.setItem('user', JSON.stringify(u));
    }, user);
    const catalogs = [];
    const events = [];
    const settings = { enabled: false, models: [] };
    page.setDefaultTimeout(4500);
    page.on('pageerror', (e) => console.error(e.message));
    await page.route('**/*', (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path.startsWith('/api/')) {
        let data = path.endsWith('/auth/access')
          ? { grants: ['model', 'modelEdit', 'modelProbe'] }
          : user;
        if (path.includes('/imports/model')) {
          data = settings;
          if (req.method() !== 'GET') {
            const input = req.postDataJSON() ?? {};
            if (path.endsWith('/catalog')) {
              catalogs.push(input);
              if (input.apiKey === 'catalog-failure')
                return route.fulfill({
                  status: 400,
                  json: { message: '目录暂不可用' },
                });
              if (input.apiKey === 'empty-then-refresh') {
                const models =
                  catalogs.filter((c) => c.apiKey === input.apiKey).length === 1
                    ? []
                    : Array.from({ length: 30 }, (_, i) => ({
                        id: 'model-' + i,
                      }));
                return route.fulfill({ json: { data: { models } } });
              }
              const model = new URL(input.url).hostname + '-alternative';
              return route.fulfill({
                json: {
                  data: {
                    models: [
                      {
                        id: model,
                        contextWindow: 262144,
                        maxOutputTokens: 98304,
                      },
                      { id: 'example-model' },
                    ],
                  },
                },
              });
            }
            if (input.apiKey === 'test-failure')
              return route.fulfill({
                status: 400,
                json: { message: '模型接口返回 HTTP 401，鉴权失败' },
              });
            events.push(input);
            if (path.endsWith('probe')) data = { success: true };
            else if (path.endsWith('/enabled'))
              settings.enabled = input.enabled;
            else if (path.endsWith('/default')) {
              for (const row of settings.models)
                row.isDefault = row.id === Number(path.split('/').at(-2));
              settings.models.sort(
                (a, b) => Number(b.isDefault) - Number(a.isDefault),
              );
            } else if (req.method() === 'DELETE') {
              settings.models = settings.models.filter(
                (row) => row.id !== Number(path.split('/').at(-1)),
              );
            } else {
              const { apiKey, ...options } = input;
              const existing = settings.models.find(
                (row) => row.id === input.id,
              );
              if (existing) Object.assign(existing, options);
              else
                settings.models.push({
                  ...options,
                  id: settings.models.length + 1,
                  isDefault: !settings.models.length,
                  hasKey: !!apiKey,
                });
            }
          }
        }
        return route.fulfill({ json: { data } });
      }
      const file = path.startsWith('/assets/') ? path : '/index.html';
      return route.fulfill({
        body: readFileSync(new URL('../dist' + file, import.meta.url)),
        contentType: file.endsWith('.js')
          ? 'text/javascript'
          : file.endsWith('.css')
            ? 'text/css'
            : 'text/html',
      });
    });
    await page.goto('http://fixture.test/platform/model');
    await page.getByText('新增模型', { exact: true }).click();
    const context = page.getByRole('spinbutton', {
      name: '上下文窗口（tokens）',
    });
    const output = page.getByRole('spinbutton', { name: '最大输出（tokens）' });
    const picker = page.getByRole('button', {
      name: '选择模型 ID',
      exact: true,
    });
    const confirm = page.getByRole('button', { name: '确定', exact: true });
    for (const [label, host, model] of [
      ['DeepSeek', 'api.deepseek.com', 'deepseek-flash'],
      ['OpenAI API', 'api.openai.com', 'gpt-5.4-mini'],
      ['MiniMax', 'api.minimax.cn', 'MiniMax-M3.1-Flash'],
      ['智谱 GLM', 'open.bigmodel.cn', 'glm-5.4'],
      ['小米 MiMo', 'api.xiaomimimo.com', 'mimo-v2.6-flash'],
    ]) {
      await page.getByText(label, { exact: true }).click();
      assert.equal(await page.locator('input[type=password]').inputValue(), '');
      if (label === 'DeepSeek') {
        const key = page.locator('input[type=password]');
        const test = page.getByText('测试连接', { exact: true });
        await test.click();
        await page.getByText('请输入 API Key', { exact: true }).waitFor();
        await key.fill('test-failure');
        await test.click();
        await page.getByText('鉴权失败', { exact: false }).waitFor();
        assert.equal(await key.inputValue(), 'test-failure');
      }
      await page.locator('input[type=password]').fill('key-' + host);
      assert.equal(
        await page.getByText('鉴权失败', { exact: false }).count(),
        0,
      );
      await picker.waitFor();
      assert.equal(await picker.innerText(), model);
      if (label === 'DeepSeek') {
        assert.equal(await context.inputValue(), '1048576');
        assert.equal(await output.inputValue(), '393216');
      }
      if (label === 'OpenAI API') {
        assert.equal(await context.inputValue(), '400000');
        assert.equal(await output.inputValue(), '128000');
      }
      await picker.click();
      assert.equal(catalogs.at(-1).apiKey, 'key-' + host);
      if (label === 'DeepSeek') {
        await page.getByRole('button', { name: '取消', exact: true }).click();
        await confirm.waitFor({ state: 'hidden' });
        assert.equal(await picker.innerText(), model);
        await picker.click();
      }
      await page.getByText(host + '-alternative', { exact: true }).waitFor();
      await confirm.click();
      await confirm.waitFor({ state: 'hidden' });
      assert.equal(await picker.innerText(), host + '-alternative');
      await page.getByText('测试连接', { exact: true }).click();
      await page.getByText('连接成功', { exact: false }).waitFor();
      const data = events.at(-1);
      assert.equal(data.model, host + '-alternative');
      assert.equal(data.enabled, undefined);
      assert.equal(new URL(data.url).hostname, host);
      assert.equal(data.apiKey, 'key-' + host);
      assert.equal(data.format, label === 'OpenAI API' ? 'responses' : 'chat');
      assert.equal(data.contextWindow, 262144);
      assert.equal(data.maxOutputTokens, 98304);
      await output.fill('4096');
      await page.getByText('恢复推荐值', { exact: true }).click();
      assert.equal(await output.inputValue(), '98304');
      assert.equal(data.requestTemplate, undefined);
    }
    await page.getByText('自定义', { exact: true }).click();
    await page.getByText('自定义 JSON', { exact: true }).click();
    await page
      .getByPlaceholder('https://…/v1/chat/completions')
      .fill('https://example.org/generate');
    await page
      .getByPlaceholder('填写服务商提供的模型名称')
      .fill('custom-model');
    await page.getByText('测试连接', { exact: true }).click();
    await page.getByText('连接成功', { exact: false }).waitFor();
    assert.equal(events.at(-1).format, 'custom');
    assert.ok(events.at(-1).requestTemplate.includes('{{prompt}}'));
    assert.equal(events.at(-1).keyHeader, 'Bearer');
    await page.getByPlaceholder('https://…/v1/chat/completions').fill('');
    events.length = 0;
    await page.getByText('Anthropic Messages', { exact: true }).click();
    await page.locator('input[type=password]').fill('synthetic-key');
    await page.getByText('测试连接', { exact: true }).click();
    await page.getByText('连接成功', { exact: false }).waitFor();
    await page.getByText('保存模型配置', { exact: true }).click();
    await page.getByText('密钥已加密保存', { exact: false }).waitFor();
    assert.equal(events.length, 2);
    assert.equal(events[0].format, 'anthropic');
    assert.equal(events[0].url, 'https://api.anthropic.com/v1/messages');
    assert.equal(events[1].apiKey, 'synthetic-key');
    await page.getByRole('switch').click();
    await page.locator('[role="switch"][aria-checked="true"]').waitFor();
    await page.getByText('＋ 新增模型', { exact: true }).click();
    await page.locator('input[type=password]').fill('empty-then-refresh');
    await page.getByText('暂无可选模型', { exact: false }).waitFor();
    await page.getByText('刷新列表', { exact: true }).click();
    await picker.click();
    await page.getByPlaceholder('搜索模型 ID').fill('MODEL-29');
    await page.getByText('model-29', { exact: true }).waitFor();
    await confirm.click();
    await confirm.waitFor({ state: 'hidden' });
    assert.equal(await picker.innerText(), 'model-29');
    await page.getByText('手动输入', { exact: true }).click();
    assert.equal(
      await page.getByPlaceholder('填写服务商提供的模型名称').inputValue(),
      'model-29',
    );
    await page.locator('input[type=password]').fill('catalog-failure');
    await page.getByText('目录暂不可用', { exact: false }).waitFor();
    await page
      .getByPlaceholder('填写服务商提供的模型名称')
      .fill('manual-model');
    assert.equal(await context.inputValue(), '65536');
    await context.fill('32768');
    await output.fill('3072');
    await page.locator('input[type=password]').fill('deepseek-test');
    await page.getByText('从列表选择', { exact: true }).waitFor();
    await page.getByText('保存模型配置', { exact: true }).click();
    const modelCard = page.getByRole('button', {
      name: /模型 DeepSeek .*manual-model/,
    });
    await modelCard.waitFor();
    assert.equal(await page.getByText('设为默认', { exact: true }).count(), 0);
    await modelCard.click();
    await page.getByText('设为默认', { exact: true }).click();
    await page
      .getByText('DeepSeek', { exact: true })
      .locator('..')
      .getByText('默认模型', { exact: true })
      .waitFor();
    await modelCard.click();
    await page.getByText('编辑', { exact: true }).first().click();
    assert.equal(await page.locator('input[type=password]').inputValue(), '');
    await picker.waitFor();
    await page.getByText('手动输入', { exact: true }).click();
    assert.equal(await context.inputValue(), '32768');
    assert.equal(await output.inputValue(), '3072');
    assert.equal(catalogs.at(-1).id, 2);
    assert.equal(catalogs.at(-1).apiKey, undefined);
    assert.equal(
      await page.getByPlaceholder('填写服务商提供的模型名称').inputValue(),
      'manual-model',
    );
    await page.getByPlaceholder('DeepSeek', { exact: true }).fill('默认服务');
    await page.getByText('保存模型配置', { exact: true }).click();
    await page.getByText('默认服务', { exact: true }).waitFor();
    await page
      .getByRole('button', { name: /^模型 .* 的操作$/ })
      .last()
      .click();
    await page.getByText('删除', { exact: true }).last().click();
    await page.getByText('删除模型配置？').waitFor();
    await page.getByText('删除', { exact: true }).last().click();
    await page.getByText('模型配置 · 1', { exact: true }).waitFor();
    assert.equal(settings.models[0].name, '默认服务');
    assert.equal(settings.enabled, true);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log('model settings', width, 'passed');
    await page.close();
  }
} finally {
  await browser.close();
}
