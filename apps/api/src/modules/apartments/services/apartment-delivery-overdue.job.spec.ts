import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, In, LessThanOrEqual } from 'typeorm';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { Apartment, ApartmentStatus } from '../entities/apartment.entity';
import { ApartmentDeliveryOverdueJob } from './apartment-delivery-overdue.job';

describe('ApartmentDeliveryOverdueJob', () => {
  let job: ApartmentDeliveryOverdueJob;
  let apartmentRepo: {
    find: jest.Mock;
    update: jest.Mock;
  };
  let masterLeaseRepo: {
    find: jest.Mock;
  };
  let outbox: { record: jest.Mock };
  let dataSource: { getRepository: jest.Mock; transaction: jest.Mock };

  beforeEach(async () => {
    apartmentRepo = {
      find: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    masterLeaseRepo = { find: jest.fn() };
    outbox = { record: jest.fn() };
    dataSource = {
      getRepository: jest.fn((entity) => {
        if (entity === Apartment) return apartmentRepo;
        if (entity === MasterLease) return masterLeaseRepo;
        return undefined;
      }),
      transaction: jest.fn((cb) =>
        cb({
          getRepository: (entity: unknown) => {
            if (entity === Apartment) return apartmentRepo;
            if (entity === MasterLease) return masterLeaseRepo;
            return undefined;
          },
        }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ApartmentDeliveryOverdueJob,
        { provide: DataSource, useValue: dataSource },
        { provide: OutboxPublisher, useValue: outbox },
      ],
    }).compile();

    job = module.get(ApartmentDeliveryOverdueJob);
  });

  it('无待交付公寓时直接返回', async () => {
    apartmentRepo.find.mockResolvedValue([]);
    await job.checkOverdue();
    expect(masterLeaseRepo.find).not.toHaveBeenCalled();
  });

  it('将到期待交付公寓标记为逾期并写入 Outbox', async () => {
    apartmentRepo.find.mockResolvedValue([
      { id: 'a1', currentMasterLeaseId: 'ml1' },
      { id: 'a2', currentMasterLeaseId: 'ml2' },
    ]);
    masterLeaseRepo.find.mockResolvedValue([
      { id: 'ml1', apartmentId: 'a1', deliveryDate: new Date('2024-12-01') },
    ]);

    await job.checkOverdue();

    expect(masterLeaseRepo.find).toHaveBeenCalledWith({
      where: {
        id: In(['ml1', 'ml2']),
        deliveryDate: LessThanOrEqual(expect.any(Date)),
      },
    });
    expect(apartmentRepo.update).toHaveBeenCalledWith(
      { id: 'a1', status: ApartmentStatus.PENDING_DELIVERY },
      { status: ApartmentStatus.DELIVERY_OVERDUE },
    );
    expect(apartmentRepo.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: 'a2' }),
      expect.anything(),
    );
    expect(outbox.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: DomainEventType.ApartmentDeliveryOverdue,
        aggregateType: AggregateType.Apartment,
        aggregateId: 'a1',
        payload: { apartmentId: 'a1', masterLeaseId: 'ml1' },
      }),
      expect.anything(),
    );
  });
});
