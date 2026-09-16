import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { ImportsService } from './imports.service';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import type { ImportBatchRow } from './types/history-row.type';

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
