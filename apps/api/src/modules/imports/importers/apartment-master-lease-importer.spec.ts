import { ApartmentsService } from '../../apartments';
import { MasterLeaseLifecycleService } from '../../master-leases';
import { LandlordsService } from '../../landlords';
import type { EntityManager } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { Landlord } from '../../landlords/entities/landlord.entity';
import { RentCycle } from '../../leases/entities/lease.entity';
import { LandlordDepositTransactionType } from '../../master-leases/entities/landlord-deposit-transaction.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';

jest.mock('../../bills', () => {
  const actual = jest.requireActual('../../bills');
  return {
    ...actual,
    saveMeterReading: jest.fn((_manager: unknown, input: object) =>
      Promise.resolve({ id: 'reading-1', ...input }),
    ),
  };
});

jest.mock('../../../common/utils/date.util', () => {
  const actual = jest.requireActual('../../../common/utils/date.util');
  return { ...actual, businessToday: () => '2026-09-16' };
});

import { saveMeterReading } from '../../bills';
import {
  ApartmentMasterLeaseImporter,
  predictApartmentImportWarnings,
  takeoverBillingAnchor,
} from './apartment-master-lease-importer';
import type { ApartmentImportRow } from '../types/apartment-row.type';

const row = (values: Partial<ApartmentImportRow> = {}): ApartmentImportRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  apartmentName: '阳光公寓',
  address: '阳光路 1 号',
  landlordName: '李四',
  landlordPhone: '19900000000',
  startDate: '2024-03-01',
  endDate: '2027-02-28',
  rentAmount: 5000,
  ...values,
});

type RepoMock = Record<string, jest.Mock>;

const repoMock = (): RepoMock => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
  findOneBy: jest.fn().mockResolvedValue(null),
  findBy: jest.fn().mockResolvedValue([]),
  save: jest.fn((value: object) =>
    Promise.resolve({ id: 'saved-1', ...value }),
  ),
  create: jest.fn((value: object) => value),
  update: jest.fn().mockResolvedValue(undefined),
  createQueryBuilder: jest.fn(),
});

const ENTITIES = [Apartment, Landlord, MasterLease, MeterReading];

/** 按 where 条件（a.code / a.name / l.name）分派的查询构建器替身 */
const lookupBuilder = (lookups: {
  code?: object | null;
  names?: object[];
  landlord?: object | null;
}) => ({
  where: (condition: string) => {
    const isCode = condition.includes('a.code');
    const isLandlord = condition.includes('l.name');
    const list = isCode
      ? lookups.code
        ? [lookups.code]
        : []
      : isLandlord
        ? lookups.landlord
          ? [lookups.landlord]
          : []
        : (lookups.names ?? []);
    return {
      getMany: () => Promise.resolve(list),
      getOne: () => Promise.resolve(list[0] ?? null),
    };
  },
});

/** 只准备导入器实际调用的仓库；缺少仓库会直接报错，避免假通过 */
const setup = () => {
  const repos = new Map<unknown, RepoMock>(
    ENTITIES.map((entity) => [entity, repoMock()]),
  );
  const apartmentLookups: { code?: object | null; names?: object[] } = {};
  repos
    .get(Apartment)!
    .createQueryBuilder.mockImplementation(() =>
      lookupBuilder(apartmentLookups),
    );
  const landlordLookup: { landlord?: object | null } = {};
  repos
    .get(Landlord)!
    .createQueryBuilder.mockImplementation(() => lookupBuilder(landlordLookup));
  const manager = {
    getRepository: (entity: unknown) => {
      const repo = repos.get(entity);
      if (!repo)
        throw new Error(`未准备 ${(entity as { name?: string }).name} 仓库`);
      return repo;
    },
  } as unknown as EntityManager;
  const apartments = new ApartmentsService(
    undefined as never,
    undefined as never,
    undefined as never,
    undefined as never,
    undefined as never,
  );
  const apartmentsService = {
    createImportedApartment:
      apartments.createImportedApartment.bind(apartments),
    setImportedApartmentCode:
      apartments.setImportedApartmentCode.bind(apartments),
    setCurrentMasterLease: jest.fn(),
    updateStatusFromMasterLease: jest.fn(),
  };
  const metersService = {
    findApartmentMeter: jest.fn().mockResolvedValue(null),
    findOrCreateApartmentMeter: jest
      .fn()
      .mockImplementation((_apartmentId: string, type: MeterType) =>
        Promise.resolve({ id: type === MeterType.WATER ? 'amw' : 'amp' }),
      ),
  };
  const landlordDepositService = {
    create: jest.fn((input: object) =>
      Promise.resolve({ id: 'deposit-1', ...input }),
    ),
    recordTransaction: jest.fn(),
  };
  const importer = new ApartmentMasterLeaseImporter(
    apartmentsService as never,
    metersService as never,
    landlordDepositService as never,
    new MasterLeaseLifecycleService(undefined as never),
    new LandlordsService(
      undefined as never,
      undefined as never,
      undefined as never,
    ),
  );
  /** 公寓编号命中（DB apartments.code） */
  const givenApartmentByCode = (hit: object | null) => {
    apartmentLookups.code = hit;
  };
  /** 公寓名称命中列表（DB apartments.name，多个即不唯一） */
  const givenApartmentByName = (list: object[] = []) => {
    apartmentLookups.names = list;
  };
  const givenLandlord = (found: object | null) => {
    landlordLookup.landlord = found;
  };
  return {
    repos,
    manager,
    importer,
    apartmentsService,
    metersService,
    landlordDepositService,
    givenApartmentByCode,
    givenApartmentByName,
    givenLandlord,
  };
};

beforeEach(() => {
  (saveMeterReading as jest.Mock).mockClear();
});

describe('takeoverBillingAnchor（接管出账起点推算）', () => {
  it('月付：起租日对齐序列上第一个不早于今天的出账日', () => {
    expect(takeoverBillingAnchor('2024-03-01', 1, '2026-09-16')).toBe(
      '2026-10-01',
    );
    expect(takeoverBillingAnchor('2024-03-20', 1, '2026-09-16')).toBe(
      '2026-09-20',
    );
  });

  it('出账日恰好为今天时取今天', () => {
    expect(takeoverBillingAnchor('2025-09-16', 1, '2026-09-16')).toBe(
      '2026-09-16',
    );
  });

  it('季付按 3 个月步进，起收租日晚于今天时起点即起收租日', () => {
    expect(takeoverBillingAnchor('2024-03-20', 3, '2026-09-16')).toBe(
      '2026-09-20',
    );
    expect(takeoverBillingAnchor('2024-01-15', 3, '2026-09-16')).toBe(
      '2026-10-15',
    );
    expect(takeoverBillingAnchor('2026-10-01', 1, '2026-09-16')).toBe(
      '2026-10-01',
    );
  });

  it('月末起租锚定原始起租日（9 月 31 日钳制为 9 月 30 日）', () => {
    expect(takeoverBillingAnchor('2024-01-31', 1, '2026-09-16')).toBe(
      '2026-09-30',
    );
  });
});

describe('ApartmentMasterLeaseImporter.check', () => {
  it('编号与名称均未命中且未填地址时报错，填写地址后放行', async () => {
    const { manager, importer } = setup();
    const errors = await importer.check(manager, [row({ address: undefined })]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'address',
        message: expect.stringContaining('请填写公寓地址'),
      }),
    ]);
    expect(await importer.check(manager, [row()])).toEqual([]);
  });

  it('编号命中时直接复用：名称不一致也不影响，仍按排他校验生效合同', async () => {
    const { repos, manager, importer, givenApartmentByCode } = setup();
    givenApartmentByCode({ id: 'apt-1', name: '别的名字', code: 'GY001' });
    repos.get(MasterLease)!.findOne.mockResolvedValue({
      id: 'ml-0',
      status: MasterLeaseStatus.EXPIRED,
    });
    const errors = await importer.check(manager, [row()]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentName',
        message: expect.stringContaining('已有生效拿房合同'),
      }),
    ]);

    const clear = setup();
    clear.givenApartmentByCode({
      id: 'apt-1',
      name: '别的名字',
      code: 'GY001',
    });
    expect(await clear.importer.check(clear.manager, [row()])).toEqual([]);
  });

  it('名称命中但已有不同编号时报错（定位到公寓编号列）', async () => {
    const { manager, importer, givenApartmentByName } = setup();
    givenApartmentByName([{ id: 'apt-1', name: '阳光公寓', code: 'GY999' }]);
    const errors = await importer.check(manager, [row()]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentCode',
        message: expect.stringContaining('不一致'),
      }),
    ]);
  });

  it('名称命中且编号为空时复用（编号留待 execute 回填），排他校验仍执行', async () => {
    const { manager, importer, givenApartmentByName } = setup();
    givenApartmentByName([{ id: 'apt-1', name: '阳光公寓', code: null }]);
    expect(await importer.check(manager, [row()])).toEqual([]);

    const taken = setup();
    taken.givenApartmentByName([{ id: 'apt-1', name: '阳光公寓', code: null }]);
    taken.repos.get(MasterLease)!.findOne.mockResolvedValue({
      id: 'ml-0',
      status: MasterLeaseStatus.ACTIVE,
    });
    const errors = await taken.importer.check(taken.manager, [row()]);
    expect(errors).toEqual([
      expect.objectContaining({
        message: expect.stringContaining('已有生效拿房合同'),
      }),
    ]);
  });

  it('公寓名称不唯一与房东同名档案分别报错', async () => {
    const { manager, importer, givenApartmentByName, givenLandlord } = setup();
    givenApartmentByName([
      { id: 'apt-1', name: '阳光公寓' },
      { id: 'apt-2', name: '阳光公寓' },
    ]);
    givenLandlord({ id: 'll-1', name: '李四' });
    const errors = await importer.check(manager, [row()]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentName',
        message: expect.stringContaining('名称不唯一'),
      }),
    ]);

    const second = setup();
    second.repos.get(Landlord)!.createQueryBuilder.mockReturnValue({
      where: () => ({
        getMany: () =>
          Promise.resolve([
            { id: 'll-1', name: '李四' },
            { id: 'll-2', name: '李四' },
          ]),
        getOne: () => Promise.resolve(null),
      }),
    });
    const landlordErrors = await second.importer.check(second.manager, [row()]);
    expect(landlordErrors).toEqual([
      expect.objectContaining({
        field: 'landlordName',
        message: expect.stringContaining('同名'),
      }),
    ]);
  });

  it('基线读数与既有读数物理连续性冲突时报错', async () => {
    const { repos, manager, importer, metersService, givenApartmentByName } =
      setup();
    givenApartmentByName([{ id: 'apt-1', name: '阳光公寓', code: 'GY001' }]);
    metersService.findApartmentMeter.mockResolvedValue({ id: 'amw' });
    // 接管月（2026-10）之前已有更大读数：基线倒退
    repos
      .get(MeterReading)!
      .findOne.mockResolvedValueOnce({ value: 200 })
      .mockResolvedValueOnce(null);
    const errors = await importer.check(manager, [
      row({
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        waterBaseline: 128,
      }),
    ]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'waterBaseline',
        message: expect.stringContaining('不能倒退'),
      }),
    ]);
  });
});

describe('ApartmentMasterLeaseImporter.execute', () => {
  it('新建公寓与房东：写入编号、合同直接生效、游标预置到接管起点、公寓随合同启用', async () => {
    const { repos, manager, importer, apartmentsService } = setup();
    const { outcomes, warnings } = await importer.execute(
      manager,
      [row({ depositAmount: 5000 })],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );

    const apartmentSave = repos.get(Apartment)!.save.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(apartmentSave.code).toBe('GY001');
    const leaseSave = repos.get(MasterLease)!.save.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(leaseSave.status).toBe(MasterLeaseStatus.ACTIVE);
    // 2024-03-01 起租月付，首个不早于 2026-09-16 的出账日是 2026-10-01
    expect(leaseSave.billingFromDate).toEqual(new Date('2026-10-01T00:00:00Z'));
    expect(leaseSave.nextBillingDate).toEqual(new Date('2026-10-01T00:00:00Z'));
    // 起收租日期缺省取合同开始日期
    expect(leaseSave.rentStartDate).toEqual(new Date('2024-03-01T00:00:00Z'));
    expect(leaseSave.rentCycle).toBe(RentCycle.MONTHLY);

    expect(apartmentsService.setCurrentMasterLease).toHaveBeenCalledWith(
      'saved-1',
      'saved-1',
      manager,
    );
    expect(apartmentsService.updateStatusFromMasterLease).toHaveBeenCalled();
    expect(outcomes[0]).toEqual({
      rowNumber: 2,
      apartmentId: 'saved-1',
      masterLeaseId: 'saved-1',
      landlordId: 'saved-1',
      apartmentCreated: true,
      landlordCreated: true,
    });
    expect(warnings).toEqual([]);
  });

  it('编号命中时复用已有公寓：不建档、不回填', async () => {
    const { repos, manager, importer, givenApartmentByCode, givenLandlord } =
      setup();
    givenApartmentByCode({ id: 'apt-1', name: '阳光公寓', code: 'GY001' });
    givenLandlord({ id: 'll-1', name: '李四' });
    const { outcomes } = await importer.execute(
      manager,
      [row()],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );
    expect(repos.get(Apartment)!.save).not.toHaveBeenCalled();
    expect(repos.get(Apartment)!.update).not.toHaveBeenCalled();
    expect(repos.get(Landlord)!.save).not.toHaveBeenCalled();
    expect(outcomes[0]).toMatchObject({
      apartmentId: 'apt-1',
      landlordId: 'll-1',
      apartmentCreated: false,
      landlordCreated: false,
    });
  });

  it('名称命中且编号为空时复用并回填编号', async () => {
    const { repos, manager, importer, givenApartmentByName, givenLandlord } =
      setup();
    givenApartmentByName([{ id: 'apt-1', name: '阳光公寓', code: null }]);
    givenLandlord({ id: 'll-1', name: '李四' });
    const { outcomes } = await importer.execute(
      manager,
      [row()],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );
    expect(repos.get(Apartment)!.save).not.toHaveBeenCalled();
    expect(repos.get(Apartment)!.update).toHaveBeenCalledWith('apt-1', {
      code: 'GY001',
    });
    expect(outcomes[0]).toMatchObject({
      apartmentId: 'apt-1',
      apartmentCreated: false,
    });
  });

  it('按历史实际余额登记押金，且不虚构当日付款流水', async () => {
    const { manager, importer, landlordDepositService } = setup();
    await importer.execute(
      manager,
      [row({ depositAmount: 5000 })],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );
    expect(landlordDepositService.create).toHaveBeenCalledWith(
      { masterLeaseId: 'saved-1', amount: 5000 },
      manager,
    );
    expect(landlordDepositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        landlordDepositId: 'deposit-1',
        type: LandlordDepositTransactionType.PAY,
        amount: 5000,
        method: null,
        note: '历史迁入期初余额，非当日现金流水',
      }),
      manager,
    );
  });

  it('无押金行不建押金记录', async () => {
    const { manager, importer, landlordDepositService } = setup();
    await importer.execute(
      manager,
      [row()],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );
    expect(landlordDepositService.create).not.toHaveBeenCalled();
  });

  it('总表基线读数记在接管月并归属新合同，用于后续对账', async () => {
    const { manager, importer } = setup();
    await importer.execute(
      manager,
      [
        row({
          startDate: '2024-03-20',
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
          waterBaseline: 128,
          powerBaseline: 3000,
        }),
      ],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );
    // 出账日为每月 20 号，接管起点 2026-09-20，基线读数归属 2026-09
    expect(saveMeterReading).toHaveBeenCalledTimes(2);
    expect(saveMeterReading).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        meterId: 'amw',
        masterLeaseId: 'saved-1',
        month: new Date('2026-09-01T00:00:00Z'),
        value: 128,
      }),
    );
    expect(saveMeterReading).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        meterId: 'amp',
        masterLeaseId: 'saved-1',
        month: new Date('2026-09-01T00:00:00Z'),
        value: 3000,
      }),
    );
  });

  it('季付合同接管起点按 3 个月步进', async () => {
    const { repos, manager, importer } = setup();
    await importer.execute(
      manager,
      [row({ rentCycle: '季付', startDate: '2024-01-15' })],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );
    const leaseSave = repos.get(MasterLease)!.save.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(leaseSave.rentCycle).toBe(RentCycle.QUARTERLY);
    // 序列 01-15/04-15/07-15/10-15，首个不早于 2026-09-16 的是 2026-10-15
    expect(leaseSave.billingFromDate).toEqual(new Date('2026-10-15T00:00:00Z'));
  });

  it('房东缺手机号为提示而非错误；未填基线读数不落读数', async () => {
    const { manager, importer } = setup();
    const { warnings } = await importer.execute(
      manager,
      [
        row({
          landlordPhone: undefined,
          waterUnitPrice: 4,
          powerUnitPrice: 0.8,
        }),
      ],
      'batch-1',
      '公寓台账.xlsx',
      'op-1',
    );
    expect(warnings).toEqual([
      expect.objectContaining({ message: expect.stringContaining('房东') }),
    ]);
    expect(saveMeterReading).not.toHaveBeenCalled();
  });
});

describe('predictApartmentImportWarnings', () => {
  it('结束日早于接管后首个出账日时提示不产生应付', () => {
    const warnings = predictApartmentImportWarnings(
      [row({ startDate: '2024-03-01', endDate: '2026-09-30' })],
      '2026-09-16',
    );
    expect(warnings).toEqual([
      expect.objectContaining({
        rowNumber: 2,
        message: expect.stringContaining('不会产生应付'),
      }),
    ]);
  });
});
