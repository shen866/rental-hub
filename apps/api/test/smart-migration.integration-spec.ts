import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { DataSource } from 'typeorm';
import type { WorkbookReviewDto } from '../src/modules/imports/dto/workbook-preview.dto';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import {
  enterFixture,
  switchToNewApartment,
  createTestApp,
  createUser,
} from './helpers';

describe('自有台账迁入', () => {
  let app: INestApplication;
  let owner: Awaited<ReturnType<typeof createUser>>;
  beforeAll(async () => {
    app = await createTestApp();
    owner = await createUser(app, 'owner');
  });
  afterAll(async () => {
    await app.close();
  });
  it('缺少必填映射仍创建草稿，补上来源房号后从同一文件重新生成行', async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['门牌', '房态'],
        ['001', '空置'],
      ]),
      '出租单元',
    );
    const file = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    const req = request(app.getHttpServer());
    const route = '/api/v1/staff/imports/migration/batches';
    const { body } = await req
      .post(route)
      .set(owner.headers)
      .attach('file', file, '房源.xlsx')
      .expect(201);
    const batch = body.data;
    expect(batch.rows.rooms).toEqual([{ rowNumber: 2, status: '空置' }]);
    expect(batch.workbookReview.issues[0]).toContain('房间号');
    const path = route + '/' + batch.id;
    await req
      .post(path + '/confirm')
      .set(owner.headers)
      .expect(400);
    const saved = await req
      .put(path + '/mapping')
      .set(owner.headers)
      .send({
        updatedAt: batch.updatedAt,
        digest: batch.workbookReview.digest,
        sheets: [
          { name: '出租单元', target: 'rooms', fields: ['roomNo', 'status'] },
        ],
      })
      .expect(200);
    expect(saved.body.data.workbookReview.issues).toEqual([]);
    expect(saved.body.data.rows.rooms[0].roomNo).toBe('001');
  });

  it('先解析文件中的租约详情和房间列表，再跨表核对缺房及租金错误', async () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['房号', '002'],
        ['月租', -100],
        ['起租日', '2026-01-01'],
        ['水表底数', 0],
        ['电表底数', 0],
        ['公寓编号', 'GY-ROUTE-TEST'],
      ]),
      '租约详情',
    );
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['房号', '房态'],
        ['001', '空置'],
      ]),
      '房间列表',
    );
    const file = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    const req = request(app.getHttpServer());
    const route = '/api/v1/staff/imports/migration/batches';
    const { body } = await req
      .post(route)
      .set(owner.headers)
      .attach('file', file, 'mixed.xlsx')
      .expect(201);
    const batch = body.data;
    expect(batch.workbookReview.sheets).toMatchObject([
      { layout: 'detail', suggestedTarget: 'leases' },
      { layout: 'list', suggestedTarget: 'rooms' },
    ]);
    expect(batch.workbookReview.issues).toEqual([]);
    expect(batch.rows.leases[0]).toMatchObject({
      roomNo: '002',
      rentAmount: -100,
    });
    expect(batch.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sheet: 'leases', field: 'rentAmount' }),
      ]),
    );
    expect(batch.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sheet: 'leases',
          field: 'roomNo',
          message: expect.stringContaining('002'),
        }),
      ]),
    );
    await req
      .post(route + '/' + batch.id + '/confirm')
      .set(owner.headers)
      .expect(400);
  });

  it('上传即生成草稿，映射可重新解析，替换失败保留原行，仅确认后接管当前公寓', async () => {
    enterFixture(app, owner.headers);
    await switchToNewApartment(app, owner.headers, '自有台账测试', '测试地址');
    const book = XLSX.utils.book_new();
    const today = startOfDay(businessDateStart());
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        [
          '公寓名',
          '业主姓名',
          '物业地址',
          '拿房起始日',
          '拿房到期日',
          '拿房租金',
        ],
        [
          '自有台账测试',
          '测试业主',
          '测试地址',
          today.subtract(1, 'month').format('YYYY-MM-DD'),
          today.add(1, 'year').format('YYYY-MM-DD'),
          3500,
        ],
      ]),
      '接管信息',
    );
    const file = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    const req = request(app.getHttpServer());
    const route = '/api/v1/staff/imports/migration';
    const db = app.get(DataSource);
    const apartments = () =>
      db.query("SELECT name FROM apartments WHERE name = '自有台账测试'");
    await req
      .post(route + '/batches')
      .attach('file', file, 'source.xlsx')
      .expect(401);
    const created = await req
      .post(route + '/batches')
      .set(owner.headers)
      .attach('file', file, 'source.xlsx')
      .expect(201);
    const batch = created.body.data;
    expect(batch).toMatchObject({
      status: 'PENDING',
      totalRows: 1,
      failedRows: 0,
    });
    expect(batch).not.toHaveProperty('sourceFile');
    const path = route + '/batches/' + batch.id;
    const { body } = await req.get(path).set(owner.headers).expect(200);
    const review = body.data.workbookReview as WorkbookReviewDto;
    expect(review.mapping[0].target).toBe('apartments');
    const fields = [...review.mapping[0].fields];
    [fields[0], fields[1]] = [fields[1], fields[0]];
    const revised = {
      digest: review.digest,
      updatedAt: body.data.updatedAt,
      sheets: [{ ...review.mapping[0], fields }],
    };
    // 修改映射不能把另一个公寓的档案写入当前会话。
    await req
      .put(path + '/mapping')
      .set(owner.headers)
      .send(revised)
      .expect(400);
    const saved = await req
      .put(path + '/mapping')
      .set(owner.headers)
      .send({ ...revised, sheets: review.mapping })
      .expect(200);
    await req
      .put(path + '/mapping')
      .set(owner.headers)
      .send({ ...revised, sheets: review.mapping })
      .expect(409);
    await req
      .put(path + '/mapping')
      .set(owner.headers)
      .send({
        ...revised,
        updatedAt: saved.body.data.updatedAt,
        digest: 'wrong',
      })
      .expect(400);
    const detail = await req.get(path).set(owner.headers).expect(200);
    expect(detail.body.data.rows).toEqual(saved.body.data.rows);
    expect(detail.body.data.workbookReview.mapping).toEqual(review.mapping);
    await req
      .post(path + '/file')
      .set(owner.headers)
      .attach('file', Buffer.from('bad'), 'bad.xlsx')
      .expect(400);
    const replacement = await req
      .post(path + '/file')
      .set(owner.headers)
      .attach('file', file, 'replace.xlsx')
      .expect(201);
    expect(replacement.body.data.rows).toEqual(batch.rows);
    expect(await apartments()).toHaveLength(1);
    await req
      .post(path + '/confirm')
      .set(owner.headers)
      .expect(201);
    expect(await apartments()).toHaveLength(1);
    await req
      .put(path + '/mapping')
      .set(owner.headers)
      .send(revised)
      .expect(400);
    await req
      .post(path + '/file')
      .set(owner.headers)
      .attach('file', file, 'late.xlsx')
      .expect(400);
  });
});
