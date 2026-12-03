import { WorkOrderAvailabilityService } from '../../work-orders';
import type { EntityManager, Repository } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import { DepositService, LeaseLifecycleService } from '../../leases';
import { TenantsService } from '../../tenants';
import { MetersService, RoomLifecycleService } from '../../apartments';
import {
  Apartment,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Meter } from '../../apartments/entities/meter.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { LeaseFee } from '../../leases/entities/lease-fee.entity';
import { Deposit } from '../../leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../../leases/entities/deposit-transaction.entity';
import { Bill } from '../../bills/entities/bill.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';

jest.mock('../../bills', () => {
  const actual = jest.requireActual('../../bills');
  return {
    ...actual,
    saveMeterReading: jest.fn((_manager: unknown, input: object) =>
      Promise.resolve({
        id: `reading-${JSON.stringify(input).length}`,
        ...input,
      }),
    ),
  };
});

jest.mock('../../../common/utils/date.util', () => {
  const actual = jest.requireActual('../../../common/utils/date.util');
  return { ...actual, businessToday: () => '2026-09-16' };
});

import { LeaseChargesService, saveMeterReading } from '../../bills';
import { HistoryImporter } from './history-importer';
import type { ImportBatchRow } from '../types/history-row.type';

const row = (values: Partial<ImportBatchRow> = {}): ImportBatchRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  roomNo: '0101',
  startDate: '2026-01-01',
  rentAmount: 1800,
  ...values,
});

type RepoMock = Record<string, jest.Mock>;

const repoMock = (): RepoMock => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
  findOneBy: jest.fn().mockResolvedValue(null),
  findOneOrFail: jest
    .fn()
    .mockResolvedValue({ id: 'tenant-1', name: '', phone: '' }),
  findOneByOrFail: jest.fn().mockResolvedValue({ id: 'tenant-1' }),
  existsBy: jest.fn().mockResolvedValue(false),
  save: jest.fn((value: object) =>
    Promise.resolve({ id: 'saved-1', ...value }),
  ),
  create: jest.fn((value: object) => value),
  update: jest.fn().mockResolvedValue(undefined),
  createQueryBuilder: jest.fn(() => ({
    where: () => ({
      getMany: jest.fn().mockResolvedValue([]),
      getOne: jest.fn().mockResolvedValue(null),
    }),
  })),
});

const ENTITIES = [
  Apartment,
  Room,
  Meter,
  Tenant,
  Lease,
  LeaseFee,
  Deposit,
  DepositTransaction,
  Bill,
  MeterReading,
];

/** 只准备导入器实际调用的仓库；缺少仓库会直接报错，避免假通过 */
const setup = () => {
  const repos = new Map<unknown, RepoMock>(
    ENTITIES.map((entity) => [entity, repoMock()]),
  );
  const manager = {
    getRepository: (entity: unknown) => {
      const repo = repos.get(entity);
      if (!repo)
        throw new Error(`未准备 ${(entity as { name?: string }).name} 仓库`);
      return repo;
    },
  } as unknown as EntityManager;
  const meterInsert = jest.fn().mockReturnValue({
    into: () => ({
      values: () => ({
        orIgnore: () => ({ execute: jest.fn().mockResolvedValue(undefined) }),
      }),
    }),
  });
  repos.get(Meter)!.createQueryBuilder.mockReturnValue({ insert: meterInsert });
  repos.get(Meter)!.findOneByOrFail.mockResolvedValue({ id: 'new-meter' });
  const givenApartment = (apartment: object | null = null) => {
    const resolved = {
      currentMasterLeaseId: 'ml-1',
      ...(apartment ?? {
        id: 'apt-1',
        name: '阳光公寓',
        status: ApartmentStatus.OPERATING,
      }),
    };
    const builder = {
      where: () => ({
        getMany: () => Promise.resolve([resolved]),
        getOne: () => Promise.resolve(resolved),
      }),
    };
    repos.get(Apartment)!.createQueryBuilder.mockReturnValue(builder);
    return resolved;
  };
  const givenRoom = (status: RoomStatus = RoomStatus.VACANT) => {
    const room = { id: 'room-1', roomNo: '0101', apartmentId: 'apt-1', status };
    repos.get(Room)!.findOneBy.mockResolvedValue(room);
    repos.get(Room)!.findOne.mockResolvedValue(room);
    return room;
  };
  const givenLease = (overrides: Record<string, unknown> = {}) => {
    const lease = {
      id: 'lease-1',
      roomId: 'room-1',
      tenantId: 'tenant-1',
      startDate: new Date('2026-01-01T00:00:00Z'),
      endDate: null,
      terminatedAt: null,
      status: LeaseStatus.ACTIVE,
      rentAmount: 1800,
      rentCycle: RentCycle.MONTHLY,
      depositAmount: 3600,
      keyDepositAmount: 0,
      waterUnitPrice: 0,
      powerUnitPrice: 0,
      note: null,
      importHandover: {
        leaseRef: 'ZL0001',
        waterReadingId: 'reading-w',
        powerReadingId: null,
      },
      room: {
        id: 'room-1',
        roomNo: '0101',
        apartment: { id: 'apt-1', name: '阳光公寓' },
      },
      tenant: {
        id: 'tenant-1',
        name: '张三',
        phone: '19900000000',
        profileStatus: 'COMPLETE',
      },
      fees: [],
      ...overrides,
    };
    repos.get(Lease)!.findOne.mockResolvedValue(lease);
    return lease;
  };
  const importer = new HistoryImporter(
    new RoomLifecycleService(
      repos.get(Room) as unknown as Repository<Room>,
      {
        blockedRoomIds: jest.fn().mockResolvedValue([]),
      } as unknown as WorkOrderAvailabilityService,
    ),
    new LeaseLifecycleService(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
    ),
    new DepositService(undefined as never, undefined as never),
    new TenantsService(undefined as never, undefined as never),
    new MetersService(undefined as never),
    new LeaseChargesService(
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
    ),
  );
  return { repos, manager, importer, givenApartment, givenRoom, givenLease };
};

beforeEach(() => {
  (saveMeterReading as jest.Mock).mockClear();
});

describe('HistoryImporter.check', () => {
  it('公寓编号不存在时定位到公寓编号列', async () => {
    const { manager, importer } = setup();
    const errors = await importer.check(manager, [row()]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentCode',
        message: expect.stringContaining('GY001'),
      }),
    ]);
  });

  it('新增行一律要求空置房间（含结束日期早于今天的行）', async () => {
    const { manager, importer, givenApartment, givenRoom } = setup();
    givenApartment();
    givenRoom(RoomStatus.OCCUPIED);
    const errors = await importer.check(manager, [row()]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'roomNo',
        message: expect.stringContaining('空置'),
      }),
    ]);
    const pastEnded = await importer.check(manager, [
      row({ endDate: '2026-01-31' }),
    ]);
    expect(pastEnded).toEqual([
      expect.objectContaining({
        field: 'roomNo',
        message: expect.stringContaining('空置'),
      }),
    ]);
  });

  it('公寓未交付时拒绝迁入在住租约', async () => {
    const { manager, importer, givenApartment, givenRoom } = setup();
    givenApartment({
      id: 'apt-1',
      name: '阳光公寓',
      status: ApartmentStatus.PREPARING,
    });
    givenRoom();
    const errors = await importer.check(manager, [row()]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentCode',
        message: expect.stringContaining('合同尚未生效'),
      }),
    ]);
  });

  it('基准读数按上次出账月检查同月冲突', async () => {
    const { manager, repos, importer, givenApartment, givenRoom } = setup();
    givenApartment();
    givenRoom();
    repos.get(Meter)!.findOneBy.mockResolvedValue({ id: 'meter-1' });
    repos.get(MeterReading)!.findOneBy.mockResolvedValue({ value: 100 });
    const errors = await importer.check(manager, [
      row({ startDate: '2026-01-20', waterBaseline: 128 }),
    ]);
    // 出账日为每月 20 号，未到迁入日（2026-09-16）：按归属月 2026-08 查已有读数
    expect(repos.get(MeterReading)!.findOneBy).toHaveBeenCalledWith({
      meterId: 'meter-1',
      month: new Date('2026-08-01T00:00:00Z'),
    });
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'waterBaseline',
        message: expect.stringContaining('归属月（2026-08）'),
      }),
    ]);
  });

  it('编号不存在、房间不一致、修改开始日期分别报错', async () => {
    const { manager, importer, givenApartment } = setup();
    givenApartment();
    const errors = await importer.check(manager, [row({ leaseRef: 'ZL9999' })]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'leaseRef',
        message: expect.stringContaining('不存在'),
      }),
    ]);

    const second = setup();
    second.givenApartment();
    second.givenLease();
    const mismatch = await second.importer.check(second.manager, [
      row({ leaseRef: 'ZL0001', roomNo: '0102' }),
    ]);
    expect(mismatch).toEqual([
      expect.objectContaining({
        field: 'roomNo',
        message: expect.stringContaining('不能修改'),
      }),
    ]);

    const third = setup();
    third.givenApartment();
    third.givenLease();
    const moved = await third.importer.check(third.manager, [
      row({ leaseRef: 'ZL0001', startDate: '2026-02-01' }),
    ]);
    expect(moved).toEqual([
      expect.objectContaining({
        field: 'startDate',
        message: expect.stringContaining('不可修改'),
      }),
    ]);
  });

  it('租金变化在无账单时放行、有账单时拒绝；押金变化始终拒绝', async () => {
    const { manager, importer, givenApartment, givenLease } = setup();
    givenApartment();
    givenLease();
    expect(
      await importer.check(manager, [
        row({ leaseRef: 'ZL0001', rentAmount: 2000 }),
      ]),
    ).toEqual([]);

    const withBills = setup();
    withBills.givenApartment();
    withBills.givenLease();
    withBills.repos.get(Bill)!.existsBy.mockResolvedValue(true);
    const errors = await withBills.importer.check(withBills.manager, [
      row({ leaseRef: 'ZL0001', rentAmount: 2000 }),
    ]);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'rentAmount',
        message: expect.stringContaining('已产生账单'),
      }),
    ]);

    const deposit = setup();
    deposit.givenApartment();
    deposit.givenLease();
    const depositErrors = await deposit.importer.check(deposit.manager, [
      row({ leaseRef: 'ZL0001', depositAmount: 1 }),
    ]);
    expect(depositErrors).toEqual([
      expect.objectContaining({
        field: 'depositAmount',
        message: expect.stringContaining('押金管理'),
      }),
    ]);
  });
});

describe('HistoryImporter.check（注入公寓解析）', () => {
  it('resolver 解析成功时不再查库，operatingAssumed 跳过「须可经营」前置', async () => {
    const { manager, repos, importer } = setup();
    const errors = await importer.check(manager, [row()], () =>
      Promise.resolve({
        apartment: {
          id: 'migration:gy001',
          name: '阳光公寓',
          status: ApartmentStatus.PREPARING,
        } as Apartment,
        operatingAssumed: true,
      }),
    );
    expect(errors).toEqual([]);
    expect(repos.get(Apartment)!.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('resolver 返回 DB 公寓（operatingAssumed=false）时仍按原规则校验经营状态', async () => {
    const { manager, importer, givenRoom } = setup();
    givenRoom();
    const errors = await importer.check(manager, [row()], () =>
      Promise.resolve({
        apartment: {
          id: 'apt-1',
          name: '阳光公寓',
          status: ApartmentStatus.CLOSED,
        } as Apartment,
        operatingAssumed: false,
      }),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentCode',
        message: expect.stringContaining('合同尚未生效'),
      }),
    ]);
  });

  it('resolver 返回 null 时定位到公寓编号列', async () => {
    const { manager, importer } = setup();
    const errors = await importer.check(manager, [row()], () =>
      Promise.resolve(null),
    );
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentCode',
        message: expect.stringContaining('不存在'),
      }),
    ]);
  });

  it('同文件未落库占位公寓（inFilePending）不触碰房间等数据库校验', async () => {
    const { manager, repos, importer } = setup();
    const errors = await importer.check(manager, [row()], () =>
      Promise.resolve({
        apartment: {
          id: 'migration:gy001',
          name: '阳光公寓',
          status: ApartmentStatus.OPERATING,
        } as Apartment,
        operatingAssumed: true,
        inFilePending: true,
      }),
    );
    expect(errors).toEqual([]);
    // 占位 ID 非 uuid，绝不能用去查询房间等数据库记录
    expect(repos.get(Room)!.findOne).not.toHaveBeenCalled();
  });
});

describe('HistoryImporter.execute', () => {
  it('新增在住租约：生成编号、押金全额收齐、基准读数按表接续、下账期起出账', async () => {
    const { manager, repos, importer, givenApartment, givenRoom } = setup();
    givenApartment();
    givenRoom();
    const outcome = await importer.execute(
      manager,
      [
        row({
          tenantName: '张三',
          tenantPhone: '19900000000',
          depositAmount: 3600,
          waterUnitPrice: 4.5,
          waterBaseline: 128,
        }),
      ],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );

    expect(outcome.outcomes[0]).toMatchObject({
      leaseRef: 'ZL0001',
      action: 'CREATED',
    });
    const leaseSave = repos.get(Lease)!.save.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(leaseSave.status).toBe(LeaseStatus.ACTIVE);
    expect(leaseSave.rentCycle).toBe(RentCycle.MONTHLY);
    // 编号列与迁入编号同步写入
    expect(leaseSave.ref).toBe('ZL0001');
    // 基准读数在租约落库后回填：update 调用携带最终接续资料
    const handoverUpdate = repos
      .get(Lease)!
      .update.mock.calls.find(
        ([, patch]) => 'importHandover' in (patch as Record<string, unknown>),
      ) as unknown as [string, { importHandover: Record<string, unknown> }];
    // 2026-01-01 起租月付，首个不早于 2026-09-16 的账期日是 2026-10-01
    expect(handoverUpdate[1].importHandover.rentFrom).toBe('2026-10-01');
    expect(handoverUpdate[1].importHandover.managementStatus).toBe('MANAGED');
    expect(handoverUpdate[1].importHandover.waterBillingMode).toBe('METERED');
    expect(handoverUpdate[1].importHandover.powerBillingMode).toBe('INCLUDED');

    expect(repos.get(Deposit)!.save).toHaveBeenCalledWith(
      expect.objectContaining({ paidAmount: 3600, status: 'PAID' }),
    );
    expect(repos.get(DepositTransaction)!.save).toHaveBeenCalledWith(
      expect.objectContaining({
        type: DepositTransactionType.CHARGE,
        amount: 3600,
      }),
    );
    expect(saveMeterReading).toHaveBeenCalledTimes(1);
    // 出账日为每月 1 号，早于迁入日（2026-09-16）：上次出账在 9 月，基准读数归属 2026-09
    expect(saveMeterReading).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        value: 128,
        month: new Date('2026-09-01T00:00:00Z'),
      }),
    );
    expect(repos.get(Room)!.update).toHaveBeenCalledWith(
      'room-1',
      expect.objectContaining({ status: RoomStatus.OCCUPIED }),
    );
    expect(repos.get(Room)!.update).toHaveBeenCalledWith('room-1', {
      managedAt: expect.any(Date),
    });
  });

  it('出账日在迁入日之后时基准读数归属上月', async () => {
    const { manager, importer, givenApartment, givenRoom } = setup();
    givenApartment();
    givenRoom();
    await importer.execute(
      manager,
      [
        row({
          startDate: '2026-01-20',
          tenantName: '张三',
          tenantPhone: '19900000000',
          waterBaseline: 128,
        }),
      ],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );
    // 出账日为每月 20 号，未到迁入日（2026-09-16）：上次出账在 8 月，基准读数归属 2026-08
    expect(saveMeterReading).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        value: 128,
        month: new Date('2026-08-01T00:00:00Z'),
      }),
    );
  });

  it.each([
    ['张三', ''],
    ['', '19900000001'],
    ['', ''],
  ])('导入缺项保留真实联系方式并标为待补录：%s %s', async (name, phone) => {
    const { manager, repos, importer, givenApartment, givenRoom } = setup();
    givenApartment();
    givenRoom();
    const { warnings } = await importer.execute(
      manager,
      [row({ tenantName: name, tenantPhone: phone })],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );
    expect(warnings).toHaveLength(1);
    expect(repos.get(Tenant)!.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: name || null,
        phone: phone || null,
        profileStatus: 'PENDING',
      }),
    );
  });

  it('结束日期早于今天的行迁入为不定期租约：原结束日留痕、按在住接续出账', async () => {
    const { manager, repos, importer, givenApartment, givenRoom } = setup();
    givenApartment();
    givenRoom();
    await importer.execute(
      manager,
      [row({ endDate: '2026-01-31' })],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );
    const leaseSave = repos.get(Lease)!.save.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(leaseSave.status).toBe(LeaseStatus.ACTIVE);
    expect(leaseSave.endDate).toBeNull();
    expect(leaseSave.originalEndDate).toEqual(new Date('2026-01-31T00:00:00Z'));
    expect(leaseSave.autoRenewedAt).toBeInstanceOf(Date);
    const handoverUpdate = repos
      .get(Lease)!
      .update.mock.calls.find(
        ([, patch]) => 'importHandover' in (patch as Record<string, unknown>),
      ) as unknown as [string, { importHandover: Record<string, unknown> }];
    // 2026-01-01 起租月付，首个不早于 2026-09-16 的账期日是 2026-10-01
    expect(handoverUpdate[1].importHandover.rentFrom).toBe('2026-10-01');
    expect(handoverUpdate[1].importHandover.termType).toBe('不定期');
    expect(handoverUpdate[1].importHandover.occupancy).toBe('在住');
    expect(repos.get(Room)!.update).toHaveBeenCalledWith(
      'room-1',
      expect.objectContaining({ status: RoomStatus.OCCUPIED }),
    );
  });

  it('更新行：补齐待补录租客信息记为 UPDATED，无变化记为 UNCHANGED', async () => {
    const { manager, repos, importer, givenLease } = setup();
    givenLease({
      tenant: {
        id: 'tenant-1',
        name: '',
        phone: '',
        profileStatus: 'PENDING',
      },
    });
    repos.get(Tenant)!.findOneOrFail.mockResolvedValue({
      id: 'tenant-1',
      name: '',
      phone: '',
      profileStatus: 'PENDING',
    });
    const outcome = await importer.execute(
      manager,
      [
        row({
          leaseRef: 'ZL0001',
          tenantName: '张三',
          tenantPhone: '19900000000',
        }),
      ],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );
    expect(outcome.outcomes[0]).toMatchObject({
      action: 'UPDATED',
      leaseRef: 'ZL0001',
    });
    expect(repos.get(Tenant)!.update).toHaveBeenCalledWith('tenant-1', {
      name: '张三',
      phone: '19900000000',
      profileStatus: 'COMPLETE',
    });

    const untouched = setup();
    untouched.givenLease();
    const result = await untouched.importer.execute(
      untouched.manager,
      [row({ leaseRef: 'ZL0001' })],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );
    expect(result.outcomes[0].action).toBe('UNCHANGED');
  });

  it('编号顺序分配并跳过已占用', async () => {
    const { manager, repos, importer, givenApartment, givenRoom, givenLease } =
      setup();
    givenApartment();
    givenRoom();
    givenLease();
    repos.get(Lease)!.find.mockResolvedValue([
      { id: 'lease-1', ref: 'ZL0001' },
      { id: 'lease-2', ref: 'ZL0002' },
    ]);
    const { outcomes } = await importer.execute(
      manager,
      [row()],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );
    expect(outcomes[0].leaseRef).toBe('ZL0003');
  });

  it('更新行同时写入固定费金额', async () => {
    const { manager, repos, importer, givenLease } = setup();
    givenLease();
    await importer.execute(
      manager,
      [row({ leaseRef: 'ZL0001', managementFee: 80 })],
      'batch-1',
      '台账.xlsx',
      'op-1',
    );
    expect(repos.get(LeaseFee)!.save).toHaveBeenCalledWith(
      expect.objectContaining({
        leaseId: 'lease-1',
        name: '管理费',
        amount: 80,
      }),
    );
  });

  it('注入 resolver 时按预解析公寓落地，resolver 返回 null 抛错回滚', async () => {
    const { manager, repos, importer, givenRoom } = setup();
    givenRoom();
    const resolved = {
      id: 'apt-9',
      name: '同文件公寓',
      currentMasterLeaseId: 'ml-9',
      status: ApartmentStatus.OPERATING,
    } as Apartment;
    const { outcomes } = await importer.execute(
      manager,
      [row()],
      'batch-1',
      '台账.xlsx',
      'op-1',
      () => Promise.resolve({ apartment: resolved, operatingAssumed: true }),
    );
    expect(outcomes[0]).toMatchObject({ action: 'CREATED' });
    const leaseSave = repos.get(Lease)!.save.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(leaseSave.roomId).toBeDefined();

    const failing = setup();
    await expect(
      failing.importer.execute(
        failing.manager,
        [row()],
        'batch-1',
        '台账.xlsx',
        'op-1',
        () => Promise.resolve(null),
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
