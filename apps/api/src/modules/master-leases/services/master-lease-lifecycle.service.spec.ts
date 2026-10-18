import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { MasterLeaseStatus } from '../entities/master-lease.entity';
import { MasterLeaseLifecycleService } from './master-lease-lifecycle.service';

type RepoMock = { update: jest.Mock; findOne: jest.Mock; findOneBy: jest.Mock };

describe('MasterLeaseLifecycleService', () => {
  let repo: RepoMock;
  let manager: EntityManager;
  let outbox: { record: jest.Mock };
  let service: MasterLeaseLifecycleService;

  beforeEach(() => {
    repo = {
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      findOne: jest.fn(),
      findOneBy: jest.fn(),
    };
    manager = {
      getRepository: jest.fn(() => repo),
    } as unknown as EntityManager;
    outbox = { record: jest.fn() };
    service = new MasterLeaseLifecycleService(
      outbox as unknown as OutboxPublisher,
    );
  });

  it('startTermination：ACTIVE/EXPIRED → TERMINATING', async () => {
    await service.startTermination(manager, 'ml1');
    expect(repo.update).toHaveBeenCalledWith(
      { id: 'ml1', status: expect.anything() },
      { status: MasterLeaseStatus.TERMINATING },
    );
    expect(outbox.record).not.toHaveBeenCalled();
  });

  it('startTermination：非生效合同拒绝', async () => {
    repo.update.mockResolvedValue({ affected: 0 });
    await expect(service.startTermination(manager, 'ml1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('completeTermination：TERMINATING → TERMINATED 并发布事件', async () => {
    await service.completeTermination(manager, 'ml1');
    expect(repo.update).toHaveBeenCalledWith(
      { id: 'ml1', status: expect.anything() },
      expect.objectContaining({
        status: MasterLeaseStatus.TERMINATED,
        terminatedAt: expect.any(Date),
      }),
    );
    expect(outbox.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: DomainEventType.MasterLeaseTerminated,
        aggregateType: AggregateType.MasterLease,
        aggregateId: 'ml1',
        payload: { masterLeaseId: 'ml1' },
      }),
      manager,
    );
  });

  it('completeTermination：已终止时幂等返回，不重复发事件', async () => {
    repo.update.mockResolvedValue({ affected: 0 });
    repo.findOneBy.mockResolvedValue({
      id: 'ml1',
      status: MasterLeaseStatus.TERMINATED,
    });
    await expect(
      service.completeTermination(manager, 'ml1'),
    ).resolves.toBeUndefined();
    expect(outbox.record).not.toHaveBeenCalled();
  });

  it('completeTermination：其他状态拒绝', async () => {
    repo.update.mockResolvedValue({ affected: 0 });
    repo.findOneBy.mockResolvedValue({
      id: 'ml1',
      status: MasterLeaseStatus.DRAFT,
    });
    await expect(service.completeTermination(manager, 'ml1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('restoreAfterTerminationVoid：结束日在未来恢复 ACTIVE', async () => {
    repo.findOne.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      status: MasterLeaseStatus.TERMINATED,
      endDate: new Date('2099-12-31T00:00:00Z'),
    });
    const result = await service.restoreAfterTerminationVoid(manager, 'ml1');
    expect(result).toEqual({
      previousStatus: MasterLeaseStatus.TERMINATED,
      apartmentId: 'a1',
    });
    expect(repo.update).toHaveBeenCalledWith('ml1', {
      status: MasterLeaseStatus.ACTIVE,
      terminatedAt: null,
    });
  });

  it('restoreAfterTerminationVoid：结束日已过恢复 EXPIRED', async () => {
    repo.findOne.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      status: MasterLeaseStatus.TERMINATING,
      endDate: new Date('2000-01-01T00:00:00Z'),
    });
    const result = await service.restoreAfterTerminationVoid(manager, 'ml1');
    expect(result?.previousStatus).toBe(MasterLeaseStatus.TERMINATING);
    expect(repo.update).toHaveBeenCalledWith('ml1', {
      status: MasterLeaseStatus.EXPIRED,
      terminatedAt: null,
    });
  });

  it('restoreAfterTerminationVoid：不可恢复状态返回 null', async () => {
    repo.findOne.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      status: MasterLeaseStatus.ACTIVE,
      endDate: null,
    });
    await expect(
      service.restoreAfterTerminationVoid(manager, 'ml1'),
    ).resolves.toBeNull();
    expect(repo.update).not.toHaveBeenCalled();
  });
});
