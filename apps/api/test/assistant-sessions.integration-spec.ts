import { migrationDatabase } from './postgres.setup';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AssistantPrivacy1797638400041 } from '../src/database/migrations/1797638400041-AssistantPrivacy';
import { createApartmentPair } from './apartment-pair.fixture';
import { createMember } from './helpers';

describe('助手会话持久化', () => {
  let pair: Awaited<ReturnType<typeof createApartmentPair>>;
  beforeEach(async () => {
    pair = await createApartmentPair();
  });
  afterEach(() => pair?.app.close());
  const post = (token: string, route: string, body: object) =>
    request(pair.app.getHttpServer())
      .post('/api/v1/staff/auth/workspace/' + route)
      .auth(token, { type: 'bearer' })
      .send({ type: 'ALL', ...body });
  const history = (token: string, sessionId?: string) =>
    post(token, 'assistant-history', { sessionId });
  const session = () => ({
    id: randomUUID(),
    requestId: randomUUID(),
    revision: 0,
    fallback: 'vacancy',
  });

  it('新设备重新登录后保留完整消息和历史快照，旧凭据、其他账号与其他范围不能读取', async () => {
    const member = await createMember(pair.app, pair.a.headers, ['room:view']);
    const first = session();
    const body = {
      session: first,
      question: '查空房',
      apartmentIds: [pair.a.id],
    };
    const original = (await post(member.token, 'ask', body).expect(200)).body
      .data;
    expect(original.cards[0]).toMatchObject({ id: 'vacancy', status: 'ok' });
    const login = await request(pair.app.getHttpServer())
      .post('/api/v1/staff/auth/login')
      .send({ account: member.account, password: 'e2e-pass-123456' })
      .expect(201);
    const token = login.body.data.accessToken;
    await history(member.token, first.id).expect(401);
    await history(pair.owner.token, first.id).expect(404);
    await post(token, 'assistant-history', {
      type: 'APARTMENT',
      id: pair.a.id,
      sessionId: first.id,
    }).expect(404);
    const restored = (await history(token).expect(200)).body.data;
    expect(restored.active).toBe(first.id);
    expect(restored.turns).toEqual([
      {
        ordinal: 1,
        input: body.question,
        apartmentId: pair.a.id,
        createdAt: expect.any(String),
        reply: original,
      },
    ]);
    const next = { id: first.id, requestId: randomUUID(), revision: 1 };
    await post(pair.owner.token, 'ask', {
      session: next,
      question: '看工单',
    }).expect(404);
    const guide = (
      await post(token, 'ask', { session: next, question: '看工单' }).expect(
        200,
      )
    ).body.data;
    expect(guide.guide).toBe(true);
    expect((await history(token, first.id)).body.data.turns[1]).toMatchObject({
      ordinal: 2,
      input: '看工单',
      reply: guide,
    });
    await pair.db.query(
      'UPDATE apartment_roles SET permissions=$1 WHERE "apartmentId"=$2 AND NOT system',
      [['lease:view'], pair.a.id],
    );
    await history(token, first.id).expect(404);
  });

  it('本地导航只保存主题，同主题的不同原文不能重放，改名不能写入个人信息', async () => {
    const token = pair.owner.token;
    const first = { ...session(), fallback: undefined };
    const body = { session: first, question: '张三 301 收款 138-0000-0000' };
    const result = (await post(token, 'ask', body).expect(200)).body.data;
    expect(result).toMatchObject({ local: true, guide: true });
    expect((await post(token, 'ask', body).expect(200)).body.data).toEqual(
      result,
    );
    await post(token, 'ask', { ...body, question: '李四 302 收款' }).expect(
      409,
    );
    const saved = (await history(token, first.id).expect(200)).body.data;
    expect(saved.turns[0].input).toBe('查看账单');
    expect(saved.sessions[0].title).toBe('查看账单');
    await post(token, 'assistant-history/rename', {
      sessionId: first.id,
      revision: 1,
      expectedTitle: '查看账单',
      title: '张三的房租',
    }).expect(400);
    const rows = await pair.db.query(
      'SELECT * FROM assistant_turns JOIN assistant_sessions ON session_id=id WHERE id=$1',
      [first.id],
    );
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/张三|138-0000|李四/);
  });

  it('旧库迁移清理标题和提问，保留原始授权回答，回滚不恢复隐私', async () => {
    const first = session();
    const reply = (
      await post(pair.owner.token, 'ask', {
        session: first,
        question: '查空房',
      }).expect(200)
    ).body.data;
    const runner = (await migrationDatabase()).createQueryRunner();
    const migration = new AssistantPrivacy1797638400041();
    await runner.startTransaction();
    try {
      await migration.down(runner);
      await runner.query(
        "UPDATE assistant_turns SET question='张三 13800000000' WHERE session_id=$1",
        [first.id],
      );
      await runner.query(
        "UPDATE assistant_sessions SET title='张三的公寓' WHERE id=$1",
        [first.id],
      );
      const emptyId = randomUUID();
      await runner.query(
        `INSERT INTO assistant_sessions(account_id,id,scope_key,title)
         SELECT account_id,$2,scope_key,'张三 13800000000' FROM assistant_sessions WHERE id=$1`,
        [first.id, emptyId],
      );
      await migration.up(runner);
      expect(
        await runner.query('SELECT title FROM assistant_sessions WHERE id=$1', [
          emptyId,
        ]),
      ).toEqual([{ title: '已隐藏会话标题' }]);
      const read = () =>
        runner.query(
          'SELECT title,question,answer FROM assistant_sessions JOIN assistant_turns ON id=session_id WHERE id=$1',
          [first.id],
        );
      const expected = [{ title: '空房', question: '空房', answer: reply }];
      expect(await read()).toEqual(expected);
      await migration.down(runner);
      expect(await read()).toEqual(expected);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('重复请求只写一轮，并发追加只允许一方提交，不同会话可独立切换', async () => {
    const token = pair.owner.token;
    const first = session();
    const send = (requestId: string, revision: number, question = '查空房') =>
      post(token, 'ask', {
        session: { ...first, requestId, revision },
        question,
      });
    const both = await Promise.all([
      send(first.requestId, 0),
      send(first.requestId, 0),
    ]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both[0].body.data).toEqual(both[1].body.data);
    await send(first.requestId, 0, '其他问题').expect(409);
    const contenders = await Promise.all([
      send(randomUUID(), 1),
      send(randomUUID(), 1),
    ]);
    expect(contenders.map((r) => r.status).sort()).toEqual([200, 409]);
    const another = session();
    await post(token, 'ask', { session: another, question: '另一会话' }).expect(
      200,
    );
    const latest = (await history(token).expect(200)).body.data;
    expect(latest.active).toBe(another.id);
    expect(
      latest.sessions.map((s: { revision: number }) => s.revision),
    ).toEqual([1, 2]);
    const prior = (await history(token, first.id).expect(200)).body.data;
    expect(prior.turns).toHaveLength(2);
    expect(
      await pair.db.query(
        'SELECT ordinal FROM assistant_turns WHERE session_id=$1 ORDER BY ordinal',
        [first.id],
      ),
    ).toEqual([{ ordinal: 1 }, { ordinal: 2 }]);
  });

  it('仅本人在原范围可改名或删除，拒绝过期确认并级联删除全部问答', async () => {
    const { token } = await createMember(pair.app, pair.b.headers, [
      'room:view',
    ]);
    const first = session();
    const other = session();
    await post(token, 'ask', { session: first, question: '空房' }).expect(200);
    await post(token, 'ask', { session: other, question: '其他' }).expect(200);
    const original = (await history(token, first.id)).body.data;
    const target = { sessionId: first.id, revision: 1, expectedTitle: '空房' };
    const rename = 'assistant-history/rename';
    const remove = 'assistant-history/delete';
    for (const [route, body] of [
      [rename, { ...target, title: '新名称' }],
      [remove, target],
    ] as const) {
      await post(pair.owner.token, route, body).expect(404);
      await post(token, route, {
        ...body,
        type: 'APARTMENT',
        id: pair.b.id,
      }).expect(404);
    }
    for (const title of ['  ', '字'.repeat(121)]) {
      await post(token, rename, { ...target, title }).expect(400);
    }
    await post(token, rename, { ...target, title: '  今日空房  ' }).expect(204);
    const renamed = (await history(token, first.id)).body.data;
    expect(renamed.turns).toEqual(original.turns);
    expect(renamed.sessions[1]).toEqual({
      ...original.sessions[1],
      title: '今日空房',
    });
    await post(token, remove, target).expect(409);
    await post(token, rename, { ...target, title: '旧设备' }).expect(409);
    const follow = {
      session: { ...first, requestId: randomUUID(), revision: 1 },
      question: '现在呢',
    };
    await post(token, 'ask', follow).expect(200);
    const current = { ...target, expectedTitle: '今日空房' };
    await post(token, remove, current).expect(409);
    await post(token, remove, { ...current, revision: 2 }).expect(204);
    await history(token, first.id).expect(404);
    await post(token, 'ask', follow).expect(404);
    expect(
      await pair.db.query(
        'SELECT ordinal FROM assistant_turns WHERE session_id=$1',
        [first.id],
      ),
    ).toEqual([]);
    expect((await history(token)).body.data.sessions).toEqual([
      original.sessions[0],
    ]);
  });
});
