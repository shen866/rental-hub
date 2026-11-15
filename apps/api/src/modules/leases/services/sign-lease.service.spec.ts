import { DataSource } from 'typeorm';
import { PricingMode } from '../../apartments/entities/apartment.entity';
import { RoomStatus } from '../../apartments/entities/room.entity';
import { MasterLeaseStatus } from '../../master-leases/entities/master-lease.entity';
import { LeasesService } from './leases.service';
import { SignLeaseService } from './sign-lease.service';
import { LeaseStatus } from '../entities/lease.entity';

describe('SignLeaseService', () => {
  const room = {
    id: 'r1',
    status: RoomStatus.VACANT,
    apartment: {
      id: 'a1',
      pricingMode: PricingMode.MANAGEMENT_FEE,
      currentMasterLeaseId: 'ml1',
    },
  };
  const masterLease = {
    id: 'ml1',
    status: MasterLeaseStatus.ACTIVE,
    waterUnitPrice: 4,
    powerUnitPrice: 0.8,
  };
  const dto = {
    roomId: 'r1',
    tenantId: 't1',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    rentCycle: 'MONTHLY',
    rentAmount: 3000,
    managementFee: 100,
    initialWaterReading: 120,
    initialPowerReading: 80,
  };

  it('签约即生效并占用房间，独立生成账单', async () => {
    const lease = {
      id: 'l1',
      status: LeaseStatus.ACTIVE,
      startDate: new Date(dto.startDate),
      endDate: new Date(dto.endDate),
      reservedUntil: new Date('2026-01-03T00:00:00Z'),
    };
    const leasesService = {
      assertSignable: jest.fn().mockResolvedValue({ room, masterLease }),
      createLeaseRecord: jest.fn().mockResolvedValue(lease),
      getById: jest.fn().mockResolvedValue(lease),
    };
    const roomLifecycle = { reserveRoom: jest.fn() };
    const billing = {
      saveInitialReadings: jest.fn(),
      billUpTo: jest.fn(),
    };
    const manager = {
      getRepository: jest.fn(() => ({
        findOne: jest.fn().mockResolvedValue(masterLease),
      })),
    };
    const dataSource = {
      transaction: jest.fn((callback) => callback(manager)),
    };
    const outbox = { record: jest.fn() };
    const service = new SignLeaseService(
      dataSource as unknown as DataSource,
      leasesService as never,
      roomLifecycle as never,
      billing as never,
      outbox as never,
    );

    const result = await service.execute(dto as never);

    expect(result.status).toBe(LeaseStatus.ACTIVE);
    expect(roomLifecycle.reserveRoom).toHaveBeenCalledWith(
      manager,
      'r1',
      null,
      lease.startDate,
      lease.endDate,
    );
    expect(billing.billUpTo).toHaveBeenCalledWith('l1', { manager });
    expect(outbox.record).toHaveBeenCalled();
  });

  it('缺少入住表底数时拒绝签约', async () => {
    const service = new SignLeaseService(
      { transaction: jest.fn() } as unknown as DataSource,
      { assertSignable: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.execute({
        ...dto,
        initialWaterReading: undefined,
        initialPowerReading: undefined,
      } as never),
    ).rejects.toThrow('请填写入住当天的水表、电表底数');
  });
});

describe('LeasesService 计费规则', () => {
  const service = Object.create(LeasesService.prototype) as LeasesService;
  const masterLease = {
    waterUnitPrice: 4,
    powerUnitPrice: 0.8,
  } as never;

  it('新房源继承上游结算价并保留管理费', () => {
    const room = {
      apartment: { pricingMode: PricingMode.MANAGEMENT_FEE },
    } as never;
    const terms = service.resolveLeaseTerms(room, masterLease, {
      rentAmount: 3000,
      managementFee: 100,
    });
    expect(terms).toMatchObject({
      managementFee: 100,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
    });
  });

  it('新房源禁止水电加价，存量房源禁止管理费', () => {
    const newRoom = {
      apartment: { pricingMode: PricingMode.MANAGEMENT_FEE },
    } as never;
    expect(() =>
      service.resolveLeaseTerms(newRoom, masterLease, {
        rentAmount: 3000,
        waterUnitPrice: 5,
      }),
    ).toThrow('新签租约不得配置水电加价单价');

    const legacyRoom = {
      apartment: { pricingMode: PricingMode.UTILITY_MARGIN },
    } as never;
    expect(() =>
      service.resolveLeaseTerms(legacyRoom, masterLease, {
        rentAmount: 3000,
        managementFee: 100,
        waterUnitPrice: 5,
        powerUnitPrice: 1,
      }),
    ).toThrow('存量房源收益通过水电差价体现，不得另收管理费');
  });
});
