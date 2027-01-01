import { AiServices1797638400038 } from '../src/database/migrations/1797638400038-AiServices';
import { ImportModelService } from '../src/modules/ai';
import { HistoryExcelParser } from '../src/modules/imports/parsers/history-excel.parser';
import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  switchToNewApartment,
} from './helpers';
import { migrationDatabase } from './postgres.setup';
import * as provider from '../src/modules/ai/services/provider';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { DataSource } from 'typeorm';
import { ImportModelProfiles1797638400005 } from '../src/database/migrations/1797638400005-ImportModelProfiles';
import type { BatchReviewDto } from '../src/modules/imports/dto/batch-review.dto';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';

describe('模型配置与智能导入', () => {
  let app: INestApplication;
  let browserApp: INestApplication | undefined;
  let owner: Awaited<ReturnType<typeof createUser>>;
  const base = '/api/v1/staff/imports/model';
  const batches = '/api/v1/staff/imports/migration/batches';
  let url: string;
  const calls: string[] = [];
  let stall = false;
  let browserTest = false;
  let reply = '{"ok":true}';
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString();
      calls.push(raw);
      if (stall) return;
      if (
        req.headers['x-goog-api-key'] === 'secret-value' &&
        raw.includes('"contents"')
      ) {
        res.end(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: reply }] } }],
          }),
        );
        return;
      }
      if (
        req.headers['x-api-key'] === 'secret-value' &&
        req.headers['anthropic-version']
      ) {
        res.end(JSON.stringify({ content: [{ type: 'text', text: reply }] }));
        return;
      }
      if (raw.includes('公寓经营只读助手') && browserTest) {
        const content = raw.includes('status')
          ? '{"answer":"已核对空房情况"}'
          : '{"tool":"vacancy"}';
        res.end(JSON.stringify({ choices: [{ message: { content } }] }));
        return;
      }
      if (raw.includes('候选布局') && browserTest)
        reply =
          '{"target":"apartments","layout":"row","mapping":[{"ref":"G1","key":"landlordPhone"}]}';
      if (req.headers.authorization !== 'Bearer secret-value') {
        res.writeHead(401);
        res.end();
        return;
      }
      if (raw.includes('"input"')) {
        res.end(
          JSON.stringify({
            output: [
              {
                type: 'message',
                content: [{ type: 'output_text', text: reply }],
              },
            ],
          }),
        );
        return;
      }
      res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }));
    });
  });
  const config = {
    model: 'fixture',
    format: 'chat',

    contextWindow: 16000,
    maxOutputTokens: 512,
    timeoutSeconds: 4,
    maxCalls: 1,
  };
  beforeAll(async () => {
    app = await createTestApp();
    owner = await createUser(app, 'owner');
    await app
      .get(DataSource)
      .query(
        `INSERT INTO platform_user_roles SELECT $1,id FROM platform_roles WHERE name='技术管理员'`,
        [owner.userId],
      );

    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    url =
      'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/model';
    process.env.IMPORT_LLM_PRIVATE_ENDPOINT = url;
  });
  afterAll(async () => {
    delete process.env.IMPORT_LLM_PRIVATE_ENDPOINT;
    server.close();
    await app?.close();
  });
  // 浏览器与接口测试共用临时库，但同一回环地址的请求不应共用限流窗口。
  async function browserOrigin() {
    browserApp ??= await createTestApp();
    return browserApp.getUrl();
  }
  afterEach(async () => {
    await browserApp?.close();
    browserApp = undefined;
  });
  beforeEach(async () => {
    calls.length = 0;
    browserTest = false;
    reply = '{"ok":true}';
    await app
      .get(DataSource)
      .query(
        'DELETE FROM ai_assistant_policy; DELETE FROM ai_import_policy; DELETE FROM import_model_settings; DELETE FROM ai_services',
      );
  });

  async function createProfile(): Promise<number> {
    const saved = await request(app.getHttpServer())
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url, apiKey: 'secret-value' })
      .expect(200);
    return saved.body.data.models[0].id;
  }

  it('迁移旧配置保留密文和导入限制，相同地址不合并', async () => {
    await (
      await migrationDatabase()
    ).transaction(async (m) => {
      await m.query(`CREATE SCHEMA ai_fixture; SET LOCAL search_path=ai_fixture;
 CREATE TABLE import_model_settings(id int PRIMARY KEY,options jsonb,sealed text,is_default boolean,enabled boolean);`);
      await m.query(
        'INSERT INTO import_model_settings VALUES (8,$1,$2,true,true),(9,$1,$3,false,false)',
        [{ ...config, url }, 'sealed-1', 'sealed-2'],
      );
      await new AiServices1797638400038().up(m.queryRunner!);
      expect(
        await m.query('SELECT id,sealed FROM ai_services ORDER BY id'),
      ).toEqual([
        { id: 8, sealed: 'sealed-1' },
        { id: 9, sealed: 'sealed-2' },
      ]);
      expect(
        await m.query(
          'SELECT enabled,timeout_seconds,max_calls FROM ai_import_policy',
        ),
      ).toEqual([{ enabled: true, timeout_seconds: 4, max_calls: 1 }]);
      expect(
        await m.query(
          'SELECT service_id,sealed FROM import_model_settings ORDER BY id',
        ),
      ).toEqual([
        { service_id: 8, sealed: null },
        { service_id: 9, sealed: null },
      ]);
      await m.query('DROP SCHEMA ai_fixture CASCADE');
    });
  });
  it('助手独立选择模型，按岗位执行工具和简报，拒绝越权及非法动作', async () => {
    enterFixture(app, owner.headers);
    const first = await createProfile();
    const req = request(app.getHttpServer());
    const put = (path: string, body: object) =>
      req
        .put(base + path)
        .auth(owner.token, { type: 'bearer' })
        .send(body);
    const second = (
      await put('', {
        ...config,
        url,
        apiKey: 'secret-value',
        model: 'second',
      }).expect(200)
    ).body.data.models.find((m: { id: number }) => m.id !== first).id;
    const member = await createMember(app, owner.headers, ['room:view']);
    const endpoint = '/api/v1/staff/auth/workspace/ask';
    const query = (extra: object = {}) =>
      req
        .post(endpoint)
        .auth(member.token, { type: 'bearer' })
        .send({ type: 'ALL', question: '今天怎么样', ...extra });
    expect((await query().expect(200)).body.data.answer).toBe('');
    const policy = { enabled: true, maxCalls: 3, timeoutSeconds: 10 };
    await req
      .put(base + '/assistant')
      .auth(member.token, { type: 'bearer' })
      .send(policy)
      .expect(403);
    await put('/policy', { ...policy, modelId: first }).expect(200);
    await put('/assistant', policy).expect(200);
    await put('/' + second + '/default', {}).expect(200);
    await query({
      type: 'APARTMENT',
      id: '00000000-0000-4000-8000-000000000001',
    }).expect(404);
    expect(calls).toHaveLength(0);
    reply = '{"skill":"briefing"}';
    const brief = await query().expect(200);
    expect(brief.body.data.sources).toEqual(['待收账款', '空房', '今日待办']);
    expect(brief.body.data.answer).toContain('空置');
    expect(brief.body.data.cards).toEqual([
      { id: 'receivables', name: '待收账款', status: 'unavailable' },
      expect.objectContaining({
        id: 'vacancy',
        status: 'ok',
        metrics: expect.any(Array),
      }),
      { id: 'today', name: '今日待办', status: 'unavailable' },
    ]);
    expect(calls).toHaveLength(2);
    expect(JSON.parse(calls[0]).model).toBe('second');
    const state = JSON.parse(
      JSON.parse(calls[1]).messages.at(-1).content.split('\n').at(-1),
    );
    expect(state.results).toEqual({
      receivables: { status: 'unavailable' },
      vacancy: { status: 'ok' },
      today: { status: 'unavailable' },
    });
    expect(state.question).toBe('经营简报');
    expect(calls[1]).not.toMatch(/可收账单|apartmentId|secret-value/);
    await put('/assistant', { ...policy, modelId: second }).expect(200);
    await put('/' + first + '/default', {}).expect(200);
    reply = '{"tool":"vacancy"}';
    const result = await query().expect(200);
    expect(result.body.data.sources).toEqual(['空房']);
    expect(JSON.parse(calls[2]).model).toBe('second');
    expect(await app.get(ImportModelService).active()).toMatchObject({
      model: 'fixture',
    });
    reply = '{"tool":"delete"}';
    expect((await query().expect(200)).body.data.sources).toEqual([]);
    reply = '{"answer":"空置 999 间"}';
    const beforePrivate = calls.length;
    expect(
      (await query({ question: '查空房 13800000000' }).expect(200)).body.data
        .answer,
    ).toBe('');
    await query({ question: '张三 301 赊欠房租 验证码 123456' }).expect(200);
    expect(calls).toHaveLength(beforePrivate);
    expect(calls.at(-1)).not.toContain('13800000000');
    const context = [{ tools: ['vacancy', 'receivables', 'unknownTool'] }];
    await query({ question: '那现在呢', context }).expect(200);
    const followUpPrompt = JSON.parse(calls.at(-1)!).messages.at(-1).content;
    expect(followUpPrompt).toContain('"previous":[["空房"]]');
    expect(followUpPrompt).not.toMatch(/unknownTool|receivables|13800000000/);
    await query({ context: Array(6).fill(context[0]) }).expect(400);
    await query({ context: [{ tools: ['不允许的文本'] }] }).expect(400);
    const removed = await req
      .delete(base + '/' + second)
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
    expect(removed.body.data.assistant.enabled).toBe(false);
    expect(removed.body.data.policy).toMatchObject({
      enabled: true,
      modelId: first,
    });
  });

  it('服务可共享，指定导入模型独立于默认模型，删除引用目标会停用', async () => {
    enterFixture(app, owner.headers);
    const req = request(app.getHttpServer());
    const other = await createMember(app, owner.headers, 'administrator');
    const data = {
      url,
      format: 'chat',
      name: '本地测试',
      apiKey: 'secret-value',
    };
    await req
      .put(base + '/services')
      .set(other.headers)
      .send(data)
      .expect(403);
    const put = (path: string, body: object) =>
      req
        .put(base + path)
        .auth(owner.token, { type: 'bearer' })
        .send(body);
    const saved = await put('/services', data).expect(200);
    expect(saved.text).not.toContain(data.apiKey);
    const serviceId = saved.body.data.services[0].id;
    const spec = {
      serviceId,
      model: 'one',
      contextWindow: 4096,
      maxOutputTokens: 512,
    };
    await req
      .put(base + '/models')
      .set(other.headers)
      .send(spec)
      .expect(403);
    await req
      .post(base + '/models/probe')
      .set(other.headers)
      .send(spec)
      .expect(403);
    await req
      .post(base + '/models/probe')
      .auth(owner.token, { type: 'bearer' })
      .send(spec)
      .expect(200);
    const first = (await put('/models', spec).expect(200)).body.data.models[0]
      .id;
    const second = (await put('/models', { ...spec, model: 'two' }).expect(200))
      .body.data.models[1].id;
    await req
      .delete(base + '/services/' + serviceId)
      .auth(owner.token, { type: 'bearer' })
      .expect(400);
    await put('/services', {
      id: serviceId,
      name: '改名',
      url: 'https://example.org/model',
      format: 'chat',
    }).expect(400);
    const policy = {
      enabled: true,
      modelId: first,
      timeoutSeconds: 12,
      maxCalls: 2,
    };
    await req
      .put(base + '/policy')
      .set(other.headers)
      .send(policy)
      .expect(403);
    await put('/policy', policy).expect(200);
    await put('/' + second + '/default', {}).expect(200);
    expect(await app.get(ImportModelService).active()).toMatchObject({
      model: 'one',
      maxCalls: 2,
      timeoutSeconds: 12,
    });
    const removed = await req
      .delete(base + '/' + first)
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
    expect(removed.body.data.policy).toEqual({
      enabled: false,
      timeoutSeconds: 12,
      maxCalls: 2,
    });
    expect(await app.get(ImportModelService).active()).toBeUndefined();
    await req
      .delete(base + '/' + second)
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
    await req
      .delete(base + '/services/' + serviceId)
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
  });
  it('校验超级管理员、地址和密钥边界，真实 HTTP 探测不保存输入', async () => {
    enterFixture(app, owner.headers);
    const req = request(app.getHttpServer());
    const other = await createMember(app, owner.headers, 'administrator');
    await req.get(base).set(other.headers).expect(403);
    await req
      .put(base)
      .set(other.headers)
      .send({ ...config, url })
      .expect(403);
    await req
      .post(base + '/probe')
      .set(other.headers)
      .send({ ...config, url })
      .expect(403);
    await req
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url: 'https://127.0.0.1/api' })
      .expect(400);
    const data = { ...config, url, apiKey: 'secret-value' };
    await req
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send(data)
      .expect(200);
    expect(
      (await req.get(base).auth(owner.token, { type: 'bearer' }).expect(200))
        .body.data,
    ).toEqual({
      enabled: false,
      models: [],
      assistant: { enabled: false, maxCalls: 3, timeoutSeconds: 30 },
      services: [],
      policy: { enabled: false, timeoutSeconds: 30, maxCalls: 1 },
    });
    const saved = await req
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send(data)
      .expect(200);
    const profileId = saved.body.data.models[0].id;
    expect(saved.body.data.models[0]).toMatchObject({
      hasKey: true,
      isDefault: true,
    });
    expect(saved.body.data.enabled).toBe(false);
    expect(saved.text).not.toContain(data.apiKey);
    expect(
      JSON.stringify(
        await app.get(DataSource).query('SELECT * FROM import_model_settings'),
      ),
    ).not.toContain(data.apiKey);
    await req
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, id: profileId, url: 'https://example.org/other' })
      .expect(400);
    await req
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, id: profileId, url })
      .expect(200);
  });
  it('单模型迁移保留原开关和密钥，无需重新填写即可探测', async () => {
    enterFixture(app, owner.headers);
    await createProfile();
    const migration = new ImportModelProfiles1797638400005();
    const req = request(app.getHttpServer());
    await req
      .put(base + '/enabled')
      .auth(owner.token, { type: 'bearer' })
      .send({ enabled: true })
      .expect(200);
    await (
      await migrationDatabase()
    ).transaction(async (manager) => {
      const runner = manager.queryRunner!;
      await migration.down(runner);
      await migration.up(runner);
    });
    const result = await req
      .get(base)
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
    expect(result.body.data).toMatchObject({
      enabled: true,
      models: [{ id: 1, isDefault: true, hasKey: true }],
    });
    const profileId = 1;
    await req
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url, id: profileId })
      .expect(200);
    await req
      .put(base + '/enabled')
      .auth(owner.token, { type: 'bearer' })
      .send({ enabled: false })
      .expect(200);
  });
  it('多份配置独立保存密钥，切换默认项保留开关，删除默认项停止调用', async () => {
    enterFixture(app, owner.headers);
    const req = request(app.getHttpServer());
    const profileId = await createProfile();
    const added = await req
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url, name: '第二份', apiKey: 'another-key' })
      .expect(200);
    const second = added.body.data.models[1].id;
    expect(added.text).not.toContain('another-key');
    await req
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url, id: second })
      .expect(400);
    await req
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url, id: profileId })
      .expect(200);
    await req
      .put(base + '/enabled')
      .auth(owner.token, { type: 'bearer' })
      .send({ enabled: true })
      .expect(200);
    const selected = await req
      .put(base + '/' + second + '/default')
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
    expect(selected.body.data).toMatchObject({
      enabled: true,
      models: [
        { id: second, isDefault: true },
        { id: profileId, isDefault: false },
      ],
    });
    const result = await req
      .delete(base + '/' + second)
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
    expect(result.body.data).toMatchObject({
      enabled: false,
      models: [{ id: profileId, isDefault: true, hasKey: true }],
    });
    await req
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url, id: second })
      .expect(404);
  });
  it('目录仅允许超级管理员访问，复用本配置密钥并禁止跨厂商转发', async () => {
    enterFixture(app, owner.headers);
    const req = request(app.getHttpServer());
    const admin = await createMember(app, owner.headers, 'administrator');
    const endpoint = 'https://api.deepseek.com/chat/completions';
    const path = base + '/catalog';
    await req
      .post(path)
      .set(admin.headers)
      .send({ url: endpoint, apiKey: 'fixture' })
      .expect(403);
    await req
      .post(path)
      .auth(owner.token, { type: 'bearer' })
      .send({ url: endpoint })
      .expect(400);
    const mock = jest.spyOn(provider, 'fetchCatalog').mockResolvedValue([
      {
        id: 'deepseek-flash',
        contextWindow: 1048576,
        maxOutputTokens: 393216,
      },
    ]);
    try {
      const saved = await req
        .put(base)
        .auth(owner.token, { type: 'bearer' })
        .send({ ...config, url: endpoint, apiKey: 'fixture-secret' })
        .expect(200);
      const id = saved.body.data.models[0].id;
      await req
        .post(path)
        .auth(owner.token, { type: 'bearer' })
        .send({ url: 'https://api.openai.com/v1/responses', id })
        .expect(400);
      expect(mock).not.toHaveBeenCalled();
      const result = await req
        .post(path)
        .auth(owner.token, { type: 'bearer' })
        .send({ url: endpoint, id })
        .expect(200);
      expect(result.body.data).toEqual({
        models: [
          {
            id: 'deepseek-flash',
            contextWindow: 1048576,
            maxOutputTokens: 393216,
          },
        ],
      });
      expect(mock).toHaveBeenCalledWith(endpoint, 'fixture-secret');
      await req
        .post(path)
        .auth(owner.token, { type: 'bearer' })
        .send({ url: endpoint, id, apiKey: 'draft-key' })
        .expect(200);
      expect(mock).toHaveBeenLastCalledWith(endpoint, 'draft-key');
      await req
        .post(path)
        .auth(owner.token, { type: 'bearer' })
        .send({ url: endpoint, id })
        .expect(200);
      expect(mock).toHaveBeenLastCalledWith(endpoint, 'fixture-secret');
      await req
        .delete(base + '/' + id)
        .auth(owner.token, { type: 'bearer' })
        .expect(200);
    } finally {
      mock.mockRestore();
    }
  });
  it('探测显示上游鉴权失败原因，不透传密钥', async () => {
    enterFixture(app, owner.headers);
    const result = await request(app.getHttpServer())
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, url, apiKey: 'invalid-secret' })
      .expect(400);
    expect(result.text).toContain('HTTP 401');
    expect(result.text).not.toContain('invalid-secret');
  });
  it('自定义 JSON 按响应路径提取结果，路径错误时探测失败', async () => {
    enterFixture(app, owner.headers);
    const data = {
      ...config,
      url,
      apiKey: 'secret-value',
      format: 'custom',
      keyHeader: 'Bearer',
      requestTemplate: '{"prompt":"{{prompt}}","engine":"{{model}}"}',
      responsePath: 'choices.0.message.content',
    };
    const req = request(app.getHttpServer());
    await req
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send(data)
      .expect(200);
    await req
      .post(base + '/probe')
      .auth(owner.token, { type: 'bearer' })
      .send({ ...data, responsePath: 'unknown' })
      .expect(400);
  });
  it.each(['responses', 'anthropic', 'gemini'])(
    '通过 %s 真实 HTTP 探测',
    async (format) => {
      enterFixture(app, owner.headers);
      await request(app.getHttpServer())
        .post(base + '/probe')
        .auth(owner.token, { type: 'bearer' })
        .send({ ...config, format, url, apiKey: 'secret-value' })
        .expect(200);
    },
  );
  /** 仅合成台账，日期与测试业务日对齐。 */
  function workbook(name = '合成公寓乙') {
    const today = startOfDay(businessDateStart());
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        [
          '公寓名称',
          '公寓地址',
          '房东姓名',
          '拿房起始日',
          '拿房到期日',
          '整租租金',
          name.endsWith('浏览器') ? '房东联系方式' : '房东怎么联系',
        ],
        [
          name,
          '保密地址',
          '模拟房东',
          today.subtract(1, 'month').format('YYYY-MM-DD'),
          today.add(1, 'year').format('YYYY-MM-DD'),
          5000,
          '13900000001',
        ],
      ]),
      '保密表名',
    );
    const file = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    return file;
  }

  it('模型超时可见且不回显密钥，上传后未确认不产生合同或凭证', async () => {
    enterFixture(app, owner.headers);
    const req = request(app.getHttpServer());
    const settings = {
      ...config,
      url,
      timeoutSeconds: 2,
      apiKey: 'secret-value',
    };
    const saved = await req
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send(settings)
      .expect(200);
    expect(saved.text).not.toContain(settings.apiKey);
    await req
      .put(base + '/enabled')
      .auth(owner.token, { type: 'bearer' })
      .send({ enabled: true })
      .expect(200);
    await switchToNewApartment(app, owner.headers, '超时样本', '隔离地址');
    const counts = () =>
      app
        .get(DataSource)
        .query(
          'SELECT (SELECT count(*) FROM master_leases) AS contracts,(SELECT count(*) FROM landlords) AS landlords,(SELECT count(*) FROM expenses) AS expenses,(SELECT count(*) FROM payments) AS payments',
        );
    const before = await counts();
    stall = true;
    try {
      const probe = await req
        .post(base + '/probe')
        .auth(owner.token, { type: 'bearer' })
        .send(settings)
        .expect(400);
      expect(probe.text).toContain('超时');
      expect(probe.text).not.toContain(settings.apiKey);
      const uploaded = await req
        .post(batches + '/smart')
        .set(owner.headers)
        .attach('file', workbook(), 'timeout.xlsx')
        .expect(201);
      expect(uploaded.body.data.workbookReview.smart.assistance).toContain(
        '不可用',
      );
      expect(uploaded.body.data.workbookReview.smart.assistance).toContain(
        '模型连接超时',
      );
      expect(uploaded.text).not.toContain(settings.apiKey);
      expect(calls).toHaveLength(2);
      expect(await counts()).toEqual(before);
    } finally {
      stall = false;
    }
  });
  if (process.env.E2E_IMPORT_BROWSER === '1')
    it('浏览器配置、上传、复核和迁入', async () => {
      enterFixture(app, owner.headers);
      const profileId = await createProfile();
      await request(app.getHttpServer())
        .put(base)
        .auth(owner.token, { type: 'bearer' })
        .send({ ...config, id: profileId, url, clearKey: true })
        .expect(200);
      const apartmentId = await switchToNewApartment(
        app,
        owner.headers,
        '合成公寓浏览器',
        '保密地址',
      );
      const db = app.get(DataSource);
      const contracts = () =>
        db.query(
          'SELECT l.phone, m."rentAmount"::float AS rent FROM master_leases m JOIN landlords l ON l.id=m."landlordId" WHERE m."apartmentId"=$1',
          [apartmentId],
        );
      expect(await contracts()).toEqual([]);
      expect(await db.query('SELECT status FROM import_batches')).toEqual([]);
      browserTest = true;
      const child = spawn(
        process.execPath,
        ['../client/test/import-model-live.mjs'],
        {
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            NODE_PATH: process.env.NODE_PATH,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await browserOrigin(),
            TEST_TOKEN: owner.token,
          },
          stdio: ['pipe', 'inherit', 'inherit', 'ipc'],
        },
      );
      const exit = new Promise((resolve) => child.once('exit', resolve));
      const cancelled = new Promise((resolve) =>
        child.once('message', resolve),
      );
      child.stdin!.end(workbook('合成公寓浏览器'));
      try {
        expect(await Promise.race([cancelled, exit])).toBe('cancelled');
        expect(await db.query('SELECT status FROM import_batches')).toEqual([
          { status: 'PENDING' },
        ]);
        expect(await contracts()).toEqual([]);
        expect(await db.query('SELECT id FROM landlords')).toEqual([]);
        child.send(true);
        expect(await exit).toBe(0);
      } finally {
        if (child.exitCode === null) child.kill();
        browserTest = false;
      }
      expect(await contracts()).toEqual([{ phone: '13900000001', rent: 5000 }]);
      expect(await db.query('SELECT phone FROM landlords')).toEqual([
        { phone: '13900000001' },
      ]);
      expect(await db.query('SELECT status FROM import_batches')).toEqual([
        { status: 'COMPLETED' },
      ]);
      expect(
        await app
          .get(DataSource)
          .query('SELECT name FROM apartments WHERE name=$1', [
            '合成公寓浏览器',
          ]),
      ).toHaveLength(1);
    });
  it('仅传业务词和坐标，拒绝虚构来源，手动确认后迁入并复用模板', async () => {
    enterFixture(app, owner.headers);
    const profileId = await createProfile();
    const req = request(app.getHttpServer());
    await req
      .put(base + '/enabled')
      .auth(owner.token, { type: 'bearer' })
      .send({ enabled: true })
      .expect(200);
    await switchToNewApartment(app, owner.headers, '合成公寓乙', '保密地址');
    const file = workbook();
    const upload = async () =>
      (
        await req
          .post(batches + '/smart')
          .set(owner.headers)
          .attach('file', file, 'fixture.xlsx')
          .expect(201)
      ).body.data as BatchReviewDto;
    reply =
      '{"target":"apartments","layout":"row","mapping":[{"ref":"Z999","key":"landlordPhone"}]}';
    const bad = await upload();
    expect(bad.workbookReview!.smart!.assistance).toContain('不可用');
    reply = reply.replace('Z999', 'G1');
    let batch = await upload();
    const smart = () => batch.workbookReview!.smart!;
    const region = () => smart().sheets[0].regions[0];
    expect(smart().modelCalls).toBe(1);
    expect(calls.at(-1)).not.toMatch(
      /保密|模拟房东|合成公寓乙|13900000001|5000/,
    );
    const path = batches + '/' + batch.id;
    const update = async (
      action: string,
      extra: Record<string, unknown> = {},
    ) => {
      batch = (
        await req
          .put(path + '/review')
          .set(owner.headers)
          .send({
            digest: batch.workbookReview!.digest,
            updatedAt: batch.updatedAt,
            sheet: '保密表名',
            range: region().range,
            action,
            ...extra,
          })
          .expect(200)
      ).body.data as BatchReviewDto;
    };
    if (region().needsApproval) await update('acceptPlan');
    const rec = region().records[0];
    expect(rec.fields.at(-1)).toMatchObject({
      recommendation: 'landlordPhone',
      recommendedBy: '大模型',
      status: 'review_required',
    });
    await req
      .post(path + '/confirm')
      .set(owner.headers)
      .query({ revision: batch.updatedAt })
      .expect(409);
    for (const f of rec.fields.filter((f) => f.code))
      await update('field', {
        record: rec.id,
        label: f.labels.at(-1),
        ref: f.ref,
        field: f.recommendation ?? f.selected,
      });
    expect(batch.errors).toEqual([]);
    await update('links');
    await req
      .post(path + '/confirm')
      .set(owner.headers)
      .query({ revision: batch.updatedAt })
      .expect(201);
    expect(
      await app
        .get(DataSource)
        .query('SELECT name FROM apartments WHERE name=$1', ['合成公寓乙']),
    ).toHaveLength(1);
    const next = await upload();
    expect(next.workbookReview!.smart!.modelCalls).toBe(0);
    expect(
      next.workbookReview!.smart!.sheets[0].regions[0].records[0].fields.at(-1)
        ?.recommendedBy,
    ).toBe('历史模板');
    await req
      .put(base)
      .auth(owner.token, { type: 'bearer' })
      .send({ ...config, id: profileId, url, clearKey: true })
      .expect(200);
    expect(
      (await req.get(base).auth(owner.token, { type: 'bearer' })).body.data
        .models[0].hasKey,
    ).toBe(false);
    const empty = await req
      .delete(base + '/' + profileId)
      .auth(owner.token, { type: 'bearer' })
      .expect(200);
    expect(empty.body.data).toEqual({
      enabled: false,
      models: [],
      assistant: { enabled: false, maxCalls: 3, timeoutSeconds: 30 },
      services: [expect.objectContaining({ hasKey: false })],
      policy: {
        enabled: false,
        timeoutSeconds: config.timeoutSeconds,
        maxCalls: config.maxCalls,
      },
    });
    await req
      .put(base + '/enabled')
      .auth(owner.token, { type: 'bearer' })
      .send({ enabled: true })
      .expect(400);
  });
  if (process.env.E2E_IMPORT_BROWSER === '1')
    it('浏览器修正公寓台账错行，刷新复查后取消，业务零写入', async () => {
      enterFixture(app, owner.headers);
      await switchToNewApartment(app, owner.headers, '错行验收', '测试地址');
      const db = app.get(DataSource);
      const today = startOfDay(businessDateStart());
      const workbook = app.get(HistoryExcelParser).buildMigrationWorkbook({
        apartments: [
          {
            rowNumber: 2,
            apartmentName: '错行验收',
            address: '测试地址',
            landlordName: '测试房东',
            startDate: today.subtract(1, 'month').format('YYYY-MM-DD'),
            endDate: today.add(1, 'year').format('YYYY-MM-DD'),
            rentAmount: -500,
          },
        ],
        rooms: [],
        leases: [],
        openingBills: [],
      });
      const child = spawn(
        process.execPath,
        ['../client/test/import-correction-live.mjs'],
        {
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            CHROMIUM_PATH: process.env.CHROMIUM_PATH,
            TEST_APP_ORIGIN: await browserOrigin(),
            TEST_TOKEN: owner.token,
          },
          stdio: ['pipe', 'inherit', 'inherit'],
        },
      );
      const exit = new Promise((resolve) => child.once('exit', resolve));
      child.stdin!.end(workbook);
      expect(await exit).toBe(0);
      expect(await db.query('SELECT status FROM import_batches')).toEqual([
        { status: 'PENDING' },
      ]);
      for (const table of [
        'landlords',
        'master_leases',
        'expenses',
        'disbursements',
        'payments',
      ])
        expect(await db.query('SELECT id FROM ' + table)).toEqual([]);
    });
});
