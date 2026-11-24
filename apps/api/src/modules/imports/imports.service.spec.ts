import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { ImportsService } from './imports.service';
import {
  ImportBatch,
  ImportBatchKind,
  ImportBatchStatus,
} from './entities/import-batch.entity';
import type { MigrationBatchRows } from './types/migration-batch.type';
import type { ApartmentImportRow } from './types/apartment-row.type';
import type { ImportBatchRow } from './types/history-row.type';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Meter } from '../apartments/entities/meter.entity';
import { Bill } from '../bills/entities/bill.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { Lease } from '../leases/entities/lease.entity';
import { Room } from '../apartments/entities/room.entity';
import { Landlord } from '../landlords/entities/landlord.entity';
import { Tenant } from '../tenants/entities/tenant.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import { Expense } from '../expenses/entities/expense.entity';
import { Payment } from '../bills/entities/payment.entity';
import { Disbursement } from '../expenses/entities/disbursement.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import { LandlordDeposit } from '../master-leases/entities/landlord-deposit.entity';
import { WorkOrder } from '../work-orders/entities/work-order.entity';

const KIND = ImportBatchKind.MIGRATION;

const apartmentRow = (
  values: Partial<ApartmentImportRow> = {},
): ApartmentImportRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  apartmentName: '阳光公寓',
  landlordName: '李四',
  startDate: '2024-03-01',
  endDate: '2027-02-28',
  rentAmount: 5000,
  ...values,
});

const leaseRow = (values: Partial<ImportBatchRow> = {}): ImportBatchRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  roomNo: '0101',
  startDate: '2026-01-01',
  rentAmount: 1800,
  ...values,
});

const migrationRows = (
  overrides: Partial<MigrationBatchRows> = {},
): MigrationBatchRows => ({
  apartments: [apartmentRow()],
  leases: [leaseRow()],
  ...overrides,
});

const batch = (overrides: Partial<ImportBatch> = {}): ImportBatch =>
  ({
    id: 'batch-1',
    kind: KIND,
    fileName: '台账',
    status: ImportBatchStatus.PENDING,
    rows: migrationRows(),
    errors: [],
    warnings: [],
    result: null,
    totalRows: 2,
    failedRows: 0,
    ...overrides,
  }) as ImportBatch;

/** 数据源与解析/校验/导入依赖全部注入替身，服务逻辑直接驱动 */
const setup = (initial: ImportBatch = batch()) => {
  const batches = new Map<string, ImportBatch>([[initial.id, { ...initial }]]);
  const batchRepo = {
    save: jest.fn((value: Partial<ImportBatch> & { id?: string }) => {
      const created = { id: value.id ?? 'batch-2', ...value } as ImportBatch;
      batches.set(created.id, created);
      return created;
    }),
    update: jest.fn((id: string, patch: Partial<ImportBatch>) => {
      const found = batches.get(id);
      if (!found) throw new Error('批次不存在');
      Object.assign(found, patch);
    }),
    delete: jest.fn((id: string) => {
      batches.delete(id);
    }),
    findOne: jest.fn(
      ({
        where: { id, kind },
      }: {
        where: { id: string; kind?: ImportBatchKind };
      }) => {
        const found = batches.get(id);
        return found && (!kind || found.kind === kind) ? found : null;
      },
    ),
    findOneByOrFail: jest.fn(
      ({ id, kind }: { id: string; kind?: ImportBatchKind }) => {
        const found = batches.get(id);
        if (!found || (kind && found.kind !== kind))
          return Promise.reject(new Error('批次不存在'));
        return Promise.resolve(found);
      },
    ),
    find: jest.fn().mockResolvedValue([]),
    findBy: jest.fn().mockResolvedValue([]),
  };
  const manager = { getRepository: () => batchRepo, query: jest.fn() };
  const dataSource = {
    getRepository: () => batchRepo,
    transaction: jest.fn(
      (_mode: unknown, handler?: unknown): Promise<unknown> =>
        Promise.resolve(
          typeof _mode === 'function'
            ? _mode(manager)
            : (handler as (m: unknown) => unknown)(manager),
        ),
    ),
  } as unknown as DataSource;
  const parser = {
    parseMigrationWorkbook: jest.fn(),
    buildMigrationTemplate: jest.fn(),
    buildMigrationWorkbook: jest.fn(),
  };
  const apartmentValidator = { validate: jest.fn().mockReturnValue([]) };
  const leaseValidator = { validate: jest.fn().mockReturnValue([]) };
  const migrationImporter = {
    check: jest.fn().mockResolvedValue([]),
    execute: jest.fn(),
  };
  const service = new ImportsService(
    dataSource,
    parser as never,
    apartmentValidator as never,
    leaseValidator as never,
    migrationImporter as never,
    { record: jest.fn() } as never,
  );
  return {
    service,
    batches,
    batchRepo,
    parser,
    apartmentValidator,
    leaseValidator,
    migrationImporter,
  };
};

describe('ImportsService 行编辑（按工作表路由）', () => {
  it('在线编辑命中行并整体重校验', async () => {
    const { service, leaseValidator, migrationImporter } = setup();
    const result = await service.updateRow('batch-1', 'leases', 2, {
      rentAmount: '2000',
    });
    expect((result.rows as MigrationBatchRows).leases[0].rentAmount).toBe(2000);
    expect(
      (result.rows as MigrationBatchRows).apartments[0].apartmentCode,
    ).toBe('GY001');
    expect(leaseValidator.validate).toHaveBeenCalled();
    expect(migrationImporter.check).toHaveBeenCalled();
  });

  it('行号在各自工作表内独立顺延', async () => {
    const { service } = setup(
      batch({
        rows: migrationRows({
          leases: [leaseRow(), leaseRow({ rowNumber: 3 })],
        }),
      }),
    );
    const added = await service.addRow('batch-1', 'leases', { roomNo: '0102' });
    expect(
      (added.rows as MigrationBatchRows).leases.map((row) => row.rowNumber),
    ).toEqual([2, 3, 4]);
    // 公寓工作表不受租约行号影响，新行仍从 2 起
    const addedApartment = await service.addRow('batch-1', 'apartments', {
      apartmentCode: 'GY002',
      apartmentName: '月光公寓',
    });
    expect(
      (addedApartment.rows as MigrationBatchRows).apartments.map(
        (row) => row.rowNumber,
      ),
    ).toEqual([2, 3]);
  });

  it('支持仅含出租单元和期初账单的批次编辑与提交', async () => {
    const { service, migrationImporter } = setup(
      batch({ rows: { apartments: [], leases: [] } }),
    );
    migrationImporter.execute.mockResolvedValue({
      outcomes: { apartments: [], leases: [] },
      warnings: [],
    });
    await service.addRow('batch-1', 'rooms', {
      apartmentCode: 'GY001',
      roomNo: '101',
      status: '空置',
    });
    await service.addRow('batch-1', 'openingBills', { amount: '10' });
    const changed = await service.updateRow('batch-1', 'openingBills', 2, {
      amount: '12.5',
    });
    expect(changed.totalRows).toBe(2);
    expect((changed.rows as MigrationBatchRows).openingBills?.[0].amount).toBe(
      12.5,
    );
    await service.removeRow('batch-1', 'openingBills', 2);
    expect(await service.confirm('batch-1', 'op-1')).toMatchObject({
      rooms: 1,
      openingBills: 0,
    });
  });

  it('编辑公寓工作表走公寓列白名单，租约专有列被拒绝', async () => {
    const { service } = setup();
    await expect(
      service.updateRow('batch-1', 'apartments', 2, { roomNo: '0101' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.updateRow('batch-1', 'apartments', 2, { tenantName: '张三' }),
    ).rejects.toThrow(BadRequestException);
    const updated = await service.updateRow('batch-1', 'apartments', 2, {
      depositAmount: '6000',
    });
    expect(
      (updated.rows as MigrationBatchRows).apartments[0].depositAmount,
    ).toBe(6000);
  });

  it('值置空表示清除该列', async () => {
    const { service } = setup(
      batch({
        rows: migrationRows({ leases: [leaseRow({ tenantName: '张三' })] }),
      }),
    );
    const result = await service.updateRow('batch-1', 'leases', 2, {
      tenantName: null,
    });
    expect(
      (result.rows as MigrationBatchRows).leases[0].tenantName,
    ).toBeUndefined();
  });

  it('未知工作表与未知列直接拒绝', async () => {
    const { service } = setup();
    await expect(
      service.updateRow('batch-1', 'bogus', 2, { note: 'x' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.addRow('batch-1', 'leases', { hacker: 'x' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.updateRow('batch-1', 'leases', 2, { rentAmount: 'abc' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('删除行按工作表定位，另一工作表同号行不受影响', async () => {
    const { service } = setup();
    const result = await service.removeRow('batch-1', 'leases', 2);
    expect((result.rows as MigrationBatchRows).leases).toEqual([]);
    expect((result.rows as MigrationBatchRows).apartments).toHaveLength(1);
    await expect(service.removeRow('batch-1', 'leases', 2)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('已迁入批次不可编辑与清除', async () => {
    const { service } = setup(batch({ status: ImportBatchStatus.COMPLETED }));
    await expect(
      service.updateRow('batch-1', 'leases', 2, { note: 'x' }),
    ).rejects.toThrow(BadRequestException);
    await expect(service.removeBatch('batch-1')).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('ImportsService 批次创建', () => {
  it('上传解析双工作表并写入 MIGRATION 批次，随即完成首次校验', async () => {
    const {
      service,
      parser,
      apartmentValidator,
      leaseValidator,
      migrationImporter,
    } = setup();
    parser.parseMigrationWorkbook.mockReturnValue(migrationRows());
    const created = await service.createBatch(
      Buffer.alloc(0),
      '迁入台账.xlsx',
      'op-1',
    );
    expect(created.kind).toBe(KIND);
    expect(created.totalRows).toBe(2);
    expect(apartmentValidator.validate).toHaveBeenCalled();
    expect(leaseValidator.validate).toHaveBeenCalled();
    expect(migrationImporter.check).toHaveBeenCalled();
  });
});

describe('ImportsService.confirm', () => {
  it('存在校验错误时保存错误并拒绝提交，失败行数跨工作表合计', async () => {
    const { service, migrationImporter, batchRepo } = setup();
    migrationImporter.check.mockResolvedValue([
      {
        rowNumber: 2,
        sheet: 'apartments',
        field: 'address',
        message: '请填写公寓地址',
      },
      { rowNumber: 2, sheet: 'leases', field: 'roomNo', message: '房间被占用' },
    ]);
    await expect(service.confirm('batch-1', 'op-1')).rejects.toThrow(
      BadRequestException,
    );
    // 同一行号出现在两个工作表 = 两行失败
    expect(batchRepo.update).toHaveBeenCalledWith(
      'batch-1',
      expect.objectContaining({ failedRows: 2 }),
    );
  });

  it('校验错误按工作表打标后持久化', async () => {
    const { service, apartmentValidator, migrationImporter, batchRepo } =
      setup();
    apartmentValidator.validate.mockReturnValue([
      { rowNumber: 2, field: 'landlordName', message: '请填写房东姓名' },
    ]);
    migrationImporter.check.mockResolvedValue([]);
    await expect(service.confirm('batch-1', 'op-1')).rejects.toThrow(
      BadRequestException,
    );
    const saved = batchRepo.update.mock.calls.find(
      ([, patch]) => 'errors' in (patch as Record<string, unknown>),
    ) as unknown as [string, { errors: Array<{ sheet?: string }> }];
    expect(saved[1].errors[0].sheet).toBe('apartments');
  });

  it('全部通过后一次性落地：先公寓再租约，结果按双口径统计', async () => {
    const { service, migrationImporter } = setup(
      batch({
        rows: migrationRows({
          leases: [leaseRow(), leaseRow({ rowNumber: 3, leaseRef: 'ZL0001' })],
        }),
        totalRows: 3,
      }),
    );
    migrationImporter.execute.mockResolvedValue({
      outcomes: {
        apartments: [
          {
            rowNumber: 2,
            apartmentId: 'apt-1',
            masterLeaseId: 'ml-1',
            landlordId: 'll-1',
            apartmentCreated: true,
            landlordCreated: true,
          },
        ],
        leases: [
          { rowNumber: 2, leaseRef: 'ZL0009', leaseId: 'a', action: 'CREATED' },
          {
            rowNumber: 3,
            leaseRef: 'ZL0001',
            leaseId: 'b',
            action: 'UNCHANGED',
          },
        ],
      },
      warnings: [],
    });
    const result = await service.confirm('batch-1', 'op-1');
    expect(result).toEqual({
      rooms: 0,
      openingBills: 0,
      batchId: 'batch-1',
      apartments: {
        imported: 1,
        outcomes: [expect.objectContaining({ apartmentId: 'apt-1' })],
      },
      leases: {
        created: 1,
        updated: 0,
        unchanged: 1,
        outcomes: expect.any(Array),
      },
    });
    const saved = await service.getDetail('batch-1');
    expect(saved.status).toBe(ImportBatchStatus.COMPLETED);
    expect(saved.result).toMatchObject({
      apartments: [{ apartmentId: 'apt-1' }],
    });
  });
});

describe('ImportsService.exportSystemData', () => {
  const setupExport = (data: {
    apartments?: unknown[];
    leases?: unknown[];
    bills?: unknown[];
    meters?: unknown[];
    readings?: unknown[];
  }) => {
    const repoOf = (input: unknown[] | undefined) => {
      const pages = [input ?? []];
      if ((input?.length ?? 0) > 500) {
        pages[0] = input!.slice(0, 500);
        pages.push(input!.slice(500));
      }
      const find = jest.fn(() => Promise.resolve(pages.shift() ?? []));
      return {
        find,
        findBy: jest.fn().mockResolvedValue(input ?? []),
      };
    };
    const repos = new Map<unknown, ReturnType<typeof repoOf>>([
      [Apartment, repoOf(data.apartments)],
      [Room, repoOf([])],
      [Landlord, repoOf([])],
      [Tenant, repoOf([])],
      [MasterLease, repoOf([])],
      [Lease, repoOf(data.leases)],
      [Bill, repoOf(data.bills)],
      [Expense, repoOf([])],
      [Payment, repoOf([])],
      [Disbursement, repoOf([])],
      [Deposit, repoOf([])],
      [LandlordDeposit, repoOf([])],
      [Meter, repoOf(data.meters)],
      [MeterReading, repoOf(data.readings)],
      [WorkOrder, repoOf([])],
    ]);
    const dataSource = {
      getRepository: (entity: unknown) => repos.get(entity),
    } as unknown as DataSource;
    const parser = { buildSheetsWorkbook: jest.fn(() => Buffer.alloc(0)) };
    const service = new ImportsService(
      dataSource,
      parser as never,
      { validate: jest.fn() } as never,
      { validate: jest.fn() } as never,
      { check: jest.fn(), execute: jest.fn() } as never,
      { record: jest.fn() } as never,
    );
    return { service, parser, repos };
  };

  it('按领域组装全量工作表并交给解析器', async () => {
    const { service, parser } = setupExport({
      apartments: [{ id: 'apt-1', name: '阳光公寓', rooms: [{ id: 'r1' }] }],
      bills: [{ id: 'bill-1', leaseId: 'lease-1' }],
    });
    await service.exportSystemData('op-1');
    const sheets = (
      parser.buildSheetsWorkbook.mock as unknown as {
        calls: [{ name: string; rows: unknown[][] }[]][];
      }
    ).calls[0][0];
    expect(sheets.map((sheet) => sheet.name)).toEqual([
      'apartments',
      'rooms',
      'landlords',
      'tenants',
      'masterLeases',
      'leases',
      'bills',
      'expenses',
      'payments',
      'disbursements',
      'deposits',
      'landlordDeposits',
      'meters',
      'readings',
      'workOrders',
    ]);
    expect(sheets[0].rows[0]?.[0]).toBe('apt-1');
  });

  it('按 500 条 keyset 分批读取主表并加载账单关联', async () => {
    const apartments = Array.from({ length: 501 }, (_, index) => ({
      id: `apt-${String(index).padStart(4, '0')}`,
      name: `公寓${index}`,
    }));
    const { service, repos } = setupExport({
      apartments,
      bills: [
        { id: 'bill-1', leaseId: 'lease-1', lease: { roomId: 'room-1' } },
      ],
      meters: [{ id: 'meter-1' }],
      readings: [{ id: 'reading-1' }],
    });
    await service.exportSystemData('op-1');
    expect(repos.get(Apartment)!.find).toHaveBeenCalledTimes(2);
    expect(repos.get(Apartment)!.find).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({
          id: expect.objectContaining({ _value: 'apt-0499' }),
        }),
        take: 500,
      }),
    );
    expect(repos.get(Bill)!.find).toHaveBeenCalledWith(
      expect.objectContaining({
        relations: expect.objectContaining({ lease: expect.anything() }),
        take: 500,
      }),
    );
    expect(repos.get(Meter)!.find).toHaveBeenCalledWith(
      expect.objectContaining({
        relations: { room: true, apartment: true },
        take: 500,
      }),
    );
    expect(repos.get(MeterReading)!.find).toHaveBeenCalledWith(
      expect.objectContaining({
        relations: { meter: true, lease: true },
        take: 500,
      }),
    );
  });
});
