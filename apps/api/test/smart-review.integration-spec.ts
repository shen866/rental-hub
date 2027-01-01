import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  switchToNewApartment,
} from './helpers';
/** 仅使用测试框架分配的临时数据库和内存合成文件，验证完整的智能迁入事务。 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import type { BatchReviewDto } from '../src/modules/imports/dto/batch-review.dto';

describe('可追溯智能迁入', () => {
  let app: INestApplication;
  let owner: Awaited<ReturnType<typeof createUser>>;
  beforeAll(async () => {
    app = await createTestApp();
    owner = await createUser(app, 'owner');
  });
  afterAll(async () => {
    await app?.close();
  });
  it('锁定原件、操作人、来源与版本，手工确认后才允许一次性写入', async () => {
    enterFixture(app, owner.headers);
    await switchToNewApartment(app, owner.headers, '合成公寓甲', '合成地址');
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
          '业主本人手机号码',
        ],
        [
          '合成公寓甲',
          '合成地址',
          '模拟房东',
          today.subtract(1, 'month').format('YYYY-MM-DD'),
          today.add(1, 'year').format('YYYY-MM-DD'),
          5000,
          '13900000001',
        ],
      ]),
      '接管',
    );
    const file = XLSX.write(book, {
      bookType: 'xlsx',
      type: 'buffer',
    }) as Buffer;
    const req = request(app.getHttpServer());
    const base = '/api/v1/staff/imports/migration/batches';
    const uploaded = await req
      .post(base + '/smart')
      .set(owner.headers)
      .attach('file', file, 'smart.xlsx')
      .expect(201);
    let batch = uploaded.body.data as BatchReviewDto;
    expect(batch).not.toHaveProperty('sourceFile');
    let url = base + '/' + batch.id;
    const digest = batch.workbookReview!.digest;
    const update = (op: Record<string, unknown>) =>
      req
        .put(url + '/review')
        .set(owner.headers)
        .send({ digest, updatedAt: batch.updatedAt, sheet: '接管', ...op });
    const submit = () =>
      req
        .post(url + '/confirm')
        .set(owner.headers)
        .query({ revision: batch.updatedAt });
    const other = await createMember(app, owner.headers, 'administrator');
    await req.get(url).set(other.headers).expect(404);
    const listed = await req.get(base).set(other.headers).expect(200);
    expect(JSON.stringify(listed.body)).not.toContain(batch.id);
    await submit().expect(409);
    await update({
      action: 'links',
      digest: 'invalid',
      confirmedLinks: 'yes',
    }).expect(409);
    await req
      .post(url + '/rows/rooms')
      .set(owner.headers)
      .send({ set: { roomNo: '001' } })
      .expect(400);
    const region = batch.workbookReview!.smart!.sheets[0].regions[0];
    const before = batch.updatedAt;
    const changed = await update({
      action: 'region',
      range: region?.range,
      nextRange: 'A1:G2',
      layout: 'row',
      header: 1,
      start: 2,
      target: 'apartments',
    }).expect(200);
    batch = changed.body.data as BatchReviewDto;
    await update({ action: 'links', updatedAt: before }).expect(409);
    const recordOp = {
      action: 'excludeRecord',
      range: 'A1:G2',
      record: batch.workbookReview!.smart!.sheets[0].regions[0].records[0].id,
    };
    batch = (await update(recordOp).expect(200)).body.data as BatchReviewDto;
    expect(batch.totalRows).toBe(0);
    batch = (await update(recordOp).expect(200)).body.data as BatchReviewDto;
    const record = batch.workbookReview!.smart!.sheets[0].regions[0].records[0];
    for (const f of record.fields.filter((x) => x.code)) {
      const op = {
        action: 'field',
        range: 'A1:G2',
        record: record.id,
        label: f.labels[0],
        field: f.selected,
      };
      await update({ ...op, ref: 'ZZ999' }).expect(400);
      batch = (await update({ ...op, ref: f.ref }).expect(200)).body
        .data as BatchReviewDto;
    }
    expect(
      batch.workbookReview!.smart!.sheets[0].regions[0].records[0].fields.find(
        (f) => f.label === '业主本人手机号码',
      ),
    ).toMatchObject({
      status: 'auto_accepted',
      selected: 'landlordPhone',
      ref: 'G2',
      semantic: { approved: true, target: 'apartments' },
    });
    expect(batch.rows?.apartments[0].landlordPhone).toBe('13900000001');
    expect(batch.errors).toEqual([]);
    expect(batch.rows?.apartments[0].rentAmount).toBe(5000);
    await submit().expect(409);
    batch = (await update({ action: 'links' }).expect(200)).body
      .data as BatchReviewDto;
    expect(batch.workbookReview!.issues).toEqual([]);
    const db = app.get(DataSource);
    // 即使持有甲已完成复核的批次号和准确版本，乙的同栋迁入权限也不能沿用确认。
    await req
      .post(url + '/confirm')
      .set(other.headers)
      .query({ revision: batch.updatedAt })
      .expect(409)
      .expect(({ body }) => expect(body.message).toContain('预览过期'));
    expect(
      await db.query(
        'SELECT id FROM master_leases WHERE "apartmentId" = (SELECT id FROM apartments WHERE name=$1)',
        ['合成公寓甲'],
      ),
    ).toHaveLength(0);
    await db.query('UPDATE import_batches SET "sourceFile"=$1 WHERE id=$2', [
      Buffer.from('changed'),
      batch.id,
    ]);
    await submit().expect(409);
    await db.query('UPDATE import_batches SET "sourceFile"=$1 WHERE id=$2', [
      file,
      batch.id,
    ]);
    // 相同原件的第二个预览尚未看到公寓，第一批提交后必须重新核对复用关系。
    const first = batch;
    batch = (
      await req
        .post(base + '/smart')
        .set(owner.headers)
        .attach('file', file, 'second.xlsx')
        .expect(201)
    ).body.data as BatchReviewDto;
    url = base + '/' + batch.id;
    batch = (
      await update({
        action: 'region',
        range: region?.range,
        nextRange: 'A1:G2',
        layout: 'row',
        header: 1,
        start: 2,
        target: 'apartments',
      }).expect(200)
    ).body.data as BatchReviewDto;
    const second = batch.workbookReview!.smart!.sheets[0].regions[0].records[0];
    for (const f of second.fields.filter((x) => x.code)) {
      batch = (
        await update({
          action: 'field',
          range: 'A1:G2',
          record: second.id,
          label: f.labels[0],
          field: f.selected,
          ref: f.ref,
        }).expect(200)
      ).body.data as BatchReviewDto;
    }
    batch = (await update({ action: 'links' }).expect(200)).body
      .data as BatchReviewDto;
    expect(batch.workbookReview!.issues).toEqual([]);
    await req
      .post(base + '/' + first.id + '/confirm')
      .set(owner.headers)
      .query({ revision: first.updatedAt })
      .expect(201);
    await submit().expect(409);
    batch = first;
    url = base + '/' + first.id;
    await submit().expect(400);
    expect(
      await db.query('SELECT name FROM apartments WHERE name=$1', [
        '合成公寓甲',
      ]),
    ).toHaveLength(1);
  });
});
