import { DataSource } from 'typeorm';
import { ReservationTimeoutService } from './reservation-timeout.service';
import { Lease, LeaseStatus } from '../entities/lease.entity';

describe('ReservationTimeoutService', () => {
  const candidate = {
    id: 'l1',
    roomId: 'r1',
    status: LeaseStatus.PENDING_PAYMENT,
    reservedUntil: new Date('2026-01-01T00:00:00Z'),
  };

  function setup(paidAmount: number) {
    const leaseRepo = {
      find: jest.fn().mockResolvedValue([candidate]),
      findOne: jest.fn().mockResolvedValue(candidate),
      update: jest.fn(),
    };
    const billRepo = {
      find: jest.fn().mockResolvedValue([{ id: 'b1', paidAmount }]),
    };
    const billsService = { void: jest.fn() };
    const roomLifecycle = { releaseExpiredReservation: jest.fn() };
    const dataSource = {
      getRepository: jest.fn((entity) =>
        entity === Lease ? leaseRepo : billRepo,
      ),
      transaction: jest.fn((callback) =>
        callback({
          getRepository: (entity: unknown) =>
            entity === Lease ? leaseRepo : billRepo,
        }),
      ),
    } as unknown as DataSource;
    return {
      service: new ReservationTimeoutService(
        dataSource,
        roomLifecycle as never,
        billsService as never,
      ),
      leaseRepo,
      billsService,
      roomLifecycle,
    };
  }

  it('无首款时自动作废首期账单和待首款租约并释放房间', async () => {
    const { service, leaseRepo, billsService, roomLifecycle } = setup(0);
    const released = await service.releaseExpired(new Date('2026-01-03'));
    expect(released).toBe(1);
    expect(billsService.void).toHaveBeenCalledWith(
      'b1',
      null,
      '预定超过 48 小时未收首款，系统自动作废',
      expect.anything(),
    );
    expect(leaseRepo.update).toHaveBeenCalledWith('l1', {
      status: LeaseStatus.VOID,
      reservedUntil: null,
    });
    expect(roomLifecycle.releaseExpiredReservation).toHaveBeenCalledWith(
      expect.anything(),
      'r1',
    );
  });

  it('已有部分首款时保留人工处理，不自动释放', async () => {
    const { service, leaseRepo, billsService, roomLifecycle } = setup(100);
    const released = await service.releaseExpired(new Date('2026-01-03'));
    expect(released).toBe(0);
    expect(billsService.void).not.toHaveBeenCalled();
    expect(leaseRepo.update).not.toHaveBeenCalled();
    expect(roomLifecycle.releaseExpiredReservation).not.toHaveBeenCalled();
  });
});
