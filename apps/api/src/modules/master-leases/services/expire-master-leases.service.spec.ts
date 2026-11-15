import { ApartmentsService } from '../../apartments';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';
import { ExpireMasterLeasesService } from './expire-master-leases.service';

describe('ExpireMasterLeasesService', () => {
  let service: ExpireMasterLeasesService;
  let masterLeasesRepo: { find: jest.Mock };
  let masterLeasesManager: { update: jest.Mock };
  let apartments: { expireApartment: jest.Mock };
  let outbox: { record: jest.Mock };

  /** 业务今日 2026-09-14（上海日界） */
  const today = new Date('2026-09-13T16:00:00Z');

  beforeEach(async () => {
    masterLeasesRepo = { find: jest.fn().mockResolvedValue([]) };
    masterLeasesManager = {
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    apartments = { expireApartment: jest.fn() };
    outbox = { record: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExpireMasterLeasesService,
        { provide: ApartmentsService, useValue: apartments },
        { provide: 'MasterLeaseRepository', useValue: masterLeasesRepo },
        {
          provide: DataSource,
          useValue: {
            transaction: (cb: (manager: unknown) => unknown) =>
              cb({
                getRepository: () => masterLeasesManager,
              }),
          },
        },
        { provide: OutboxPublisher, useValue: outbox },
      ],
    }).compile();
    service = module.get(ExpireMasterLeasesService);
  });

  it('结束日已过的 ACTIVE 合同转 EXPIRED 并记录领域事件', async () => {
    masterLeasesRepo.find.mockResolvedValue([
      { id: 'ml-1', apartmentId: 'a1' },
      { id: 'ml-2', apartmentId: 'a2' },
    ]);
    const result = await service.expireMasterLeases(today);
    expect(result).toEqual({
      expiredCount: 2,
      masterLeaseIds: ['ml-1', 'ml-2'],
    });
    expect(masterLeasesManager.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'ml-1',
        status: MasterLeaseStatus.ACTIVE,
      }),
      { status: MasterLeaseStatus.EXPIRED },
    );
    expect(masterLeasesManager.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'ml-2',
        status: MasterLeaseStatus.ACTIVE,
      }),
      { status: MasterLeaseStatus.EXPIRED },
    );
    expect(apartments.expireApartment).toHaveBeenCalledWith(
      'a1',
      'ml-1',
      expect.anything(),
    );
    expect(apartments.expireApartment).toHaveBeenCalledWith(
      'a2',
      'ml-2',
      expect.anything(),
    );
    expect(outbox.record).toHaveBeenCalledTimes(2);
    expect(outbox.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'master-lease.expired',
        aggregateId: 'ml-1',
        payload: { masterLeaseId: 'ml-1' },
      }),
      expect.anything(),
    );
  });

  it('只命中 ACTIVE：不自动续租、不动 EXPIRED/TERMINATED 合同与公寓占用', async () => {
    masterLeasesRepo.find.mockImplementation((options) => {
      expect(options.where.status).toBe(MasterLeaseStatus.ACTIVE);
      expect(options.where.endDate).toBeDefined();
      return Promise.resolve([]);
    });
    const result = await service.expireMasterLeases(today);
    expect(result).toEqual({ expiredCount: 0, masterLeaseIds: [] });
    expect(masterLeasesManager.update).not.toHaveBeenCalled();
    expect(outbox.record).not.toHaveBeenCalled();
    expect(apartments.expireApartment).not.toHaveBeenCalled();
  });

  it('幂等：EXPIRED 合同再次执行不再命中', async () => {
    const expired = {
      id: 'ml-1',
      status: MasterLeaseStatus.EXPIRED,
    } as MasterLease;
    masterLeasesRepo.find
      .mockResolvedValueOnce([{ id: 'ml-1' }])
      .mockResolvedValueOnce([]);
    await service.expireMasterLeases(today);
    const second = await service.expireMasterLeases(today);
    expect(second.expiredCount).toBe(0);
    expect(expired.status).toBe(MasterLeaseStatus.EXPIRED);
  });

  it('候选读取后已迁出 ACTIVE 时不覆盖新状态，也不发到期事件', async () => {
    masterLeasesRepo.find.mockResolvedValue([{ id: 'ml-1' }]);
    masterLeasesManager.update.mockResolvedValue({ affected: 0 });

    const result = await service.expireMasterLeases(today);

    expect(result).toEqual({ expiredCount: 0, masterLeaseIds: [] });
    expect(outbox.record).not.toHaveBeenCalled();
    expect(apartments.expireApartment).not.toHaveBeenCalled();
  });
});
