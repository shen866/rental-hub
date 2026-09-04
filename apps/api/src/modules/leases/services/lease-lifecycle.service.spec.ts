import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import {
  LeaseLifecycleService,
  startOfLeaseDay,
} from './lease-lifecycle.service';

describe('LeaseLifecycleService', () => {
  let service: LeaseLifecycleService;
  let leasesRepo: { find: jest.Mock; update: jest.Mock };
  let manager: { getRepository: () => { update: jest.Mock } };
  let managerUpdate: jest.Mock;
  let dataSource: { transaction: jest.Mock };
  let outbox: { record: jest.Mock };

  beforeEach(async () => {
    leasesRepo = { find: jest.fn(), update: jest.fn() };
    managerUpdate = jest.fn();
    manager = { getRepository: () => ({ update: managerUpdate }) };
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    outbox = { record: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LeaseLifecycleService,
        { provide: getRepositoryToken(Lease), useValue: leasesRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: OutboxPublisher, useValue: outbox },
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

    it('自动续租的不定期租约（endDate 为 null）永不过期', () => {
      const lease = {
        status: LeaseStatus.ACTIVE,
        endDate: null,
      };
      expect(service.hasExpired(lease, new Date('2099-01-01T00:00:00Z'))).toBe(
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
    it('为每条租约附加 hasExpired 标记（不定期租约恒为 false）', () => {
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
        { id: 'l3', status: LeaseStatus.ACTIVE, endDate: null },
      ];
      const result = service.withLeaseExpiredFlag(leases, today);
      expect(result).toEqual([
        expect.objectContaining({ id: 'l1', hasExpired: true }),
        expect.objectContaining({ id: 'l2', hasExpired: false }),
        expect.objectContaining({ id: 'l3', hasExpired: false }),
      ]);
    });
  });

  describe('autoRenewExpiredLeases', () => {
    it('结束日已过且开启自动续租的租约转入不定期，并记录域事件', async () => {
      const candidates = [
        { id: 'l1', endDate: new Date('2025-01-31') },
        { id: 'l2', endDate: new Date('2025-01-15') },
      ];
      leasesRepo.find.mockResolvedValue(candidates);

      const result = await service.autoRenewExpiredLeases(
        new Date('2025-02-01T10:00:00Z'),
      );

      expect(leasesRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: LeaseStatus.ACTIVE,
            autoRenew: true,
          }),
        }),
      );
      // 结束日条件为 LessThan（今天 UTC 零点）
      const criteria = leasesRepo.find.mock.calls[0][0].where;
      expect(criteria.endDate._type).toBe('lessThan');
      expect(criteria.endDate._value.toISOString()).toBe(
        '2025-02-01T00:00:00.000Z',
      );

      const update = managerUpdate;
      expect(update).toHaveBeenCalledTimes(2);
      expect(update).toHaveBeenNthCalledWith(1, 'l1', {
        endDate: null,
        originalEndDate: new Date('2025-01-31'),
        autoRenewedAt: expect.any(Date),
      });
      expect(update).toHaveBeenNthCalledWith(2, 'l2', {
        endDate: null,
        originalEndDate: new Date('2025-01-15'),
        autoRenewedAt: expect.any(Date),
      });

      expect(outbox.record).toHaveBeenCalledTimes(2);
      expect(outbox.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: DomainEventType.LeaseAutoRenewed,
          aggregateType: AggregateType.Lease,
          aggregateId: 'l1',
          payload: { leaseId: 'l1' },
        }),
        manager,
      );

      expect(result.renewedCount).toBe(2);
      expect(result.leaseIds).toEqual(['l1', 'l2']);
    });

    it('无候选项时直接返回 0，不进入事务', async () => {
      leasesRepo.find.mockResolvedValue([]);
      const result = await service.autoRenewExpiredLeases();
      expect(result).toEqual({ renewedCount: 0, leaseIds: [] });
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('expireLeases', () => {
    it('把关闭自动续租且结束日已过的 ACTIVE 租约批量置为 EXPIRED', async () => {
      leasesRepo.update.mockResolvedValue({ affected: 2 });
      const result = await service.expireLeases(
        new Date('2025-02-01T10:00:00Z'),
      );
      expect(leasesRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({
          status: LeaseStatus.ACTIVE,
          autoRenew: false,
        }),
        { status: LeaseStatus.EXPIRED },
      );
      const criteria = leasesRepo.update.mock.calls[0][0];
      expect(criteria.endDate._type).toBe('lessThan');
      expect(criteria.endDate._value.toISOString()).toBe(
        '2025-02-01T00:00:00.000Z',
      );
      expect(result).toEqual({ expiredCount: 2 });
    });

    it('affected 为空时按 0 处理', async () => {
      leasesRepo.update.mockResolvedValue({ affected: undefined });
      const result = await service.expireLeases();
      expect(result).toEqual({ expiredCount: 0 });
    });
  });
});
