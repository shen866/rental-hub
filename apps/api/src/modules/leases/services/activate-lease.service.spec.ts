import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { LeaseStatus } from '../entities/lease.entity';
import { LeasesService } from './leases.service';
import { ActivateLeaseService } from './activate-lease.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

describe('ActivateLeaseService', () => {
  let useCase: ActivateLeaseService;
  let manager: object;
  let dataSource: { transaction: jest.Mock };
  let leasesService: {
    assertActivatable: jest.Mock;
    activateLeaseRecord: jest.Mock;
    getById: jest.Mock;
  };
  let roomLifecycle: { occupyVacantRoom: jest.Mock };
  let billingEngine: {
    countLeaseReadings: jest.Mock;
    saveInitialReadings: jest.Mock;
    billUpTo: jest.Mock;
  };

  const draftLease = {
    id: 'lease1',
    roomId: 'room1',
    status: LeaseStatus.DRAFT,
    startDate: new Date('2025-01-01'),
    endDate: new Date('2025-12-31'),
    depositAmount: 2000,
    keyDepositAmount: 100,
    fees: [],
  };

  beforeEach(async () => {
    manager = {};
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    leasesService = {
      assertActivatable: jest.fn().mockResolvedValue({ lease: draftLease }),
      activateLeaseRecord: jest
        .fn()
        .mockResolvedValue({ ...draftLease, status: LeaseStatus.ACTIVE }),
      getById: jest.fn().mockResolvedValue({
        id: 'lease1',
        status: LeaseStatus.ACTIVE,
      }),
    };
    roomLifecycle = { occupyVacantRoom: jest.fn() };
    billingEngine = {
      countLeaseReadings: jest.fn().mockResolvedValue(0),
      saveInitialReadings: jest.fn(),
      billUpTo: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivateLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: LeasesService, useValue: leasesService },
        { provide: RoomLifecycleService, useValue: roomLifecycle },
        { provide: BillingEngineService, useValue: billingEngine },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    useCase = module.get(ActivateLeaseService);
  });

  it('激活：先占房，再置 ACTIVE、补齐读数并生成首期账单（押金随首期出账）', async () => {
    const result = await useCase.execute('lease1');

    expect(leasesService.assertActivatable).toHaveBeenCalledWith('lease1');
    expect(leasesService.activateLeaseRecord).toHaveBeenCalledWith(
      manager,
      draftLease,
    );
    expect(billingEngine.countLeaseReadings).toHaveBeenCalledWith(
      'lease1',
      manager,
    );
    expect(billingEngine.saveInitialReadings).toHaveBeenCalledWith(
      expect.objectContaining({ status: LeaseStatus.ACTIVE }),
      0,
      0,
      manager,
    );
    expect(roomLifecycle.occupyVacantRoom).toHaveBeenCalledWith(
      manager,
      'room1',
    );
    expect(
      roomLifecycle.occupyVacantRoom.mock.invocationCallOrder[0],
    ).toBeLessThan(
      leasesService.activateLeaseRecord.mock.invocationCallOrder[0],
    );
    expect(billingEngine.billUpTo).toHaveBeenCalledWith('lease1', { manager });
    expect(leasesService.getById).toHaveBeenCalledWith('lease1');
    expect(result).toEqual({ id: 'lease1', status: LeaseStatus.ACTIVE });
  });

  it('已有读数时不重复补齐', async () => {
    billingEngine.countLeaseReadings.mockResolvedValue(2);
    await useCase.execute('lease1');
    expect(billingEngine.saveInitialReadings).not.toHaveBeenCalled();
  });

  it('占房冲突时租约保持草稿，不补齐读数也不生成账单', async () => {
    roomLifecycle.occupyVacantRoom.mockRejectedValue(
      new ConflictException('房间当前不是空置状态，无法占用，请刷新后重试'),
    );

    await expect(useCase.execute('lease1')).rejects.toThrow(ConflictException);

    expect(leasesService.activateLeaseRecord).not.toHaveBeenCalled();
    expect(billingEngine.saveInitialReadings).not.toHaveBeenCalled();
    expect(billingEngine.billUpTo).not.toHaveBeenCalled();
  });
});
