import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Lease, LeaseStatus, RentCycle } from '../entities/lease.entity';
import {
  cycleMonths,
  LeaseLifecycleService,
  startOfLeaseDay,
} from './lease-lifecycle.service';

describe('LeaseLifecycleService', () => {
  let service: LeaseLifecycleService;
  let leasesRepo: { update: jest.Mock };

  beforeEach(async () => {
    leasesRepo = { update: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaseLifecycleService,
        { provide: getRepositoryToken(Lease), useValue: leasesRepo },
      ],
    }).compile();
    service = module.get(LeaseLifecycleService);
  });

  describe('startOfLeaseDay', () => {
    it('对齐到 UTC 当天零点', () => {
      expect(
        startOfLeaseDay(new Date('2025-03-05T15:30:00.000Z'))
          .toDate()
          .toISOString(),
      ).toBe('2025-03-05T00:00:00.000Z');
    });
  });

  describe('cycleMonths', () => {
    it('返回各付款周期对应的月数', () => {
      expect(cycleMonths(RentCycle.MONTHLY)).toBe(1);
      expect(cycleMonths(RentCycle.QUARTERLY)).toBe(3);
      expect(cycleMonths(RentCycle.YEARLY)).toBe(12);
    });
  });

  describe('hasExpired', () => {
    it('ACTIVE 租约结束日早于今天时判定过期', () => {
      const lease = {
        status: LeaseStatus.ACTIVE,
        endDate: new Date('2025-01-31'),
      };
      expect(service.hasExpired(lease, new Date('2025-02-01T10:00:00Z'))).toBe(
        true,
      );
    });

    it('结束日等于今天时不算过期（边界）', () => {
      const lease = {
        status: LeaseStatus.ACTIVE,
        endDate: new Date('2025-01-31'),
      };
      expect(service.hasExpired(lease, new Date('2025-01-31T23:00:00Z'))).toBe(
        false,
      );
    });

    it('结束日晚于今天时不算过期', () => {
      const lease = {
        status: LeaseStatus.ACTIVE,
        endDate: new Date('2025-02-01'),
      };
      expect(service.hasExpired(lease, new Date('2025-01-31T00:00:00Z'))).toBe(
        false,
      );
    });

    it('非 ACTIVE 状态（DRAFT/TERMINATED/EXPIRED）即使过了结束日也不算过期', () => {
      const today = new Date('2025-02-01T00:00:00Z');
      const endDate = new Date('2025-01-01');
      for (const status of [
        LeaseStatus.DRAFT,
        LeaseStatus.TERMINATED,
        LeaseStatus.EXPIRED,
      ]) {
        expect(service.hasExpired({ status, endDate }, today)).toBe(false);
      }
    });
  });

  describe('withLeaseExpiredFlag', () => {
    it('为每条租约附加 hasExpired 标记', () => {
      const today = new Date('2025-02-01T00:00:00Z');
      const leases = [
        {
          id: 'l1',
          status: LeaseStatus.ACTIVE,
          endDate: new Date('2025-01-01'),
        },
        {
          id: 'l2',
          status: LeaseStatus.ACTIVE,
          endDate: new Date('2025-12-31'),
        },
      ];
      const result = service.withLeaseExpiredFlag(leases, today);
      expect(result).toEqual([
        expect.objectContaining({ id: 'l1', hasExpired: true }),
        expect.objectContaining({ id: 'l2', hasExpired: false }),
      ]);
    });
  });

  describe('expireLeases', () => {
    it('把组织内结束日已过期的 ACTIVE 租约批量置为 EXPIRED', async () => {
      leasesRepo.update.mockResolvedValue({ affected: 2 });
      const result = await service.expireLeases(
        'org1',
        new Date('2025-02-01T10:00:00Z'),
      );
      expect(leasesRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org1',
          status: LeaseStatus.ACTIVE,
        }),
        { status: LeaseStatus.EXPIRED },
      );
      // endDate 条件为 LessThan（今天 UTC 零点）
      const criteria = leasesRepo.update.mock.calls[0][0];
      expect(criteria.endDate._type).toBe('lessThan');
      expect(criteria.endDate._value.toISOString()).toBe(
        '2025-02-01T00:00:00.000Z',
      );
      expect(result).toEqual({ expiredCount: 2 });
    });

    it('affected 为空时按 0 处理', async () => {
      leasesRepo.update.mockResolvedValue({ affected: undefined });
      const result = await service.expireLeases('org1');
      expect(result).toEqual({ expiredCount: 0 });
    });
  });
});
