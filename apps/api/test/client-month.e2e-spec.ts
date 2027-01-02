import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { createApartmentPair } from './apartment-pair.fixture';
import { createPaidLease } from './paid-lease.fixture';
import { createMember, createUser, createApartment } from './helpers';
import type { MonthlyJournalDto } from '../src/modules/ledger/dto/ledger-response.dto';

const base = '/api/v1/staff/';
const today = businessToday();
it('月结台账汇总、原单标识和导出权限隔离', async () => {
  const { a, b, app, owner, db } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        startDate: startOfDay(today).subtract(1, 'month').format('YYYY-MM-DD'),
        paymentAmount: 0,
        landlordDeposit: 600,
      }),
    );
    await b.run(() =>
      createPaidLease(app, b.headers, {
        currentApartment: true,
        startDate: today,
      }),
    );
    const journal = (headers: Record<string, string>, suffix = '') =>
      api
        .get(base + 'ledger/journal' + suffix)
        .set(headers)
        .query({ period: today.slice(0, 7) });
    for (let i = 1; i <= 21; i++)
      await api
        .post(base + 'expenses/manual')
        .set(b.headers)
        .send({
          apartmentId: b.id,
          amount: i,
          expenseCategory: '清洁' + i,
          expenseType: '其他支出',
          occurredDate: today,
          dueDate: today,
          paid: false,
          requestId: randomUUID(),
        })
        .expect(201);
    const before: MonthlyJournalDto = (await journal(b.headers).expect(200))
      .body.data;
    expect(before.totals.billProgress?.payable).toBe(3231);
    expect(before.totals.received).toBe(1000);
    expect(before.totals.tenantDepositNet).toBe(1000);
    expect(before.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: '到期应收', subject: '101' }),
        expect.objectContaining({ category: '经营实收', subject: '101' }),
        expect.objectContaining({ category: '租客押金', subject: '101' }),
        expect.objectContaining({ category: '到期应付', subject: '清洁1' }),
      ]),
    );
    const partner = await createMember(app, b.headers, 'partner_rec');
    const disclosed: MonthlyJournalDto = (
      await journal(partner.headers).expect(200)
    ).body.data;
    for (const [category, total] of [
      ['账期应收', disclosed.totals.receivable],
      ['账期应付', disclosed.totals.payable],
    ] as const) {
      expect(
        disclosed.accruals
          ?.filter((e) => e.category === category)
          .reduce((sum, e) => sum + e.amount, 0),
      ).toBeCloseTo(total);
    }
    expect(disclosed.entries.some((e) => e.sourceId || e.subject)).toBe(false);
    for (const kind of ['bill', 'payment', 'expense', 'deposit']) {
      const row = disclosed.entries.find((e) => e.sourceType === kind);
      expect(row?.evidenceId).toBeTruthy();
      const detail = await api
        .get(base + 'ledger/evidence/' + kind + '/' + row?.evidenceId)
        .set(partner.headers)
        .expect(200);
      expect(detail.body.data.lines.length).toBeGreaterThan(0);
    }
    const rooms = await api
      .get(base + 'ledger/operating-rooms')
      .set(partner.headers)
      .expect(200);
    expect(rooms.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          roomNo: '101',
          start: today,
          monthly: expect.any(Number),
        }),
      ]),
    );
    const reader = await createMember(app, b.headers, ['ledger:view']);
    const hidden: MonthlyJournalDto = (
      await journal(reader.headers).expect(200)
    ).body.data;
    expect(hidden.entries.some((e) => 'subject' in e)).toBe(false);
    expect(hidden.entries.length).toBeGreaterThan(0);
    expect(hidden.entries.some((e) => e.sourceId || e.transactionId)).toBe(
      false,
    );
    await journal(reader.headers, '/export').expect(403);
    await journal({
      ...reader.headers,
      'x-target-apartment-id': a.id,
    }).expect(403);
    const denied = await createMember(app, a.headers, [
      'room:view',
      'data:export',
    ]);
    await journal(denied.headers, '/export').expect(403);
    const creator = await createUser(app, 'creator');
    const c = await createApartment(app, creator.headers, '无台账权限');
    for (const [apt, userId, permission] of [
      [b.id, denied.userId, 'ledger:view'],
      [c.id, owner.userId, 'room:view'],
    ])
      await db.query(
        `WITH m AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id),
 r AS (INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$3,$3,ARRAY[$4]::text[],false) RETURNING id)
 INSERT INTO apartment_member_roles SELECT $1,m.id,r.id,true FROM m,r`,
        [apt, userId, randomUUID(), permission],
      );

    await journal(denied.headers).expect(403);
    await api
      .post(base + 'auth/apartment-groups')
      .auth(owner.token, { type: 'bearer' })
      .send({ name: '月结组合', apartmentIds: [a.id, b.id, c.id] })
      .expect(201);
  } finally {
    await app.close();
  }
}, 120000);

it('费用默认值与启停按公寓隔离，支出凭证和实付一起重放', async () => {
  const { a, b, app } = await createApartmentPair();
  try {
    await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        startDate: today,
        paymentAmount: 0,
      }),
    );
    const api = request(app.getHttpServer());
    const catalog = base + 'fee-types';
    const fields = {
      name: '车位费',
      unit: '天',
      cycle: 'MONTHLY',
      defaultPrice: 28.5,
    };
    const saved = await api
      .post(catalog)
      .set(a.headers)
      .send(fields)
      .expect(201);
    expect(saved.body.data).toMatchObject({ ...fields, enabled: true });
    await api
      .patch(catalog + '/' + saved.body.data.id)
      .set(a.headers)
      .send({ name: fields.name, enabled: false })
      .expect(200);
    expect(
      (await api.get(catalog).set(a.headers).expect(200)).body.data,
    ).not.toContainEqual(expect.objectContaining(fields));
    expect(
      (
        await api
          .get(catalog + '/management')
          .set(a.headers)
          .expect(200)
      ).body.data,
    ).toContainEqual(expect.objectContaining({ ...fields, enabled: false }));
    await api
      .patch(catalog + '/' + saved.body.data.id)
      .set(a.headers)
      .send({ name: fields.name, enabled: true })
      .expect(200);
    expect(
      (await api.get(catalog).set(a.headers).expect(200)).body.data,
    ).toContainEqual(expect.objectContaining(fields));
    const clerk = await createMember(app, a.headers, [
      'expense:view',
      'expense:manage',
    ]);
    await api
      .get(catalog + '/management')
      .set(clerk.headers)
      .expect(403);
    const key = randomUUID();
    const bytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const submit = (headers: Record<string, string>, file = bytes) =>
      api
        .post(base + 'expenses/manual/with-voucher')
        .set(headers)
        .field({
          requestId: key,
          apartmentId: a.id,
          amount: '88.66',
          expenseCategory: '保洁',
          occurredDate: today,
          paid: 'true',
          method: 'OTHER',
        })
        .attach('file', file, {
          filename: 'check.png',
          contentType: 'image/png',
        });
    await submit(clerk.headers).expect(403);
    await submit(a.headers, Buffer.from('invalid')).expect(400);
    const expense = (await submit(a.headers).expect(201)).body.data;
    expect(expense).toMatchObject({
      paidAmount: 88.66,
      status: 'PAID',
      voucherName: '支出凭证.png',
    });
    expect(expense).not.toHaveProperty('voucherData');
    expect((await submit(a.headers).expect(201)).body.data.id).toBe(expense.id);
    await submit(
      a.headers,
      Buffer.concat([bytes, Buffer.from('changed')]),
    ).expect(409);
    const path = base + 'expenses/' + expense.id;
    const detail = (await api.get(path).set(a.headers).expect(200)).body.data;

    const updated = { ...fields, defaultPrice: 39, enabled: true };
    await api
      .patch(catalog + '/' + saved.body.data.id)
      .set(a.headers)
      .send(updated)
      .expect(200);
    expect(
      (await api.get(catalog).set(a.headers).expect(200)).body.data,
    ).toContainEqual(expect.objectContaining(updated));
    expect(
      (await api.get(catalog).set(b.headers).expect(200)).body.data,
    ).not.toContainEqual(expect.objectContaining({ name: fields.name }));
    expect((await api.get(path).set(a.headers).expect(200)).body.data).toEqual(
      detail,
    );
    expect(detail.disbursements).toHaveLength(1);
    expect(detail.disbursements[0]).toMatchObject({
      amount: 88.66,
      method: 'OTHER',
    });
    expect(
      (
        await api
          .get(path + '/voucher')
          .set(a.headers)
          .expect(200)
      ).body,
    ).toEqual(bytes);
    await api
      .get(path + '/voucher')
      .set(b.headers)
      .expect(404);
    const reader = await createMember(app, a.headers, ['ledger:view']);
    await api
      .get(path + '/voucher')
      .set(reader.headers)
      .expect(403);
  } finally {
    await app.close();
  }
}, 120000);

it('组合 AB 仅 A 授权账务，查看组合外 C 档案不改变原查询与导出权限', async () => {
  const { app, a: c, b, db } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const owner = await createUser(app, 'creator');
    const a = await createApartment(app, owner.headers, '同名', '丙路');
    for (const site of [a, b])
      await site.run(() =>
        createPaidLease(app, site.headers, {
          currentApartment: true,
          startDate: today,
          paymentAmount: site === a ? 125 : 250,
        }),
      );
    const member = { ...owner, headers: a.headers };
    for (const site of [b, c])
      await db.query(
        `WITH m AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id),
 r AS (INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$3,$3,ARRAY['room:view','apartment:view']::text[],false) RETURNING id)
 INSERT INTO apartment_member_roles SELECT $1,m.id,r.id,true FROM m,r`,
        [site.id, member.userId, randomUUID()],
      );
    const account = { Authorization: 'Bearer ' + member.token };
    const group = await api
      .post(base + 'auth/apartment-groups')
      .set(account)
      .send({ name: '只看甲乙', apartmentIds: [a.id, b.id] })
      .expect(201);
    const input = { type: 'GROUP', id: group.body.data.id, keyword: '101' };
    const read = async (kind: string) =>
      (
        await api
          .post(base + 'auth/workspace/' + kind)
          .set(account)
          .send(input)
          .expect(200)
      ).body.data;
    const session = async (apartmentId: string) => ({
      Authorization:
        'Bearer ' +
        (
          await api
            .post(base + 'auth/apartment-session')
            .set(account)
            .send({ apartmentId })
            .expect(201)
        ).body.data.apartmentToken,
    });
    const journal = (headers: Record<string, string>, suffix = '') =>
      api
        .get(base + 'ledger/journal' + suffix)
        .set(headers)
        .query({ period: today.slice(0, 7) });
    const before = await read('summary');
    expect(before).toMatchObject({ billScopeCount: 1, roomScopeCount: 2 });
    const bills = await read('statements');
    expect(bills.total).toBeGreaterThan(0);
    expect(
      new Set(bills.items.map((r: { apartmentId: string }) => r.apartmentId)),
    ).toEqual(new Set([a.id]));
    const exported = (await journal(member.headers, '/export').expect(200)).body
      .data;
    expect(exported.totals.received).toBe(125);
    const denied = await session(b.id);
    await journal(denied).expect(403);
    await journal(denied, '/export').expect(403);
    const profile = await api
      .get(base + 'apartments/' + c.id)
      .set(await session(c.id))
      .expect(200);
    expect(profile.body.data).toMatchObject({ id: c.id, address: '甲路' });
    expect(await read('summary')).toEqual(before);
    expect(await read('statements')).toEqual(bills);
    expect(
      (await journal(member.headers, '/export').expect(200)).body.data,
    ).toEqual(exported);
  } finally {
    await app.close();
  }
});
