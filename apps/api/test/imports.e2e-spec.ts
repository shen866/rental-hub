import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import * as XLSX from 'xlsx';
import {
  Apartment,
  ApartmentStatus,
} from '../src/modules/apartments/entities/apartment.entity';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { BillItem } from '../src/modules/bills/entities/bill-item.entity';
import { MeterReading } from '../src/modules/bills/entities/meter-reading.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import {
  Deposit,
  DepositStatus,
} from '../src/modules/leases/entities/deposit.entity';
import { LeaseFee } from '../src/modules/leases/entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
} from '../src/modules/leases/entities/lease.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import {
  createTestApp,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

const LEASE_HEADERS = [
  '公寓名称',
  '房间号',
  '租客姓名',
  '租客手机号',
  '租约开始日期',
  '租约结束日期',
  '租金',
  '管理费',
  '网费',
  '卫生费',
  '押金',
  '钥匙押金',
  '水费单价',
  '电费单价',
  '备注',
];

const READING_HEADERS = [
  '公寓名称',
  '房间号',
  '抄表日期',
  '水表读数',
  '电表读数',
  '备注',
];

/** 与 BillingEngine.getBillingDatesThrough 相同的出账日推算（月付、ACTIVE、未到期） */
function billingDatesOf(start: dayjs.Dayjs, today: dayjs.Dayjs): dayjs.Dayjs[] {
  const dates: dayjs.Dayjs[] = [];
  let cursor = start;
  while (!cursor.isAfter(today, 'day')) {
    dates.push(cursor);
    cursor = cursor.add(1, 'month');
  }
  return dates;
}

/** 数据库 date 列读回为本地零点，按本地日历还原 */
const dbDateKey = (date: Date | string): string =>
  dayjs(date).format('YYYY-MM-DD');

describe('History Imports (e2e)', () => {
  let app: INestApplication;
  let account: TestAccount;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '导入测试');
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  function buildImportBuffer(
    leaseRows: unknown[][],
    readingRows: unknown[][],
  ): Buffer {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([LEASE_HEADERS, ...leaseRows]),
      '租约台账',
    );
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([READING_HEADERS, ...readingRows]),
      '抄表记录',
    );
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  /** 创建公寓并直接置为已交付（导入要求公寓已存在且状态正常） */
  async function createDeliveredApartment(name: string): Promise<string> {
    const res = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name, address: '导入路 1 号' })
      .expect(201);
    await dataSource
      .getRepository(Apartment)
      .update(res.body.data.id, { status: ApartmentStatus.DELIVERED });
    return res.body.data.id;
  }

  const uploadPreview = (buffer: Buffer) =>
    http()
      .post('/api/v1/staff/imports/history/preview')
      .set(account.headers)
      .attach('file', buffer, 'history.xlsx')
      .expect(200);

  const confirmImport = (batchId: string, generateBills?: boolean) =>
    http()
      .post('/api/v1/staff/imports/history/confirm')
      .set(account.headers)
      .send({ batchId, generateBills })
      .expect(201);

  it('下载导入模板（含三个 Sheet）', async () => {
    const res = await http()
      .get('/api/v1/staff/imports/history/template')
      .set(account.headers)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200)
      .expect('Content-Type', /spreadsheet/);

    const workbook = XLSX.read(res.body as unknown as Buffer, {
      type: 'buffer',
    });
    expect(workbook.SheetNames).toEqual(
      expect.arrayContaining(['租约台账', '抄表记录', '填写说明']),
    );
  });

  it('预览统计与双 Sheet 预览行正确', async () => {
    const apartmentName = `预览公寓-${Date.now()}`;
    await createDeliveredApartment(apartmentName);

    const today = dayjs.utc();
    const start = today.subtract(3, 'month').startOf('month');
    const billingDates = billingDatesOf(start, today);
    const phone = randomPhone();
    const leaseRow = [
      apartmentName,
      '101',
      '张三',
      phone,
      start.format('YYYY-MM-DD'),
      start.add(5, 'month').format('YYYY-MM-DD'),
      1500,
      50,
      30,
      20,
      1500,
      100,
      5,
      1,
      '',
    ];
    const readingRows = billingDates.map((d, i) => [
      apartmentName,
      '101',
      (i === 0 ? d : d.subtract(1, 'day')).format('YYYY-MM-DD'),
      100 + i * 10,
      500 + i * 50,
      '',
    ]);

    const preview = await uploadPreview(
      buildImportBuffer([leaseRow], readingRows),
    );

    expect(preview.body.data.invalidRows).toBe(0);
    expect(preview.body.data.validRows).toBe(1 + readingRows.length);
    expect(preview.body.data.stats).toMatchObject({
      rooms: 1,
      tenants: 1,
      leases: 1,
      deposits: 2,
      meterReadings: readingRows.length,
      estimatedBills: billingDates.length + 2,
    });
    expect(preview.body.data.previewRows.leases).toHaveLength(1);
    expect(preview.body.data.previewRows.leases[0]['公寓名称']).toBe(
      apartmentName,
    );
    expect(preview.body.data.previewRows.readings).toHaveLength(
      readingRows.length,
    );
    expect(preview.body.data.previewRows.readings[0]['水表读数']).toBe(100);
  });

  it('确认导入全链路：租约/费用/押金/抄表/账单/收款落库并全部结清', async () => {
    const apartmentName = `全链路公寓-${Date.now()}`;
    const apartmentId = await createDeliveredApartment(apartmentName);

    const today = dayjs.utc();
    const start = today.subtract(3, 'month').startOf('month');
    const endDate = start.add(5, 'month');
    const billingDates = billingDatesOf(start, today);
    const phone = randomPhone();

    const leaseRow = [
      apartmentName,
      '201',
      '李雷',
      phone,
      start.format('YYYY-MM-DD'),
      endDate.format('YYYY-MM-DD'),
      1500,
      50,
      30,
      20,
      1500,
      100,
      5,
      1,
      '历史租约',
    ];
    // 每个出账周期起止边界各一条读数（首期出账日 = 起租日初始读数）
    const readingRows = billingDates.map((d, i) => [
      apartmentName,
      '201',
      (i === 0 ? d : d.subtract(1, 'day')).format('YYYY-MM-DD'),
      100 + i * 10,
      500 + i * 50,
      '',
    ]);

    const preview = await uploadPreview(
      buildImportBuffer([leaseRow], readingRows),
    );
    expect(preview.body.data.invalidRows).toBe(0);

    const confirm = await confirmImport(preview.body.data.batchId);
    const stats = confirm.body.data.stats;
    expect(stats).toMatchObject({
      rooms: 1,
      tenants: 1,
      leases: 1,
      deposits: 2,
      meters: 2,
      meterReadings: readingRows.length * 2,
      bills: billingDates.length + 2,
      payments: billingDates.length + 2,
    });

    // 房间 / 租客 / 租约
    const room = await dataSource.getRepository(Room).findOneByOrFail({
      apartmentId,
      roomNo: '201',
    });
    expect(room.status).toBe(RoomStatus.OCCUPIED);
    const tenant = await dataSource
      .getRepository(Tenant)
      .findOneByOrFail({ phone });
    const lease = await dataSource.getRepository(Lease).findOneOrFail({
      where: { roomId: room.id },
      relations: { fees: true },
    });
    expect(lease.status).toBe(LeaseStatus.ACTIVE);
    expect(lease.tenantId).toBe(tenant.id);
    expect(dbDateKey(lease.startDate)).toBe(start.format('YYYY-MM-DD'));
    expect(dbDateKey(lease.endDate!)).toBe(endDate.format('YYYY-MM-DD'));
    expect(Number(lease.rentAmount)).toBe(1500);
    expect(Number(lease.waterUnitPrice)).toBe(5);

    // 附加费用
    const fees = await dataSource.getRepository(LeaseFee).findBy({
      leaseId: lease.id,
    });
    expect(fees).toHaveLength(3);
    const feeAmount = (name: string) =>
      Number(fees.find((f) => f.name === name)?.amount);
    expect(feeAmount('管理费')).toBe(50);
    expect(feeAmount('卫生费')).toBe(20);
    expect(feeAmount('网费')).toBe(30);

    // 押金：两笔，均已 PAID（收款后 Deposit 同步）
    const deposits = await dataSource.getRepository(Deposit).findBy({
      leaseId: lease.id,
    });
    expect(deposits).toHaveLength(2);
    for (const deposit of deposits) {
      expect(deposit.status).toBe(DepositStatus.PAID);
    }

    // 抄表记录
    const readings = await dataSource.getRepository(MeterReading).findBy({
      leaseId: lease.id,
    });
    expect(readings).toHaveLength(readingRows.length * 2);

    // 账单：全部由引擎生成且已结清
    const bills = await dataSource.getRepository(Bill).find({
      where: { leaseId: lease.id },
      relations: { items: true },
    });
    expect(bills).toHaveLength(billingDates.length + 2);
    for (const bill of bills) {
      expect(bill.status).toBe(BillStatus.PAID);
      expect(Number(bill.totalAmount)).toBeGreaterThan(0);
      expect(Number(bill.paidAmount)).toBe(Number(bill.totalAmount));
    }

    // 第二期账单：租金 + 附加费 + 水电（读数差 × 单价）
    const secondBillingDate = billingDates[1].format('YYYY-MM-DD');
    const secondBill = bills.find(
      (b) => dbDateKey(b.billingDate) === secondBillingDate,
    )!;
    const itemAmount = (name: string) =>
      Number(secondBill.items.find((i: BillItem) => i.name === name)?.amount);
    expect(itemAmount('房租')).toBe(1500);
    expect(itemAmount('管理费')).toBe(50);
    expect(itemAmount('水费')).toBe(10 * 5);
    expect(itemAmount('电费')).toBe(50 * 1);
    expect(Number(secondBill.totalAmount)).toBe(1500 + 50 + 30 + 20 + 50 + 50);

    // 收款记录：每单一笔 OTHER
    const payments = await dataSource.getRepository(Payment).find({
      where: { billId: secondBill.id },
    });
    expect(payments).toHaveLength(1);
    expect(payments[0].method).toBe('OTHER');
  });

  it('重叠租约按提前退租裁剪，状态翻转正确', async () => {
    const apartmentName = `重叠公寓-${Date.now()}`;
    const apartmentId = await createDeliveredApartment(apartmentName);

    const today = dayjs.utc();
    const firstStart = today.subtract(4, 'month').startOf('month');
    const secondStart = today.subtract(2, 'month').startOf('month');
    const clippedFirstEnd = secondStart.subtract(1, 'day');

    const leaseRows = [
      [
        apartmentName,
        '301',
        '韩梅',
        randomPhone(),
        firstStart.format('YYYY-MM-DD'),
        firstStart.add(6, 'month').format('YYYY-MM-DD'),
        1200,
        '',
        '',
        '',
        1200,
        '',
        1,
        1,
        '',
      ],
      [
        apartmentName,
        '301',
        ' Jim ',
        randomPhone(),
        secondStart.format('YYYY-MM-DD'),
        secondStart.add(6, 'month').format('YYYY-MM-DD'),
        1300,
        '',
        '',
        '',
        1300,
        '',
        1,
        1,
        '',
      ],
    ];
    // 读数覆盖两段租约的全部后付周期边界：每个出账日及其前一天各一条
    const readingDateSet = new Set<string>();
    for (const dates of [
      billingDatesOf(firstStart, clippedFirstEnd),
      billingDatesOf(secondStart, today),
    ]) {
      dates.forEach((d, i) => {
        readingDateSet.add(d.format('YYYY-MM-DD'));
        if (i > 0)
          readingDateSet.add(d.subtract(1, 'day').format('YYYY-MM-DD'));
      });
    }
    const readingRows = [...readingDateSet]
      .sort()
      .map((d, i) => [apartmentName, '301', d, 10 + i * 10, 100 + i * 100, '']);

    const preview = await uploadPreview(
      buildImportBuffer(leaseRows, readingRows),
    );
    expect(preview.body.data.invalidRows).toBe(0);
    // 预览中前段租约结束日期已裁剪
    const firstPreview = preview.body.data.previewRows.leases.find(
      (row: Record<string, unknown>) => row['租金'] === 1200,
    );
    expect(firstPreview['租约结束日期']).toBe(
      clippedFirstEnd.format('YYYY-MM-DD'),
    );

    const confirm = await confirmImport(preview.body.data.batchId);
    expect(confirm.body.data.stats.leases).toBe(2);

    const room = await dataSource.getRepository(Room).findOneByOrFail({
      apartmentId,
      roomNo: '301',
    });
    expect(room.status).toBe(RoomStatus.OCCUPIED);

    const leases = await dataSource.getRepository(Lease).find({
      where: { roomId: room.id },
      order: { startDate: 'ASC' },
    });
    expect(leases).toHaveLength(2);
    // 前段：裁剪到后段开始前一天，且早于今天 → TERMINATED
    expect(dbDateKey(leases[0].endDate!)).toBe(
      clippedFirstEnd.format('YYYY-MM-DD'),
    );
    expect(leases[0].status).toBe(LeaseStatus.TERMINATED);
    expect(leases[0].terminatedAt).not.toBeNull();
    // 后段：最新一段且未到期 → ACTIVE
    expect(leases[1].status).toBe(LeaseStatus.ACTIVE);

    // 两段租约各自出账且全部结清
    const firstBills = await dataSource
      .getRepository(Bill)
      .findBy({ leaseId: leases[0].id });
    const secondBills = await dataSource
      .getRepository(Bill)
      .findBy({ leaseId: leases[1].id });
    expect(firstBills).toHaveLength(
      billingDatesOf(firstStart, clippedFirstEnd).length + 1,
    );
    expect(secondBills).toHaveLength(
      billingDatesOf(secondStart, today).length + 1,
    );
    for (const bill of [...firstBills, ...secondBills]) {
      expect(bill.status).toBe(BillStatus.PAID);
    }
  });

  it('结束日期已到的租约自动续租为不定期，保持占用并持续出账到导入日', async () => {
    const apartmentName = `到期续租公寓-${Date.now()}`;
    const apartmentId = await createDeliveredApartment(apartmentName);
    const phone = randomPhone();

    const today = dayjs.utc();
    const start = today.subtract(4, 'month').startOf('month');
    const endDate = start.add(3, 'month').subtract(1, 'day'); // 已到期（早于今天）
    const billingDates = billingDatesOf(start, today);

    const leaseRow = [
      apartmentName,
      '601',
      '周八',
      phone,
      start.format('YYYY-MM-DD'),
      endDate.format('YYYY-MM-DD'),
      1500,
      '',
      '',
      '',
      '',
      '',
      1,
      1,
      '',
    ];
    // 读数覆盖起租日到导入日（含续租期）
    const readingRows = billingDates.map((d, i) => [
      apartmentName,
      '601',
      (i === 0 ? d : d.subtract(1, 'day')).format('YYYY-MM-DD'),
      100 + i * 10,
      500 + i * 50,
      '',
    ]);

    const preview = await uploadPreview(
      buildImportBuffer([leaseRow], readingRows),
    );
    expect(preview.body.data.invalidRows).toBe(0);

    const confirm = await confirmImport(preview.body.data.batchId);
    expect(confirm.body.data.stats.leases).toBe(1);
    // 出账延续到导入日：历史账期 + 续租期账期，全部记为已收
    expect(confirm.body.data.stats.bills).toBe(billingDates.length);
    expect(confirm.body.data.stats.payments).toBe(billingDates.length);

    // 房间保持占用
    const room = await dataSource.getRepository(Room).findOneByOrFail({
      apartmentId,
      roomNo: '601',
    });
    expect(room.status).toBe(RoomStatus.OCCUPIED);

    // 租约转为不定期：endDate 清空，原结束日落 originalEndDate 留痕
    const lease = await dataSource.getRepository(Lease).findOneOrFail({
      where: { roomId: room.id },
    });
    expect(lease.status).toBe(LeaseStatus.ACTIVE);
    expect(lease.endDate).toBeNull();
    expect(dbDateKey(lease.originalEndDate!)).toBe(
      endDate.format('YYYY-MM-DD'),
    );
    expect(lease.autoRenewedAt).not.toBeNull();

    // 续租期（结束日之后）的读数也归属到续租后的租约，而非 leaseId 悬空
    const readings = await dataSource.getRepository(MeterReading).find({
      where: { leaseId: lease.id },
    });
    expect(readings).toHaveLength(readingRows.length * 2);
    const renewalReadings = readings.filter(
      (r) => dbDateKey(r.readingDate) > endDate.format('YYYY-MM-DD'),
    );
    expect(renewalReadings.length).toBeGreaterThan(0);
    for (const r of renewalReadings) {
      expect(r.leaseId).toBe(lease.id);
    }

    // 全部账期（历史 + 续租期）落库并结清
    const bills = await dataSource.getRepository(Bill).find({
      where: { leaseId: lease.id },
    });
    expect(bills).toHaveLength(billingDates.length);
    for (const bill of bills) {
      expect(bill.status).toBe(BillStatus.PAID);
    }
  });

  it('读数覆盖不齐时仅生成读数完整的账单，不阻断导入', async () => {
    const apartmentName = `缺读数公寓-${Date.now()}`;
    const apartmentId = await createDeliveredApartment(apartmentName);
    const phone = randomPhone();

    const today = dayjs.utc();
    const start = today.subtract(3, 'month').startOf('month');
    const leaseRow = [
      apartmentName,
      '401',
      '赵六',
      phone,
      start.format('YYYY-MM-DD'),
      start.add(5, 'month').format('YYYY-MM-DD'),
      1500,
      '',
      '',
      '',
      '',
      '',
      1,
      1,
      '',
    ];
    // 只有起租日初始读数，后续周期无读数
    const readingRows = [
      [apartmentName, '401', start.format('YYYY-MM-DD'), 100, 500, ''],
    ];

    const preview = await uploadPreview(
      buildImportBuffer([leaseRow], readingRows),
    );
    expect(preview.body.data.invalidRows).toBe(0);

    const batchId = preview.body.data.batchId;
    const confirm = await confirmImport(batchId);
    expect(confirm.body.data.successRows).toBe(1 + readingRows.length);
    expect(confirm.body.data.failedRows).toBe(0);
    expect(confirm.body.data.stats.bills).toBe(1);
    expect(confirm.body.data.stats.payments).toBe(1);

    // 房间与首期账单已落库
    const room = await dataSource.getRepository(Room).findOneByOrFail({
      apartmentId,
      roomNo: '401',
    });
    expect(room.status).toBe(RoomStatus.OCCUPIED);

    const lease = await dataSource.getRepository(Lease).findOneOrFail({
      where: { roomId: room.id },
    });
    const bills = await dataSource.getRepository(Bill).findBy({
      leaseId: lease.id,
    });
    expect(bills).toHaveLength(1);
    expect(bills[0].status).toBe(BillStatus.PAID);
  });

  it('generateBills=false 时仅导入基础数据，押金直接记为已收，不生成账单', async () => {
    const apartmentName = `不生成账单公寓-${Date.now()}`;
    const apartmentId = await createDeliveredApartment(apartmentName);
    const phone = randomPhone();

    const today = dayjs.utc();
    const start = today.subtract(2, 'month').startOf('month');
    const leaseRow = [
      apartmentName,
      '501',
      '钱七',
      phone,
      start.format('YYYY-MM-DD'),
      start.add(5, 'month').format('YYYY-MM-DD'),
      1500,
      50,
      '',
      '',
      1500,
      '',
      5,
      1,
      '',
    ];
    const readingRows = [
      [apartmentName, '501', start.format('YYYY-MM-DD'), 100, 500, ''],
    ];

    const preview = await uploadPreview(
      buildImportBuffer([leaseRow], readingRows),
    );
    expect(preview.body.data.invalidRows).toBe(0);

    const batchId = preview.body.data.batchId;
    const confirm = await confirmImport(batchId, false);
    expect(confirm.body.data.successRows).toBe(1 + readingRows.length);
    expect(confirm.body.data.failedRows).toBe(0);
    expect(confirm.body.data.stats).toMatchObject({
      rooms: 1,
      tenants: 1,
      leases: 1,
      deposits: 1,
      bills: 0,
      payments: 0,
      meters: 2,
      meterReadings: readingRows.length * 2,
    });

    // 基础数据已落库，租约激活、房间占用
    const room = await dataSource.getRepository(Room).findOneByOrFail({
      apartmentId,
      roomNo: '501',
    });
    expect(room.status).toBe(RoomStatus.OCCUPIED);

    const lease = await dataSource.getRepository(Lease).findOneOrFail({
      where: { roomId: room.id },
      relations: { fees: true },
    });
    expect(lease.status).toBe(LeaseStatus.ACTIVE);
    expect(lease.fees).toHaveLength(1);

    // 押金已记录并标记为已收（无账单关联），无账单、无收款
    const deposits = await dataSource.getRepository(Deposit).findBy({
      leaseId: lease.id,
    });
    expect(deposits).toHaveLength(1);
    expect(deposits[0]).toMatchObject({
      type: 'ROOM',
      amount: 1500,
      status: DepositStatus.PAID,
      paidAmount: 1500,
      billId: null,
    });
    const bills = await dataSource.getRepository(Bill).findBy({
      leaseId: lease.id,
    });
    expect(bills).toHaveLength(0);
  });

  it('租客信息留空时自动生成占位租客并正常导入', async () => {
    const apartmentName = `占位租客公寓-${Date.now()}`;
    await createDeliveredApartment(apartmentName);

    const today = dayjs.utc();
    const start = today.subtract(2, 'month').startOf('month');
    const billingDates = billingDatesOf(start, today);
    const leaseRow = [
      apartmentName,
      '101',
      '',
      '',
      start.format('YYYY-MM-DD'),
      start.add(5, 'month').format('YYYY-MM-DD'),
      1500,
      '',
      '',
      '',
      '',
      '',
      1,
      1,
      '',
    ];
    const readingRows = billingDates.map((d, i) => [
      apartmentName,
      '101',
      (i === 0 ? d : d.subtract(1, 'day')).format('YYYY-MM-DD'),
      100 + i * 10,
      500 + i * 50,
      '',
    ]);

    const preview = await uploadPreview(
      buildImportBuffer([leaseRow], readingRows),
    );
    expect(preview.body.data.invalidRows).toBe(0);
    expect(preview.body.data.stats.tenants).toBe(1);

    const confirm = await confirmImport(preview.body.data.batchId);
    expect(confirm.body.data.successRows).toBe(1 + readingRows.length);

    const leases = await dataSource.getRepository(Lease).find({
      where: { room: { apartment: { name: apartmentName } } },
      relations: { tenant: true, room: { apartment: true } },
    });
    expect(leases).toHaveLength(1);
    expect(leases[0].tenant.isPlaceholder).toBe(true);
    expect(leases[0].tenant.name).toContain('待补录');
    expect(leases[0].tenant.phone).toMatch(/^1990000\d{4}$/);
  });

  it('公寓不存在时预览报错', async () => {
    const today = dayjs.utc();
    const start = today.subtract(1, 'month').startOf('month');
    const leaseRow = [
      `不存在公寓-${Date.now()}`,
      '101',
      '张三',
      randomPhone(),
      start.format('YYYY-MM-DD'),
      start.add(5, 'month').format('YYYY-MM-DD'),
      1500,
      '',
      '',
      '',
      '',
      '',
      1,
      1,
      '',
    ];
    const preview = await uploadPreview(buildImportBuffer([leaseRow], []));
    expect(preview.body.data.invalidRows).toBeGreaterThan(0);
    expect(
      preview.body.data.errors.some((e: { message: string }) =>
        e.message.includes('不存在'),
      ),
    ).toBe(true);
  });
});
