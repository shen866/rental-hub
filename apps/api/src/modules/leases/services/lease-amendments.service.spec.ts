import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { ApartmentsService, RoomLifecycleService } from '../../apartments';
import { Room } from '../../apartments/entities/room.entity';
import { LeaseChargeQueryService } from './lease-charge-query.service';
import { BillsService } from '../../bills';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { LeaseAmendment } from '../entities/lease-amendment.entity';
import { Lease, LeaseStatus, RentCycle } from '../entities/lease.entity';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import { LeasesService } from './leases.service';

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

describe('LeasesService 合同变更历史', () => {
  let service: LeasesService;
  let amendmentRepo: { find: jest.Mock; save: jest.Mock };
  let leaseRepo: { findOne: jest.Mock; update: jest.Mock };

  beforeEach(async () => {
    const lease = {
      id: 'lease-1',
      masterLeaseId: 'master-1',
      status: LeaseStatus.ACTIVE,
      startDate: utc('2025-01-01'),
      endDate: utc('2025-12-31'),
      rentCycle: RentCycle.MONTHLY,
      paymentDay: 1,
      rentAmount: 3000,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      autoRenew: true,
      room: { apartment: { currentMasterLeaseId: 'master-1' } },
    } as Lease;
    leaseRepo = {
      findOne: jest.fn().mockResolvedValue(lease),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    amendmentRepo = {
      find: jest.fn().mockResolvedValue([{ id: 'amendment-1' }]),
      save: jest.fn((value) => Promise.resolve(value)),
    };
    const manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Lease) return leaseRepo;
        if (entity === LeaseAmendment) return amendmentRepo;
        if (entity === MasterLease) {
          return {
            findOne: jest.fn().mockResolvedValue({
              id: 'master-1',
              status: MasterLeaseStatus.ACTIVE,
            }),
          };
        }
        return {
          findOne: jest.fn().mockResolvedValue({
            id: 'master-1',
            startDate: utc('2020-01-01'),
            endDate: utc('2100-01-01'),
          }),
          findOneOrFail: jest.fn().mockResolvedValue({ id: 'master-1' }),
        };
      }),
    } as unknown as EntityManager;
    const dataSource = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === LeaseAmendment) return amendmentRepo;
        return {
          findOne: jest.fn().mockResolvedValue({
            id: 'master-1',
            startDate: utc('2020-01-01'),
            endDate: utc('2100-01-01'),
          }),
          findOneOrFail: jest.fn().mockResolvedValue({ id: 'master-1' }),
        };
      }),
      transaction: jest.fn((callback: (manager: EntityManager) => unknown) =>
        callback(manager),
      ),
    };
    const module = await Test.createTestingModule({
      providers: [
        LeasesService,
        { provide: getRepositoryToken(Lease), useValue: leaseRepo },
        { provide: getRepositoryToken(Room), useValue: {} },
        { provide: getRepositoryToken(Tenant), useValue: {} },
        { provide: DataSource, useValue: dataSource },
        { provide: ApartmentsService, useValue: {} },
        { provide: RoomLifecycleService, useValue: {} },
        { provide: BillsService, useValue: {} },
        { provide: LeaseChargeQueryService, useValue: {} },
        {
          provide: LeaseLifecycleService,
          useValue: { hasExpired: jest.fn().mockReturnValue(false) },
        },
      ],
    }).compile();
    service = module.get(LeasesService);
  });

  it('变更在同一事务记录前后快照，详情按时间倒序返回历史', async () => {
    await service.applyRenewal(
      'lease-1',
      { rentAmount: 3500, paymentDay: 5, endDate: '2099-01-01' },
      'operator-1',
    );

    expect(leaseRepo.update).toHaveBeenCalledWith(
      { id: 'lease-1', status: LeaseStatus.ACTIVE },
      expect.objectContaining({ rentAmount: 3500, paymentDay: 5 }),
    );
    expect(amendmentRepo.save).toHaveBeenCalledWith({
      id: expect.any(String),
      leaseId: 'lease-1',
      before: expect.objectContaining({ rentAmount: 3000, paymentDay: 1 }),
      after: expect.objectContaining({ rentAmount: 3500, paymentDay: 5 }),
      operatorId: 'operator-1',
    });
    expect(amendmentRepo.find).toHaveBeenCalledWith({
      where: { leaseId: 'lease-1' },
      order: { createdAt: 'DESC' },
    });

    const detail = await service.getById('lease-1');
    expect(detail.amendments).toEqual([{ id: 'amendment-1' }]);
  });
});
