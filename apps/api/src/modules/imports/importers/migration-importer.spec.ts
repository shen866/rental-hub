import type { EntityManager } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { MigrationImporter } from './migration-importer';
import type { LeaseApartmentResolver } from './history-importer';
import type { ApartmentImportRow } from '../types/apartment-row.type';
import type { ImportBatchRow } from '../types/history-row.type';
import type { MigrationBatchRows } from '../types/migration-batch.type';

const apartmentRow = (
  values: Partial<ApartmentImportRow> = {},
): ApartmentImportRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  apartmentName: '阳光公寓',
  ...values,
});

const leaseRow = (values: Partial<ImportBatchRow> = {}): ImportBatchRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  roomNo: '0101',
  ...values,
});

const rows = (
  overrides: Partial<MigrationBatchRows> = {},
): MigrationBatchRows => ({
  apartments: [apartmentRow()],
  leases: [leaseRow()],
  ...overrides,
});

/** 公寓仓库替身：编号 / 名称查询按 where 条件分派 */
const setup = () => {
  const lookups: { code?: object | null; name?: object | null } = {};
  const apartmentRepo = {
    findBy: jest.fn().mockResolvedValue([]),
    createQueryBuilder: jest.fn(() => ({
      where: (condition: string) => ({
        getOne: () =>
          Promise.resolve(
            condition.includes('a.code')
              ? (lookups.code ?? null)
              : (lookups.name ?? null),
          ),
      }),
    })),
  };
  const manager = {
    getRepository: (entity: unknown) => {
      if (entity !== Apartment) throw new Error('未准备仓库');
      return apartmentRepo;
    },
  } as unknown as EntityManager;
  const apartmentImporter = {
    check: jest.fn().mockResolvedValue([]),
    execute: jest.fn(),
  };
  const historyImporter = {
    check: jest.fn().mockResolvedValue([]),
    execute: jest.fn(),
  };
  const operationImporter = {
    check: jest.fn().mockReturnValue([]),
    execute: jest.fn(),
  };
  const importer = new MigrationImporter(
    apartmentImporter as never,
    historyImporter as never,
    operationImporter as never,
    { continueExpiredLease: jest.fn() } as never,
  );
  return {
    manager,
    importer,
    apartmentRepo,
    apartmentImporter,
    historyImporter,
    lookups,
  };
};

describe('MigrationImporter.check', () => {
  it('先公寓校验、再租约校验，错误按工作表打标', async () => {
    const { manager, importer, apartmentImporter, historyImporter } = setup();
    apartmentImporter.check.mockResolvedValue([
      { rowNumber: 2, field: 'address', message: '请填写公寓地址' },
    ]);
    historyImporter.check.mockResolvedValue([
      { rowNumber: 2, field: 'roomNo', message: '房间被占用' },
    ]);
    const errors = await importer.check(manager, rows());
    expect(apartmentImporter.check).toHaveBeenCalledWith(
      manager,
      rows().apartments,
    );
    expect(historyImporter.check).toHaveBeenCalledWith(
      manager,
      rows().leases,
      expect.any(Function),
    );
    expect(errors).toEqual([
      expect.objectContaining({ sheet: 'apartments', field: 'address' }),
      expect.objectContaining({ sheet: 'leases', field: 'roomNo' }),
    ]);
  });

  it('租约编号命中同文件公寓行时优先同文件：DB 编号命中用真实档案并跳过经营前置', async () => {
    const { manager, importer, historyImporter, lookups } = setup();
    await importer.check(manager, rows());
    const resolver = historyImporter.check.mock
      .calls[0][2] as LeaseApartmentResolver;
    lookups.code = { id: 'apt-1', name: '别的名字', code: 'GY001' };
    const resolved = await resolver(manager, leaseRow());
    expect(resolved).toEqual({
      apartment: { id: 'apt-1', name: '别的名字', code: 'GY001' },
      operatingAssumed: true,
    });
  });

  it('同文件命中但 DB 编号未命中时按名称兜底找真实档案', async () => {
    const { manager, importer, historyImporter, lookups } = setup();
    await importer.check(manager, rows());
    const resolver = historyImporter.check.mock
      .calls[0][2] as LeaseApartmentResolver;
    lookups.code = null;
    lookups.name = { id: 'apt-2', name: '阳光公寓', code: null };
    const resolved = await resolver(manager, leaseRow());
    expect(resolved).toEqual({
      apartment: { id: 'apt-2', name: '阳光公寓', code: null },
      operatingAssumed: true,
    });
  });

  it('同文件命中且 DB 完全未命中时返回占位档案（同事务先落公寓）', async () => {
    const { manager, importer, historyImporter } = setup();
    await importer.check(manager, rows());
    const resolver = historyImporter.check.mock
      .calls[0][2] as LeaseApartmentResolver;
    const resolved = await resolver(manager, leaseRow());
    expect(resolved).toMatchObject({
      apartment: { id: 'migration:gy001', name: '阳光公寓' },
      operatingAssumed: true,
      inFilePending: true,
    });
  });

  it('编号未命中同文件时查 DB：命中按原规则校验经营状态，未命中返回 null', async () => {
    const { manager, importer, historyImporter, lookups } = setup();
    await importer.check(manager, rows({ apartments: [] }));
    const resolver = historyImporter.check.mock
      .calls[0][2] as LeaseApartmentResolver;
    lookups.code = { id: 'apt-9', name: '存量公寓', code: 'GY999' };
    const fromDb = await resolver(
      manager,
      leaseRow({ apartmentCode: 'GY999' }),
    );
    expect(fromDb).toEqual({
      apartment: { id: 'apt-9', name: '存量公寓', code: 'GY999' },
      operatingAssumed: false,
    });
    lookups.code = null;
    expect(
      await resolver(manager, leaseRow({ apartmentCode: 'GY999' })),
    ).toBeNull();
  });
});

describe('MigrationImporter.execute', () => {
  it('同一事务先落公寓再落租约，公寓编号映射传给租约解析', async () => {
    const {
      manager,
      importer,
      apartmentRepo,
      apartmentImporter,
      historyImporter,
    } = setup();
    apartmentImporter.execute.mockResolvedValue({
      outcomes: [
        {
          rowNumber: 2,
          apartmentId: 'apt-1',
          masterLeaseId: 'ml-1',
          landlordId: 'll-1',
          apartmentCreated: true,
          landlordCreated: true,
        },
      ],
      warnings: [{ rowNumber: 2, message: '合同接管期间不会产生应付' }],
    });
    apartmentRepo.findBy.mockResolvedValue([
      { id: 'apt-1', name: '阳光公寓', code: 'GY001' },
    ]);
    historyImporter.execute.mockResolvedValue({
      outcomes: [
        {
          rowNumber: 2,
          leaseRef: 'ZL0001',
          leaseId: 'lease-1',
          action: 'CREATED',
        },
      ],
      warnings: [{ rowNumber: 2, message: '转为不定期租约' }],
    });
    const { outcomes, warnings } = await importer.execute(
      manager,
      rows(),
      'batch-1',
      '迁入台账.xlsx',
      'op-1',
    );
    // 先公寓后租约
    expect(apartmentImporter.execute.mock.invocationCallOrder[0]).toBeLessThan(
      historyImporter.execute.mock.invocationCallOrder[0],
    );

    // 公寓按落地结果回查编号映射
    expect(apartmentRepo.findBy).toHaveBeenCalledWith({
      id: expect.objectContaining({ _value: ['apt-1'] }),
    });

    // 租约 resolver：同文件编号优先（直接用本批落成的公寓，不再查库）
    const resolver = historyImporter.execute.mock
      .calls[0][5] as LeaseApartmentResolver;
    const inFile = await resolver(manager, leaseRow());
    expect(inFile).toEqual({
      apartment: { id: 'apt-1', name: '阳光公寓', code: 'GY001' },
      operatingAssumed: true,
    });
    expect(apartmentRepo.createQueryBuilder).not.toHaveBeenCalled();

    expect(outcomes).toEqual({
      apartments: [
        expect.objectContaining({
          apartmentId: 'apt-1',
          masterLeaseId: 'ml-1',
        }),
      ],
      leases: [
        expect.objectContaining({ leaseRef: 'ZL0001', action: 'CREATED' }),
      ],
    });
    expect(warnings).toEqual([
      { rowNumber: 2, message: '合同接管期间不会产生应付' },
      { rowNumber: 2, message: '转为不定期租约' },
    ]);
  });

  it('仅 DB 关联的租约行落库时回查编号（operatingAssumed=false）', async () => {
    const {
      manager,
      importer,
      apartmentRepo,
      apartmentImporter,
      historyImporter,
      lookups,
    } = setup();
    apartmentImporter.execute.mockResolvedValue({ outcomes: [], warnings: [] });
    apartmentRepo.findBy.mockResolvedValue([]);
    historyImporter.execute.mockResolvedValue({ outcomes: [], warnings: [] });
    await importer.execute(
      manager,
      rows({ apartments: [], leases: [leaseRow({ apartmentCode: 'GY999' })] }),
      'batch-1',
      '迁入台账.xlsx',
      'op-1',
    );
    const resolver = historyImporter.execute.mock
      .calls[0][5] as LeaseApartmentResolver;
    lookups.code = { id: 'apt-9', name: '存量公寓', code: 'GY999' };
    const resolved = await resolver(
      manager,
      leaseRow({ apartmentCode: 'GY999' }),
    );
    expect(resolved).toEqual({
      apartment: { id: 'apt-9', name: '存量公寓', code: 'GY999' },
      operatingAssumed: false,
    });
  });
});
