import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { createTestApp, createUserAndOrg, TestAccount } from './helpers';

describe('History Imports (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '导入测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  function buildBuffer(rows: unknown[][]): Buffer {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, sheet, '月度台账');
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  it('下载导入模板', async () => {
    await http()
      .get('/api/v1/staff/imports/history/template')
      .set(account.headers)
      .expect(200)
      .expect('Content-Type', /spreadsheet/);
  });

  it('预览并确认导入一条历史台账', async () => {
    const apartmentName = `导入公寓-${Date.now()}`;
    const tenantPhone = `13${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const buffer = buildBuffer([
      [
        '公寓名称',
        '房间号',
        '租客姓名',
        '租客手机号',
        '账单年月',
        '租约开始日期',
        '租约结束日期',
        '租金',
        '水费_上期读数',
        '水费_本期读数',
        '水费_单价',
        '水费_金额',
        '电费_上期读数',
        '电费_本期读数',
        '电费_单价',
        '电费_金额',
        '其他费用1_名称',
        '其他费用1_金额',
        '实收金额',
        '收款日期',
        '收款方式',
        '备注',
      ],
      [
        apartmentName,
        '101',
        '张三',
        tenantPhone,
        '2024-03',
        '2024-03-01',
        '2025-02-28',
        1500,
        120,
        130,
        5,
        50,
        500,
        600,
        1,
        100,
        '物业费',
        50,
        1650,
        '2024-03-05',
        '微信',
        '3月账单',
      ],
    ]);

    const preview = await http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .attach('file', buffer, 'history.xlsx')
      .expect(200);

    expect(preview.body.data.totalRows).toBe(1);
    expect(preview.body.data.validRows).toBe(1);
    expect(preview.body.data.invalidRows).toBe(0);

    const batchId = preview.body.data.batchId;

    const confirm = await http()
      .post('/api/v1/staff/imports/history/confirm')
      .set(account.headers)
      .send({ batchId })
      .expect(201);

    expect(confirm.body.data.successRows).toBe(1);
    expect(confirm.body.data.failedRows).toBe(0);
    expect(confirm.body.data.stats.apartments).toBe(1);
    expect(confirm.body.data.stats.rooms).toBe(1);
    expect(confirm.body.data.stats.tenants).toBe(1);
    expect(confirm.body.data.stats.leases).toBe(1);
    expect(confirm.body.data.stats.bills).toBe(1);
    expect(confirm.body.data.stats.payments).toBe(1);
  });

  it('错误数据应返回失败明细', async () => {
    const buffer = buildBuffer([
      [
        '公寓名称',
        '房间号',
        '租客姓名',
        '租客手机号',
        '账单年月',
        '租约开始日期',
        '租约结束日期',
        '租金',
      ],
      ['阳光花园', '101', '张三', '13800138000', '2024-03', '', '', -100],
    ]);

    const preview = await http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .attach('file', buffer, 'history.xlsx')
      .expect(200);

    expect(preview.body.data.invalidRows).toBeGreaterThan(0);

    await http()
      .get(`/api/v1/staff/imports/history/errors/${preview.body.data.batchId}`)
      .set(account.headers)
      .expect(200)
      .expect('Content-Type', /spreadsheet/);
  });
});
