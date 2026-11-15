import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { LeaseLifecycleService } from './lease-lifecycle.service';
import { RoomLifecycleService } from '../../apartments';

describe('LeaseLifecycleService', () => {
  let service: LeaseLifecycleService;
  let leasesRepo: { find: jest.Mock; update: jest.Mock };
  let manager: {
    getRepository: () => { update: jest.Mock; findOne: jest.Mock };
  };
  let managerUpdate: jest.Mock;
  let managerFindOne: jest.Mock;
  let dataSource: { transaction: jest.Mock };
  let outbox: { record: jest.Mock };

  beforeEach(async () => {
    leasesRepo = { find: jest.fn(), update: jest.fn() };
    managerUpdate = jest.fn().mockResolvedValue({ affected: 1 });
    managerFindOne = jest.fn();
    manager = {
      getRepository: () => ({ update: managerUpdate, findOne: managerFindOne }),
    };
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
        {
          provide: RoomLifecycleService,
          useValue: { occupyReservedRoom: jest.fn() },
        },
      ],
    }).compile();
    service = module.get(LeaseLifecycleService);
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

  describe('退租状态流转', () => {
    const txManager = () => manager as unknown as EntityManager;

    it('startTermination：条件更新 ACTIVE/EXPIRED → TERMINATING', async () => {
      managerUpdate.mockResolvedValue({ affected: 1 });

      await service.startTermination(txManager(), 'l1');

      expect(managerUpdate).toHaveBeenCalledWith(
        { id: 'l1', status: expect.anything() },
        { status: LeaseStatus.TERMINATING },
      );
      expect(outbox.record).not.toHaveBeenCalled();
    });

    it('startTermination：无可流转租约时拒绝', async () => {
      managerUpdate.mockResolvedValue({ affected: 0 });
      await expect(service.startTermination(txManager(), 'l1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('completeTermination：TERMINATING → TERMINATED 并发布 LeaseTerminated', async () => {
      managerUpdate.mockResolvedValue({ affected: 1 });

      await service.completeTermination(txManager(), 'l1');

      expect(managerUpdate).toHaveBeenCalledWith(
        { id: 'l1', status: LeaseStatus.TERMINATING },
        expect.objectContaining({
          status: LeaseStatus.TERMINATED,
          terminatedAt: expect.any(Date),
        }),
      );
      expect(outbox.record).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: DomainEventType.LeaseTerminated,
          aggregateType: AggregateType.Lease,
          aggregateId: 'l1',
          payload: { leaseId: 'l1' },
        }),
        txManager(),
      );
    });

    it('completeTermination：非退租中租约时拒绝', async () => {
      managerUpdate.mockResolvedValue({ affected: 0 });
      await expect(
        service.completeTermination(txManager(), 'l1'),
      ).rejects.toThrow(BadRequestException);
      expect(outbox.record).not.toHaveBeenCalled();
    });

    it('restoreAfterTerminationVoid：已终止且结束日在未来时恢复 ACTIVE', async () => {
      managerFindOne.mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
        status: LeaseStatus.TERMINATED,
        endDate: new Date('2099-12-31T00:00:00Z'),
      });

      const result = await service.restoreAfterTerminationVoid(
        txManager(),
        'l1',
      );

      expect(result).toEqual({
        previousStatus: LeaseStatus.TERMINATED,
        roomId: 'r1',
      });
      expect(managerUpdate).toHaveBeenCalledWith(
        { id: 'l1', status: LeaseStatus.TERMINATED },
        {
          status: LeaseStatus.ACTIVE,
          terminatedAt: null,
        },
      );
    });

    it('restoreAfterTerminationVoid：结束日已过时恢复 EXPIRED', async () => {
      managerFindOne.mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
        status: LeaseStatus.TERMINATING,
        endDate: new Date('2000-01-01T00:00:00Z'),
      });

      const result = await service.restoreAfterTerminationVoid(
        txManager(),
        'l1',
      );

      expect(result.previousStatus).toBe(LeaseStatus.TERMINATING);
      expect(managerUpdate).toHaveBeenCalledWith(
        { id: 'l1', status: LeaseStatus.TERMINATING },
        {
          status: LeaseStatus.EXPIRED,
          terminatedAt: null,
        },
      );
    });

    it('restoreAfterTerminationVoid：提前终止恢复 ACTIVE', async () => {
      managerFindOne.mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
        status: LeaseStatus.TERMINATED_EARLY,
        endDate: new Date('2099-12-31T00:00:00Z'),
      });

      const result = await service.restoreAfterTerminationVoid(
        txManager(),
        'l1',
      );

      expect(result.previousStatus).toBe(LeaseStatus.TERMINATED_EARLY);
      expect(managerUpdate).toHaveBeenCalledWith(
        { id: 'l1', status: LeaseStatus.TERMINATED_EARLY },
        { status: LeaseStatus.ACTIVE, terminatedAt: null },
      );
    });

    it('restoreAfterTerminationVoid：提前终止且结束日已过恢复 EXPIRED', async () => {
      managerFindOne.mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
        status: LeaseStatus.TERMINATED_EARLY,
        endDate: new Date('2000-01-01T00:00:00Z'),
      });

      const result = await service.restoreAfterTerminationVoid(
        txManager(),
        'l1',
      );

      expect(result.previousStatus).toBe(LeaseStatus.TERMINATED_EARLY);
      expect(managerUpdate).toHaveBeenCalledWith(
        { id: 'l1', status: LeaseStatus.TERMINATED_EARLY },
        { status: LeaseStatus.EXPIRED, terminatedAt: null },
      );
    });

    it.each([LeaseStatus.RENEWED, LeaseStatus.ACTIVE, LeaseStatus.VOID])(
      'restoreAfterTerminationVoid：%s 不可恢复，冲突且不写入',
      async (status) => {
        managerFindOne.mockResolvedValue({
          id: 'l1',
          roomId: 'r1',
          status,
          endDate: null,
        });

        await expect(
          service.restoreAfterTerminationVoid(txManager(), 'l1'),
        ).rejects.toThrow(ConflictException);
        expect(managerUpdate).not.toHaveBeenCalled();
      },
    );

    it('restoreAfterTerminationVoid：条件更新未命中时冲突失败', async () => {
      managerFindOne.mockResolvedValue({
        id: 'l1',
        roomId: 'r1',
        status: LeaseStatus.TERMINATED,
        endDate: null,
      });
      managerUpdate.mockResolvedValueOnce({ affected: 0 });

      await expect(
        service.restoreAfterTerminationVoid(txManager(), 'l1'),
      ).rejects.toThrow('租约状态已变化，退租作废已回滚');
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
      expect(update).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          id: 'l1',
          status: LeaseStatus.ACTIVE,
          autoRenew: true,
        }),
        {
          endDate: null,
          status: LeaseStatus.RENEWING,
          originalEndDate: new Date('2025-01-31'),
          autoRenewedAt: expect.any(Date),
        },
      );
      expect(update).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          id: 'l2',
          status: LeaseStatus.ACTIVE,
          autoRenew: true,
        }),
        {
          endDate: null,
          status: LeaseStatus.RENEWING,
          originalEndDate: new Date('2025-01-15'),
          autoRenewedAt: expect.any(Date),
        },
      );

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

    it('候选读取后状态已变化时不转不定期、不发事件', async () => {
      leasesRepo.find.mockResolvedValue([
        { id: 'l1', endDate: new Date('2025-01-31') },
      ]);
      managerUpdate.mockResolvedValue({ affected: 0 });

      const result = await service.autoRenewExpiredLeases(
        new Date('2025-02-01T10:00:00Z'),
      );

      expect(result).toEqual({ renewedCount: 0, leaseIds: [] });
      expect(outbox.record).not.toHaveBeenCalled();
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
