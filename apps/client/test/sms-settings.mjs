import assert from 'node:assert/strict';
import { scenario } from './session.mjs';

await scenario(
  async (client) => {
    for (const width of [320, 390, 1440]) {
      const { page, go, dialog, press, field, check } = await client(width);
      await page.emulateMedia({
        colorScheme: width === 320 ? 'dark' : 'light',
      });
      const writes = [];
      const reads = [];
      const preset = {
        method: 'GET',
        header: '',
        url: 'https://push.spug.cc/sms/{secret}',
        params: JSON.stringify({
          to: '{phone}',
          code: '{code}',
          number: '{minutes}',
        }),
        successPath: 'code',
        successValue: '200',
      };
      const settings = {
        revision: 0,
        currentId: 'initial',
        enabled: true,
        channels: [
          {
            ...preset,
            id: 'initial',
            name: '登录验证码',
            hasSecret: true,
            fromEnvironment: false,
          },
        ],
      };
      await page.route('**/api/**', (r) => {
        const path = new URL(r.request().url()).pathname.split('/').pop();
        if (r.request().method() !== 'GET') {
          const body = r.request().postDataJSON();
          if (path === 'credential') {
            assert.equal('provider' in body, false);
            reads.push(body);
            return r.fulfill({
              json: {
                data: {
                  credential:
                    body.channelId === 'initial' ? 'demo_template' : 'demo-key',
                },
              },
            });
          }
          writes.push({ path, body });
          if (path === 'sms') {
            const { secret, ...options } = body;
            if (!settings.currentId) settings.currentId = 'second';
            settings.channels.push({
              ...options,
              id: 'second',
              hasSecret: !!secret,
              fromEnvironment: false,
            });
            settings.revision++;
          }
          if (path === 'current') {
            settings.currentId = body.channelId;
            settings.enabled = body.enabled;
            settings.revision++;
          }
          return r.fulfill({ json: { data: { success: true } } });
        }
        const data = {
          status: { initialized: true, setupRequired: false },
          access: {
            id: 'demo',
            username: '演示账号',
            grants: ['admin'],
            roleNames: [],
          },
          sms: settings,
          ready: { status: 'ok' },
          overview: { users: 3, apartments: 5, rooms: 120 },
        };
        return r.fulfill({ json: { data: data[path] ?? [] } });
      });
      await go('/login');
      await page.evaluate(() => localStorage.setItem('token', 'test'));
      await go('/system/sms');
      const toggle = page.getByRole('switch', { name: '启用短信' });
      assert.equal(await toggle.getAttribute('aria-checked'), 'true');
      await check();
      await toggle.click();
      await press('取消');
      assert.equal(await toggle.getAttribute('aria-checked'), 'true');
      assert.equal(writes.length, 0);
      await toggle.click();
      await press('确认执行');
      await dialog.getByText(/短信已停用/).waitFor();
      assert.equal(writes.shift().path, 'current');
      await press('编辑配置');
      assert.equal(await toggle.getAttribute('aria-checked'), 'false');
      assert.equal(writes.length, 0);
      const eye = (name) =>
        page.getByRole('button', { name, exact: true }).click();
      assert.deepEqual(reads, []);
      await eye('显示模板编码');
      await page.getByRole('button', { name: '隐藏模板编码' }).waitFor();
      assert.equal(
        await page.getByLabel('模板编码', { exact: true }).inputValue(),
        'demo_template',
      );
      await eye('隐藏模板编码');
      assert.equal(await field('secret').inputValue(), '');
      await page.keyboard.press('Escape');
      await press('新建通道');
      await field('name').fill('通知备用');
      await press('选择预设');
      const sites = [
        'https://push.spug.cc/',
        'https://www.yunpian.com/',
        'https://www.juhe.cn/',
        'https://www.mysubmail.com/',
      ];
      const links = dialog.getByRole('link');
      await links.first().waitFor();
      assert.deepEqual(
        await links.evaluateAll((nodes) => nodes.map((a) => a.href)),
        sites,
      );
      assert.equal(await dialog.getByText(/API Key|模板 ID|AppKey/).count(), 0);
      await page
        .context()
        .route(sites[0], (r) =>
          r.fulfill({
            contentType: 'text/html',
            body: '<title>Mock site</title>',
          }),
        );
      const [site] = await Promise.all([
        page.waitForEvent('popup'),
        links.first().click(),
      ]);
      await site.waitForLoadState();
      assert.equal(site.url(), sites[0]);
      assert.equal(await site.evaluate(() => window.opener === null), true);
      await site.close();
      assert.equal(await links.count(), 4);
      await page.keyboard.press('Escape');
      assert.equal(await field('name').inputValue(), '通知备用');
      const choosePreset = async (name) => {
        await press('选择预设');
        await press(name);
      };
      await choosePreset('Spug');
      assert.equal(await field('name').inputValue(), '通知备用');
      assert.equal(await field('url').inputValue(), preset.url);
      assert.equal(await field('params').count(), 0);
      assert.equal(await field('param-0').inputValue(), 'to');
      assert.equal(await field('param-2').inputValue(), 'number');
      await dialog.locator('[data-note]').getByText('Spug 参数说明').waitFor();
      await press('添加参数');
      await field('param-3').fill('code');
      await dialog.getByText('参数名不能重复。').waitFor();
      assert.equal(
        await dialog.getByRole('button', { name: '保存通道' }).isDisabled(),
        true,
      );
      await field('param-3').fill('extra');
      await page.getByLabel('自定义内容 4').fill('有效期 {minutes} 分钟');
      await eye('删除参数 4');
      await eye('参数取值 2，验证码');
      await page.getByRole('option', { name: '密钥', exact: true }).click();
      await dialog.getByText('请求参数需要包含手机号和验证码。').waitFor();
      await eye('参数取值 2，密钥');
      await page.getByRole('option', { name: '验证码', exact: true }).click();
      assert.equal(await field('successValue').inputValue(), '200');
      assert.equal(
        await dialog
          .getByRole('button', { name: 'GET', exact: true })
          .getAttribute('aria-pressed'),
        'true',
      );
      await field('successValue').fill('201');
      assert.equal(await field('successValue').inputValue(), '201');
      await field('secret').fill('demo-code');
      assert.equal(await field('secret').inputValue(), 'demo-code');
      await eye('显示模板编码');
      assert.equal(await field('secret').getAttribute('type'), 'text');
      assert.deepEqual(reads, [{ channelId: 'initial', revision: 1 }]);
      await choosePreset('不使用预设');
      assert.equal(
        await page.getByLabel('模板编码', { exact: true }).count(),
        0,
      );
      await field('url').fill('https://example.com/send');
      await field('header').fill('X-Api-Key');
      await field('secret').fill('demo-key');
      await press('FORM');
      await press('添加参数');
      await field('param-2').fill('message');
      await page.getByLabel('自定义内容 3').fill('您的验证码是 {code}');
      await choosePreset('Spug');
      assert.equal(await field('secret').inputValue(), '');
      assert.equal(await field('successValue').inputValue(), '200');
      await choosePreset('不使用预设');
      assert.equal(await field('url').inputValue(), 'https://example.com/send');
      assert.equal(await field('secret').inputValue(), 'demo-key');
      await press('保存通道');
      await dialog.getByText('备用通道', { exact: true }).waitFor();
      assert.equal(settings.currentId, 'initial');
      assert.equal(settings.enabled, false);
      assert.equal(writes.length, 1);
      assert.equal(writes[0].path, 'sms');
      assert.equal('provider' in writes[0].body, false);
      assert.equal(writes[0].body.method, 'FORM');
      assert.equal(writes[0].body.secret, 'demo-key');
      assert.deepEqual(JSON.parse(writes[0].body.params), {
        phone: '{phone}',
        code: '{code}',
        message: '您的验证码是 {code}',
      });
      assert.equal(await dialog.getByText(/预设/).count(), 0);
      await dialog.getByText('GET · push.spug.cc', { exact: true }).waitFor();
      await press('切换');
      await press('确认执行');
      await dialog
        .locator('article')
        .filter({ hasText: '当前通道' })
        .getByText('通知备用')
        .waitFor();
      assert.equal(settings.enabled, false);
      assert.equal(writes[1].body.channelId, 'second');
      await press('编辑配置');
      assert.equal(await field('secret').inputValue(), '');
      assert.equal(
        await page.getByLabel('自定义内容 3').inputValue(),
        '您的验证码是 {code}',
      );
      await eye('显示接口密钥');
      await page.getByRole('button', { name: '隐藏接口密钥' }).waitFor();
      assert.equal(
        await page.getByLabel('接口密钥', { exact: true }).inputValue(),
        'demo-key',
      );
      assert.deepEqual(reads, [
        { channelId: 'initial', revision: 1 },
        { channelId: 'second', revision: 3 },
      ]);
      await eye('隐藏接口密钥');
      await choosePreset('Spug');
      assert.equal(await field('name').inputValue(), '通知备用');
      assert.equal(await field('url').inputValue(), preset.url);
      assert.equal(await field('secret').inputValue(), '');
      await choosePreset('不使用预设');
      assert.equal(await field('url').inputValue(), 'https://example.com/send');
      assert.equal(await field('secret').inputValue(), '');
      await page.keyboard.press('Escape');
      await press('测试短信');
      await dialog.getByText(/使用「通知备用」/).waitFor();
      assert.equal(await page.locator('dialog[open]').count(), 2);

      await field('phone').fill('13900000000');
      await press('发送测试短信');
      await press('取消');
      assert.equal(writes.length, 2);
      assert.equal(await field('phone').inputValue(), '13900000000');
      await page.keyboard.press('Escape');
      await field('phone').waitFor({ state: 'hidden' });
      assert.equal(settings.currentId, 'second');
      await press('测试短信');
      assert.equal(await field('phone').inputValue(), '');
      await field('phone').fill('13900000000');
      await press('发送测试短信');
      await press('确认执行');
      await field('phone').waitFor({ state: 'hidden' });
      assert.deepEqual(writes[2], {
        path: 'test',
        body: { channelId: 'second', revision: 3, phone: '13900000000' },
      });
      assert.equal(settings.currentId, 'second');
      settings.channels = [];
      settings.currentId = '';
      settings.enabled = false;
      await go('/system/sms');
      assert.equal(await toggle.isDisabled(), true);
      await press('新建通道');
      await choosePreset('Spug');
      await field('name').fill('首条通道');
      await field('secret').fill('first_code');
      await field('successPath').fill('result.code');
      await press('FORM');
      await press('保存通道');
      await dialog.getByText('首条通道', { exact: true }).waitFor();
      assert.equal('provider' in writes.at(-1).body, false);
      assert.equal(writes.at(-1).body.secret, 'first_code');
      assert.equal(writes.at(-1).body.successPath, 'result.code');
      assert.equal(writes.at(-1).body.method, 'FORM');
      assert.equal(writes.at(-1).body.url, preset.url);
      assert.equal(writes.at(-1).body.params, preset.params);
      assert.equal(await toggle.getAttribute('aria-checked'), 'false');
      const message = '【演示】您的验证码是{code}，{minutes}分钟内有效。';
      for (const sample of [
        {
          title: '云片',
          url: 'https://sms.yunpian.com/v2/sms/single_send.json',
          method: 'FORM',
          path: 'code',
          value: '0',
          params: { apikey: '{secret}', mobile: '{phone}', text: message },
        },
        {
          title: '聚合数据',
          url: 'https://v.juhe.cn/sms/send',
          method: 'FORM',
          path: 'error_code',
          value: '0',
          params: {
            key: '{secret}',
            mobile: '{phone}',
            tpl_id: '12345',
            tpl_value: '#code#={code}',
          },
        },
        {
          title: 'SUBMAIL',
          url: 'https://api-v4.mysubmail.com/sms/send.json',
          method: 'JSON',
          path: 'status',
          value: 'success',
          params: {
            appid: 'demo-app',
            signature: '{secret}',
            to: '{phone}',
            content: message,
          },
        },
      ]) {
        settings.channels = [];
        settings.currentId = '';
        await go('/system/sms');
        await press('新建通道');
        await field('name').fill('验证通道');
        await choosePreset(sample.title);
        assert.equal(await field('url').inputValue(), sample.url);
        assert.equal(await field('secret').inputValue(), '');
        await field('secret').fill('demo-only');
        await dialog
          .getByText(sample.title + ' 参数说明', { exact: true })
          .waitFor();
        if (sample.title !== '聚合数据')
          assert.equal(
            await dialog.getByRole('button', { name: '保存通道' }).isDisabled(),
            true,
          );
        if (sample.title === 'SUBMAIL')
          await page.getByLabel('自定义内容 1').fill('demo-app');
        if (sample.title === '聚合数据')
          await page.getByLabel('自定义内容 3').fill('12345');
        else
          await page
            .getByLabel(
              sample.title === '云片' ? '自定义内容 3' : '自定义内容 4',
            )
            .fill(message);
        await press('保存通道');
        await dialog.getByText('验证通道', { exact: true }).waitFor();
        const saved = writes.at(-1).body;
        assert.equal(saved.method, sample.method);
        assert.equal(saved.successPath, sample.path);
        assert.equal(saved.successValue, sample.value);
        assert.equal(saved.secret, 'demo-only');
        assert.deepEqual(JSON.parse(saved.params), sample.params);
        assert.equal('provider' in saved || 'preset' in saved, false);
        await check();
      }
      await check();
    }
  },
  { offline: true },
);
