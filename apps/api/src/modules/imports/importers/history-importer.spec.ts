import type { EntityManager } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { Lease, LeaseStatus } from '../../leases/entities/lease.entity';
import { LeaseFee } from '../../leases/entities/lease-fee.entity';
import { Deposit } from '../../leases/entities/deposit.entity';
import { DepositTransaction } from '../../leases/entities/deposit-transaction.entity';
import { Bill } from '../../bills/entities/bill.entity';
import { BillItem } from '../../bills/entities/bill-item.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import type { ImportHandoverService } from '../import-handover.service';
import { ImportRecord } from '../entities/import-record.entity';
import { ImportSource } from '../entities/import-source.entity';
import { ImportLink } from '../entities/import-link.entity';
import { HistoryImporter } from './history-importer';
import type { HistoryImportData } from '../types/history-row.type';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  findOneByOrFail: jest.Mock;
  findOneOrFail: jest.Mock;
  save: jest.Mock;
  create: jest.Mock;
  upsert: jest.Mock;
  createQueryBuilder: jest.Mock;
};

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
  BillItem,
  MeterReading,
  ImportRecord,
  ImportSource,
  ImportLink,
];

const repoMock = (): RepoMock => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
  findOneBy: jest.fn().mockResolvedValue(null),
  findOneByOrFail: jest.fn().mockResolvedValue({ id: 'source-1' }),
  findOneOrFail: jest.fn().mockResolvedValue(null),
  save: jest.fn((value: object) =>
    Promise.resolve({ id: 'saved-1', ...value }),
  ),
  create: jest.fn((value: object) => value),
  upsert: jest.fn().mockResolvedValue(undefined),
  createQueryBuilder: jest.fn(() => ({
    where: () => ({ getMany: jest.fn().mockResolvedValue([]) }),
  })),
});

/** 只准备导入器实际调用的仓库；缺少仓库会直接报错，避免假通过。 */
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
  const apartment = (id = 'apt-1') =>
    repos.get(Apartment)!.createQueryBuilder.mockReturnValue({
      where: () => ({ getMany: () => Promise.resolve([{ id, name: '公寓' }]) }),
    });
  const room = () => {
    const value = {
      id: 'room-1',
      roomNo: '001',
      apartmentId: 'apt-1',
      status: RoomStatus.VACANT,
    };
    repos.get(Room)!.findOneBy.mockResolvedValue(value);
    repos.get(Room)!.findOne.mockResolvedValue(value);
    return value;
  };
  return {
    repos,
    manager,
    apartment,
    room,
    importer: new HistoryImporter({} as ImportHandoverService),
  };
};

const options = {
  sourceName: '台账',
  cutoffDate: '2026-09-01',
  mode: 'INITIAL',
} as const;

const run = (
  context: ReturnType<typeof setup>,
  data: Partial<HistoryImportData>,
) =>
  context.importer.execute(
    context.manager,
    { leases: [], bills: [], readings: [], ...data },
    { ...options },
    'batch-1',
    'op-1',
  );

describe('历史事实导入不再受数据截止日限制', () => {
  it('数据截止日之后的抄表事实照常导入', async () => {
    const context = setup();
    context.apartment();
    context.room();
    const meter = {
      id: 'meter-1',
      roomId: 'room-1',
      code: 'W1',
      type: MeterType.WATER,
      initialValue: 0,
    };
    context.repos.get(Meter)!.find.mockResolvedValue([meter]);
    context.repos.get(Meter)!.findOneOrFail.mockResolvedValue(meter);
    context.repos
      .get(MeterReading)!
      .save.mockImplementation((value: object) =>
        Promise.resolve({ id: 'reading-1', ...value }),
      );

    const result = await run(context, {
      readings: [
        {
          rowNumber: 2,
          apartmentName: '公寓',
          roomNo: '001',
          readingDate: '2026-09-05',
          waterValue: 123,
        },
      ],
    });

    expect(result.stats.meterReadings).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it('数据截止日之后的出账事实照常导入', async () => {
    const context = setup();
    context.apartment();
    const leaseRef = '11111111-1111-4111-8111-111111111111';
    context.repos.get(Lease)!.findOne.mockResolvedValue({
      id: leaseRef,
      roomId: 'room-1',
      importHandover: null,
    });
    context.repos
      .get(Bill)!
      .save.mockImplementation((value: object) =>
        Promise.resolve({ id: 'bill-1', ...value }),
      );
    context.repos
      .get(Bill)!
      .findOneBy.mockResolvedValue({ id: 'bill-1', leaseId: leaseRef });

    const result = await run(context, {
      bills: [
        {
          rowNumber: 2,
          apartmentName: '公寓',
          leaseRef,
          billRef: 'B1',
          billingDate: '2026-09-05',
          dueDate: '2026-09-10',
          periodStart: '2026-08-01',
          periodEnd: '2026-08-31',
          rentAmount: 1800,
          totalAmount: 1800,
          paidAmount: 1800,
        },
      ],
    });

    expect(result.stats.bills).toBe(1);
  });

  it('数据截止日之后的起租与退租事实照常导入', async () => {
    const context = setup();
    context.apartment();
    context.room();
    context.repos.get(Tenant)!.save.mockResolvedValue({ id: 'tenant-1' });
    const leaseRepo = context.repos.get(Lease)!;
    leaseRepo.save.mockImplementation((value: object) =>
      Promise.resolve({ id: 'lease-1', ...value }),
    );

    const result = await run(context, {
      leases: [
        {
          rowNumber: 2,
          apartmentName: '公寓',
          roomNo: '001',
          leaseRef: 'L1',
          tenantName: '租客',
          tenantPhone: '13800000001',
          startDate: '2026-09-02',
          endDate: '2027-09-01',
          termType: '固定期限',
          occupancy: '已退租',
          terminatedDate: '2026-09-10',
          rentAmount: 1800,
          rentCycle: '月付',
        },
      ],
    });

    expect(result.stats.leases).toBe(1);
    expect(leaseRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: new Date('2026-09-02T00:00:00Z'),
        terminatedAt: new Date('2026-09-10T00:00:00Z'),
        status: LeaseStatus.TERMINATED,
      }),
    );
  });
});
