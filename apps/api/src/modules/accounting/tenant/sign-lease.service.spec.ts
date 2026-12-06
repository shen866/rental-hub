import { DataSource } from 'typeorm';
import { RoomStatus } from '../../apartments/entities/room.entity';
import { MasterLeaseStatus } from '../../master-leases/entities/master-lease.entity';
import { LeasesService } from '../../leases';
import { SignLeaseService } from './sign-lease.service';
import { LeaseStatus } from '../../leases/entities/lease.entity';

describe('SignLeaseService', () => {
  const room = {
    id: 'r1',
    status: RoomStatus.VACANT,
    apartment: {
      id: 'a1',
      currentMasterLeaseId: 'ml1',
    },
  };
  const masterLease = {
    id: 'ml1',
    performanceStatus: 'OPERATING',
    endDate: new Date('2099-12-31'),
    status: MasterLeaseStatus.ACTIVE,
    waterUnitPrice: 4,
    powerUnitPrice: 0.8,
  };
  const dto = {
    roomId: 'r1',
    tenant: { name: '张三', phone: '19900000000' },
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    rentCycle: 'MONTHLY',
    rentAmount: 3000,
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
    const roomLifecycle = { occupyRoomForLease: jest.fn() };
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
      billing as never,
      outbox as never,
      {} as never,
      {} as never,
      leasesService as never,
      {} as never,
    );

    const result = await service.execute(dto as never);

    expect(result.status).toBe(LeaseStatus.ACTIVE);
    expect(roomLifecycle.occupyRoomForLease).toHaveBeenCalledWith(
      manager,
      'r1',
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
      {} as never,
      {} as never,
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

describe('LeasesService 租约收费条款', () => {
  const service = Object.create(LeasesService.prototype) as LeasesService;

  it('租约按本合同保存水电单价，不要求独立管理费字段', () => {
    const terms = service.resolveLeaseTerms({
      rentAmount: 3000,
      waterUnitPrice: 5,
      powerUnitPrice: 1,
    });
    expect(terms).toMatchObject({
      waterUnitPrice: 5,
      powerUnitPrice: 1,
    });
  });

  it('缺少租约水电单价时拒绝保存', () => {
    expect(() =>
      service.resolveLeaseTerms({
        rentAmount: 3000,
      }),
    ).toThrow('请填写租约水电单价');
  });
});
