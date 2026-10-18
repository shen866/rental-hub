import { ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { RoomLifecycleService } from '../../apartments';
import { BillingEngineService } from '../../bills';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { LeaseStatus, RentCycle } from '../entities/lease.entity';
import { LeasesService } from './leases.service';
import { SignLeaseService } from './sign-lease.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

describe('SignLeaseService', () => {
  let useCase: SignLeaseService;
  let manager: object;
  let dataSource: { transaction: jest.Mock };
  let leasesService: {
    assertSignable: jest.Mock;
    createLeaseRecord: jest.Mock;
    getById: jest.Mock;
  };
  let roomLifecycle: { occupyVacantRoom: jest.Mock };
  let billingEngine: {
    saveInitialReadings: jest.Mock;
    billUpTo: jest.Mock;
  };

  const baseDto: CreateLeaseDto = {
    roomId: 'room1',
    tenantId: 'tenant1',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
    rentCycle: RentCycle.MONTHLY,
    rentAmount: 1000,
    waterUnitPrice: 5,
    powerUnitPrice: 1,
  };

  beforeEach(async () => {
    manager = {};
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    leasesService = {
      assertSignable: jest.fn().mockResolvedValue({ room: { id: 'room1' } }),
      createLeaseRecord: jest.fn(),
      getById: jest.fn().mockResolvedValue({ id: 'lease1' }),
    };
    roomLifecycle = { occupyVacantRoom: jest.fn() };
    billingEngine = {
      saveInitialReadings: jest.fn(),
      billUpTo: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SignLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: LeasesService, useValue: leasesService },
        { provide: RoomLifecycleService, useValue: roomLifecycle },
        { provide: BillingEngineService, useValue: billingEngine },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    useCase = module.get(SignLeaseService);
  });

  it('DRAFT 签约：只写租约，不触发抄表/占房/账单', async () => {
    leasesService.createLeaseRecord.mockResolvedValue({
      lease: { id: 'lease1', status: LeaseStatus.DRAFT },
      fees: [],
    });
    const result = await useCase.execute({
      ...baseDto,
      status: LeaseStatus.DRAFT,
    });

    expect(leasesService.assertSignable).toHaveBeenCalledWith(
      expect.objectContaining({ status: LeaseStatus.DRAFT }),
    );
    expect(leasesService.createLeaseRecord).toHaveBeenCalledWith(
      manager,
      expect.anything(),
    );
    expect(billingEngine.saveInitialReadings).not.toHaveBeenCalled();
    expect(roomLifecycle.occupyVacantRoom).not.toHaveBeenCalled();
    expect(billingEngine.billUpTo).not.toHaveBeenCalled();
    expect(leasesService.getById).toHaveBeenCalledWith('lease1');
    expect(result).toEqual({ id: 'lease1' });
  });

  it('ACTIVE 签约：先占用房间，再编排初始读数与首期账单（押金随首期出账）', async () => {
    const lease = {
      id: 'lease1',
      status: LeaseStatus.ACTIVE,
      depositAmount: 2000,
      keyDepositAmount: 100,
    };
    const fees = [{ id: 'f1', name: '管理费' }];
    leasesService.createLeaseRecord.mockResolvedValue({ lease, fees });

    await useCase.execute({
      ...baseDto,
      status: LeaseStatus.ACTIVE,
      roomDepositAmount: 2000,
      keyDepositAmount: 100,
      initialWaterReading: 10,
      initialPowerReading: 20,
    });

    expect(billingEngine.saveInitialReadings).toHaveBeenCalledWith(
      lease,
      10,
      20,
      manager,
    );
    expect(roomLifecycle.occupyVacantRoom).toHaveBeenCalledWith(
      manager,
      'room1',
    );
    expect(
      roomLifecycle.occupyVacantRoom.mock.invocationCallOrder[0],
    ).toBeLessThan(leasesService.createLeaseRecord.mock.invocationCallOrder[0]);
    expect(billingEngine.billUpTo).toHaveBeenCalledWith('lease1', { manager });
  });

  it('占房冲突时租约、读数和账单都不保存', async () => {
    roomLifecycle.occupyVacantRoom.mockRejectedValue(
      new ConflictException('房间当前不是空置状态，无法占用，请刷新后重试'),
    );

    await expect(
      useCase.execute({ ...baseDto, status: LeaseStatus.ACTIVE }),
    ).rejects.toThrow(ConflictException);

    expect(leasesService.createLeaseRecord).not.toHaveBeenCalled();
    expect(billingEngine.saveInitialReadings).not.toHaveBeenCalled();
    expect(billingEngine.billUpTo).not.toHaveBeenCalled();
  });
});
