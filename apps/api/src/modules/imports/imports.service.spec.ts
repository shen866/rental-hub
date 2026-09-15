import { BadRequestException, NotFoundException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import type { DataSource } from 'typeorm';
import { HistoryExcelParser } from './parsers/history-excel.parser';
import { LEASE_COLUMNS } from './parsers/history-excel.parser';
import { ImportsService } from './imports.service';
import { ImportBatch, ImportBatchStatus } from './entities/import-batch.entity';
import { ImportCorrection } from './entities/import-correction.entity';

const batchId = '11111111-1111-1111-1111-111111111111';
const operatorId = '22222222-2222-2222-2222-222222222222';

/** 单表（租约台账）工作簿：第 2 行租金 1800、租客张三 */
function leaseWorkbook() {
  const book = XLSX.utils.book_new();
  const row = {
    leaseRef: 'L1',
    termType: '固定期限',
    occupancy: '在住',
    apartmentName: '公寓',
    roomNo: '001',
    tenantName: '张三',
    startDate: '2026-01-01',
    rentAmount: 1800,
  };
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      LEASE_COLUMNS.map((column) => column.header),
      LEASE_COLUMNS.map(
        (column) => row[column.field as keyof typeof row] ?? null,
      ),
    ]),
    '租约台账',
  );
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

const pendingBatch = {
  id: batchId,
  status: ImportBatchStatus.PENDING,
  filePath: leaseWorkbook().toString('base64'),
  options: { sourceName: '台账', cutoffDate: '2026-09-01', mode: 'INITIAL' },
};

type CorrectionRow = ImportCorrection & { field: string; value: unknown };

const correction = (field: string, value: unknown): CorrectionRow =>
  ({
    id: `corr-${field}`,
    batchId,
    sheetName: '租约台账',
    rowNumber: 2,
    field,
    value,
    operatorId,
    reason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as CorrectionRow;

const setup = (
  batch: ImportBatch | null = pendingBatch as ImportBatch,
  correctionRows: CorrectionRow[] = [],
) => {
  const batchRepo = { findOneBy: jest.fn().mockResolvedValue(batch) };
  const store: CorrectionRow[] = [...correctionRows];
  const correctionRepo = {
    find: jest
      .fn()
      .mockImplementation(({ where }) =>
        Promise.resolve(
          store.filter(
            (item) =>
              item.batchId === where.batchId &&
              (!('sheetName' in where) || item.sheetName === where.sheetName) &&
              (!('rowNumber' in where) || item.rowNumber === where.rowNumber),
          ),
        ),
      ),
    findOneBy: jest
      .fn()
      .mockImplementation((where) =>
        Promise.resolve(
          store.find(
            (item) =>
              item.batchId === where.batchId &&
              item.sheetName === where.sheetName &&
              item.rowNumber === where.rowNumber &&
              item.field === where.field,
          ) ?? null,
        ),
      ),
    save: jest.fn().mockImplementation((value) => {
      if (!store.some((item) => item.id === value.id))
        store.push({ ...value, id: value.id ?? 'new-corr' });
      return Promise.resolve(value);
    }),
    delete: jest.fn().mockImplementation((where) => {
      const index = store.findIndex(
        (item) =>
          item.batchId === where.batchId &&
          item.sheetName === where.sheetName &&
          item.rowNumber === where.rowNumber &&
          item.field === where.field,
      );
      if (index >= 0) store.splice(index, 1);
      return Promise.resolve({ affected: 1 });
    }),
  };
  const dataSource = {
    getRepository: (entity: unknown) =>
      entity === ImportBatch
        ? batchRepo
        : entity === ImportCorrection
          ? correctionRepo
          : (() => {
              throw new Error('unexpected repository');
            })(),
  } as unknown as DataSource;
  const service = new ImportsService(
    dataSource,
    new HistoryExcelParser(),
    {} as never,
    {} as never,
  );
  return { service, batchRepo, correctionRepo };
};

describe('rowValues：文件原值与覆盖层合并口径', () => {
  it('返回全部列的文件原值（空值为 null）与合并后的当前值', async () => {
    const { service } = setup(pendingBatch as ImportBatch, [
      correction('rentAmount', 1900),
    ]);
    const result = await service.rowValues(batchId, '租约台账', 2);
    expect(result.fileValues.rentAmount).toBe(1800);
    expect(result.values.rentAmount).toBe(1900);
    expect(result.corrections).toEqual({ rentAmount: 1900 });
    expect(result.fileValues.note).toBeNull();
    expect(result.values.note).toBeNull();
    expect(Object.keys(result.fileValues)).toEqual(
      LEASE_COLUMNS.map((column) => column.field),
    );
  });
  it('覆盖层为 null 时当前值为 null，文件原值保留', async () => {
    const { service } = setup(pendingBatch as ImportBatch, [
      correction('tenantName', null),
    ]);
    const result = await service.rowValues(batchId, '租约台账', 2);
    expect(result.fileValues.tenantName).toBe('张三');
    expect(result.values.tenantName).toBeNull();
  });
  it('批次不存在 404、已完成 400、未知工作表 400、行不存在 404', async () => {
    await expect(
      setup(null).service.rowValues(batchId, '租约台账', 2),
    ).rejects.toThrow(NotFoundException);
    await expect(
      setup({
        ...pendingBatch,
        status: ImportBatchStatus.COMPLETED,
      } as ImportBatch).service.rowValues(batchId, '租约台账', 2),
    ).rejects.toThrow(BadRequestException);
    await expect(
      setup().service.rowValues(batchId, '业务表', 2),
    ).rejects.toThrow('未知工作表：业务表');
    await expect(
      setup().service.rowValues(batchId, '租约台账', 999),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('applyRowCorrection：upsert 与还原', () => {
  it('新字段插入覆盖层并返回该行最新修正记录', async () => {
    const { service, correctionRepo } = setup(pendingBatch as ImportBatch, [
      correction('tenantName', '李四'),
    ]);
    const result = await service.applyRowCorrection(
      batchId,
      '租约台账',
      2,
      { rentAmount: 1900 },
      undefined,
      operatorId,
      '  原台账抄错  ',
    );
    expect(correctionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        batchId,
        sheetName: '租约台账',
        rowNumber: 2,
        field: 'rentAmount',
        value: 1900,
        operatorId,
        reason: '原台账抄错',
      }),
    );
    expect(result).toEqual({ tenantName: '李四', rentAmount: 1900 });
  });
  it('已有字段更新覆盖层而不是新增', async () => {
    const existing = correction('rentAmount', 1800);
    const { service, correctionRepo } = setup(pendingBatch as ImportBatch, [
      existing,
    ]);
    const result = await service.applyRowCorrection(
      batchId,
      '租约台账',
      2,
      { rentAmount: 1900 },
      undefined,
      operatorId,
    );
    expect(correctionRepo.save).toHaveBeenCalledTimes(1);
    expect(correctionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: existing.id, value: 1900 }),
    );
    expect(result).toEqual({ rentAmount: 1900 });
  });
  it('revert 删除覆盖层并返回剩余修正记录', async () => {
    const { service, correctionRepo } = setup(pendingBatch as ImportBatch, [
      correction('rentAmount', 1900),
      correction('tenantName', '李四'),
    ]);
    const result = await service.applyRowCorrection(
      batchId,
      '租约台账',
      2,
      undefined,
      ['rentAmount'],
      operatorId,
    );
    expect(correctionRepo.delete).toHaveBeenCalledWith({
      batchId,
      sheetName: '租约台账',
      rowNumber: 2,
      field: 'rentAmount',
    });
    expect(result).toEqual({ tenantName: '李四' });
  });
  it('未知列 400、未知工作表 400、set 与 revert 都为空 400、超长字符串 400', async () => {
    const { service } = setup();
    await expect(
      service.applyRowCorrection(
        batchId,
        '租约台账',
        2,
        { noSuch: 1 },
        undefined,
        operatorId,
      ),
    ).rejects.toThrow('未知列：noSuch');
    await expect(
      service.applyRowCorrection(
        batchId,
        '租约台账',
        2,
        undefined,
        ['noSuch'],
        operatorId,
      ),
    ).rejects.toThrow('未知列：noSuch');
    await expect(
      service.applyRowCorrection(
        batchId,
        '业务表',
        2,
        { rentAmount: 1 },
        undefined,
        operatorId,
      ),
    ).rejects.toThrow('未知工作表：业务表');
    await expect(
      service.applyRowCorrection(batchId, '租约台账', 2, {}, [], operatorId),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.applyRowCorrection(
        batchId,
        '租约台账',
        2,
        { note: '长'.repeat(1001) },
        undefined,
        operatorId,
      ),
    ).rejects.toThrow('内容过长（最多 1000 字）');
  });
});
