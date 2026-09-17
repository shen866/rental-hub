import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { ImportsService } from './imports.service';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import type { ImportBatchRow } from './types/history-row.type';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Meter } from '../apartments/entities/meter.entity';
import { Bill } from '../bills/entities/bill.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { Lease } from '../leases/entities/lease.entity';

const row = (values: Partial<ImportBatchRow> = {}): ImportBatchRow => ({
  rowNumber: 2,
  apartmentName: '阳光公寓',
  roomNo: '0101',
  startDate: '2026-01-01',
  rentAmount: 1800,
  ...values,
});

const batch = (overrides: Partial<ImportBatch> = {}): ImportBatch =>
  ({
    id: 'batch-1',
    fileName: '台账',
    status: ImportBatchStatus.PENDING,
    rows: [row()],
    errors: [],
    warnings: [],
    result: null,
    totalRows: 1,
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
      ({ where: { id } }: { where: { id: string } }) => batches.get(id) ?? null,
    ),
    findOneByOrFail: jest.fn(({ id }: { id: string }) => {
      const found = batches.get(id);
      if (!found) return Promise.reject(new Error('批次不存在'));
      return Promise.resolve(found);
    }),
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
  const parser = { parse: jest.fn(), buildWorkbook: jest.fn() };
  const validator = { validate: jest.fn().mockReturnValue([]) };
  const importer = {
    check: jest.fn().mockResolvedValue([]),
    execute: jest.fn(),
  };
  const service = new ImportsService(
    dataSource,
    parser as never,
    validator as never,
    importer as never,
  );
  return { service, batches, batchRepo, parser, validator, importer };
};

describe('ImportsService 行编辑', () => {
  it('在线编辑命中行并整体重校验', async () => {
    const { service, importer, validator } = setup();
    const result = await service.updateRow('batch-1', 2, {
      rentAmount: '2000',
    });
    expect(result.rows?.[0].rentAmount).toBe(2000);
    expect(validator.validate).toHaveBeenCalled();
    expect(importer.check).toHaveBeenCalled();
  });

  it('值置空表示清除该列', async () => {
    const { service } = setup(batch({ rows: [row({ tenantName: '张三' })] }));
    const result = await service.updateRow('batch-1', 2, { tenantName: null });
    expect(result.rows?.[0].tenantName).toBeUndefined();
  });

  it('未知列与非法数字直接拒绝', async () => {
    const { service } = setup();
    await expect(
      service.updateRow('batch-1', 2, { hacker: 'x' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.updateRow('batch-1', 2, { rentAmount: 'abc' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('已迁入批次不可编辑与清除', async () => {
    const { service } = setup(batch({ status: ImportBatchStatus.COMPLETED }));
    await expect(
      service.updateRow('batch-1', 2, { note: 'x' }),
    ).rejects.toThrow(BadRequestException);
    await expect(service.removeBatch('batch-1')).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('ImportsService.confirm', () => {
  it('存在校验错误时保存错误并拒绝提交', async () => {
    const { service, importer, batchRepo } = setup();
    importer.check.mockResolvedValue([
      { rowNumber: 2, field: 'roomNo', message: '房间被占用' },
    ]);
    await expect(service.confirm('batch-1', 'op-1')).rejects.toThrow(
      BadRequestException,
    );
    expect(batchRepo.update).toHaveBeenCalledWith(
      'batch-1',
      expect.objectContaining({ failedRows: 1 }),
    );
  });

  it('全部通过后一次性落地并统计动作', async () => {
    const { service, importer } = setup(
      batch({
        rows: [row(), row({ rowNumber: 3, leaseRef: 'ZL0001' })],
        totalRows: 2,
      }),
    );
    importer.execute.mockResolvedValue({
      outcomes: [
        { rowNumber: 2, leaseRef: 'ZL0009', leaseId: 'a', action: 'CREATED' },
        { rowNumber: 3, leaseRef: 'ZL0001', leaseId: 'b', action: 'UNCHANGED' },
      ],
      warnings: [],
    });
    const result = await service.confirm('batch-1', 'op-1');
    expect(result).toMatchObject({ created: 1, updated: 0, unchanged: 1 });
    const saved = await service.getDetail('batch-1');
    expect(saved.status).toBe(ImportBatchStatus.COMPLETED);
    expect(saved.result).toHaveLength(2);
  });
});

describe('ImportsService.exportSystemData', () => {
  /** 按实体类别提供独立仓储替身，缺省返回空列表 */
  const setupExport = (data: {
    apartments?: unknown[];
    leases?: unknown[];
    bills?: unknown[];
    meters?: unknown[];
    readings?: unknown[];
  }) => {
    const repoOf = (rows: unknown[] | undefined) => ({
      find: jest.fn().mockResolvedValue(rows ?? []),
      findBy: jest.fn().mockResolvedValue(rows ?? []),
    });
    const repos = new Map<unknown, { find: jest.Mock; findBy: jest.Mock }>([
      [Apartment, repoOf(data.apartments)],
      [Lease, repoOf(data.leases)],
      [Bill, repoOf(data.bills)],
      [Meter, repoOf(data.meters)],
      [MeterReading, repoOf(data.readings)],
    ]);
    const dataSource = {
      getRepository: (entity: unknown) => repos.get(entity),
    } as unknown as DataSource;
    const parser = { buildSheetsWorkbook: jest.fn(() => Buffer.alloc(0)) };
    const service = new ImportsService(
      dataSource,
      parser as never,
      { validate: jest.fn() } as never,
      { check: jest.fn(), execute: jest.fn() } as never,
    );
    return { service, parser, repos };
  };

  it('读取公寓、租约、账单后组装三张工作表并交给解析器', async () => {
    const { service, parser } = setupExport({
      apartments: [{ id: 'apt-1', name: '阳光公寓', rooms: [{ id: 'r1' }] }],
      bills: [{ id: 'bill-1', leaseId: 'lease-1' }],
    });
    await service.exportSystemData();
    const sheets = (
      parser.buildSheetsWorkbook.mock as unknown as {
        calls: [{ name: string; rows: unknown[][] }[]][];
      }
    ).calls[0][0];
    expect(sheets.map((sheet) => sheet.name)).toEqual(['公寓', '租约', '账单']);
    expect(sheets[0].rows[0]?.[0]).toBe('阳光公寓');
  });

  it('账单表回溯所需的分表与读数按账单涉及的房间与租约加载', async () => {
    const { service, repos } = setupExport({
      bills: [
        { id: 'bill-1', leaseId: 'lease-1', lease: { roomId: 'room-1' } },
      ],
      meters: [{ id: 'meter-1' }],
      readings: [{ id: 'reading-1' }],
    });
    await service.exportSystemData();
    const sheets = (repos.get(Bill)!.find as jest.Mock).mock.calls[0][0];
    expect(sheets).toMatchObject({
      relations: expect.objectContaining({ items: true }),
    });
    expect(
      (repos.get(Meter)!.findBy as jest.Mock).mock.calls[0][0],
    ).toMatchObject({ scope: 'ROOM' });
    const readingsWhere = (repos.get(MeterReading)!.findBy as jest.Mock).mock
      .calls[0][0] as { leaseId: { _value: string[] } };
    expect(readingsWhere.leaseId._value).toEqual(['lease-1']);
  });
});
