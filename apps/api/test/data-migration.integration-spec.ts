import type { INestApplication } from '@nestjs/common';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { ImportsService } from '../src/modules/imports/imports.service';
import { HistoryExcelParser } from '../src/modules/imports/parsers/history-excel.parser';
import { createTestApp, createUser } from './helpers';

describe('经营台账迁移', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('整批关联新租约与应收，导出保留房态、余额、表底及编号，再次提交拒绝重复接管', async () => {
    const { userId } = await createUser(app, 'owner');
    const service = app.get(ImportsService);
    const parser = app.get(HistoryExcelParser);
    const today = startOfDay(businessDateStart());
    const startDate = today.subtract(2, 'month').format('YYYY-MM-DD');
    const endDate = today.add(1, 'year').format('YYYY-MM-DD');
    const apartmentCode = 'GY001';
    const roomNo = '001';
    const file = parser.buildMigrationWorkbook({
      apartments: [
        {
          rowNumber: 2,
          apartmentCode,
          apartmentName: '迁移公寓',
          address: '测试地址',
          landlordName: '测试房东',
          startDate,
          endDate,
          rentAmount: 5000,
        },
      ],
      rooms: [{ rowNumber: 2, apartmentCode, roomNo, status: '已租' }],
      leases: [
        {
          rowNumber: 2,
          apartmentCode,
          roomNo,
          newLeaseRef: 'ZL0042',
          rentCycle: '季付',
          additionalFees: JSON.stringify([{ name: '电梯费', amount: 25 }]),
          autoRenew: '否',
          startDate,
          endDate,
          rentAmount: 1500,
          waterUnitPrice: 4,
          powerUnitPrice: 1,
          waterBaseline: 0,
          powerBaseline: 12,
        },
      ],
      openingBills: [
        {
          rowNumber: 2,
          direction: '应收',
          leaseRef: 'ZL0042',
          billType: '租金',
          amount: 1500,
          settledAmount: 300,
          period: startDate,
          dueDate: startDate,
        },
      ],
    });
    const batch = await service.createBatch(file, '迁移.xlsx', userId);
    expect(batch.errors).toEqual([]);
    await service.confirm(batch.id, userId);
    const exported = await service.exportSystemData(userId);
    const rows = parser.parseMigrationWorkbook(exported);
    expect(rows.rooms?.[0]).toMatchObject({ roomNo, status: '已租' });
    expect(rows.leases[0]).toMatchObject({
      newLeaseRef: 'ZL0042',
      rentCycle: 'QUARTERLY',
      autoRenew: '否',
      additionalFees: JSON.stringify([
        { name: '电梯费', amount: 25, type: null },
      ]),
      waterBaseline: 0,
      powerBaseline: 12,
    });
    expect(rows.openingBills?.[0]).toMatchObject({
      leaseRef: 'ZL0042',
      amount: 1500,
      settledAmount: 300,
    });
    const billFile = parser.buildMigrationWorkbook({
      apartments: [],
      leases: [],
      openingBills: rows.openingBills,
    });
    const repeatedBill = await service.createBatch(
      billFile,
      '重复账单.xlsx',
      userId,
    );
    expect(repeatedBill.errors).toContainEqual(
      expect.objectContaining({ field: 'sourceBillId' }),
    );
    const repeat = await service.createBatch(exported, '再次导入.xlsx', userId);
    expect(repeat.failedRows).toBeGreaterThan(0);
    await expect(service.confirm(repeat.id, userId)).rejects.toThrow(
      '未通过校验',
    );
  });
});
