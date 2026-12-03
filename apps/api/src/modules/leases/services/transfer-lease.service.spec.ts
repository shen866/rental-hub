import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { LeaseChargesService } from '../../bills';
import { Lease } from '../entities/lease.entity';
import { Test } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { LeaseCheckoutService, TerminationReason } from '../../checkouts';
import { TransferLeaseDto } from '../dto/transfer-lease.dto';
import { RenewLeaseService } from './renew-lease.service';
import { TransferLeaseService } from './transfer-lease.service';
import { Room } from '../../apartments/entities/room.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';

describe('TransferLeaseService', () => {
  let service: TransferLeaseService;
  let manager: EntityManager;
  let checkout: { terminateInTransaction: jest.Mock };
  let renew: { signTransferLease: jest.Mock };
  let dataSource: { transaction: jest.Mock };

  const dto: TransferLeaseDto = {
    targetRoomId: 'target-room',
    newEndDate: '2026-03-15',
    finalWaterReading: 0,
    finalPowerReading: 0,
    initialWaterReading: 0,
    initialPowerReading: 0,
    terminateDate: '2025-03-15',
  };

  beforeEach(async () => {
    manager = {
      id: 'shared-transaction',
      getRepository: jest.fn((entity: unknown) => ({
        findOne: jest.fn().mockResolvedValue(
          entity === Room
            ? { apartment: { currentMasterLeaseId: 'master-2' } }
            : entity === MasterLease
              ? { id: 'master-2', status: MasterLeaseStatus.ACTIVE }
              : entity === Lease
                ? {
                    startDate: new Date('2025-02-16'),
                    rentCycle: 'MONTHLY',
                    depositAmount: 1000,
                  }
                : null,
        ),
      })),
    } as unknown as EntityManager;
    checkout = {
      terminateInTransaction: jest
        .fn()
        .mockResolvedValue({ checkoutId: 'checkout-1' }),
    };
    renew = {
      signTransferLease: jest
        .fn()
        .mockResolvedValue({ leaseId: 'lease-2', carried: [] }),
    };
    dataSource = {
      transaction: jest.fn((callback: (manager: EntityManager) => unknown) =>
        callback(manager),
      ),
    };
    const module = await Test.createTestingModule({
      providers: [
        TransferLeaseService,
        { provide: LeaseChargesService, useValue: { transfer: jest.fn() } },
        { provide: DataSource, useValue: dataSource },
        { provide: LeaseCheckoutService, useValue: checkout },
        { provide: RenewLeaseService, useValue: renew },
      ],
    }).compile();
    service = module.get(TransferLeaseService);
  });

  it('原单元结算与新租约创建使用同一事务，押金留作内部结转', async () => {
    const result = await service.execute('lease-1', dto, 'operator-1', {
      canCollect: true,
      canRefund: false,
    });

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(checkout.terminateInTransaction).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({
        transferRoomDeposit: 1000,
        canCollect: true,
        canRefund: false,
        terminationReason: TerminationReason.MUTUAL,
        extraFees: [],
      }),
      'operator-1',
      manager,
    );
    expect(renew.signTransferLease).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({
        targetRoomId: 'target-room',
        startDate: '2025-03-16',
        endDate: '2026-03-15',
      }),
      'operator-1',
      manager,
    );
    expect(result).toEqual({
      checkout: { checkoutId: 'checkout-1' },
      renewal: { leaseId: 'lease-2', carried: [] },
    });
  });

  it('新租约创建失败时向调用方抛出错误，由外层事务统一回滚', async () => {
    renew.signTransferLease.mockRejectedValue(new Error('目标房间不可签约'));

    await expect(service.execute('lease-1', dto, 'operator-1')).rejects.toThrow(
      '目标房间不可签约',
    );
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(checkout.terminateInTransaction).toHaveBeenCalledWith(
      'lease-1',
      expect.anything(),
      'operator-1',
      manager,
    );
  });
  it('补出服务费后提交原房应收，提示收款并保留目标房间', async () => {
    const unpaid = new ManualSettlementRequiredException('仍有周期账单未结清');
    checkout.terminateInTransaction.mockResolvedValue(unpaid);
    await expect(service.execute('lease-1', dto, 'operator-1')).rejects.toBe(
      unpaid,
    );
    await expect(dataSource.transaction.mock.results[0].value).resolves.toBe(
      unpaid,
    );
    expect(renew.signTransferLease).not.toHaveBeenCalled();
  });

  it('允许周期中途换房，房间交接与新房起租使用同一日期', async () => {
    await service.execute(
      'lease-1',
      { ...dto, terminateDate: '2025-03-03' },
      'operator-1',
    );
    expect(checkout.terminateInTransaction).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({
        terminateDate: '2025-03-03',
        moveOutOn: '2025-03-04',
      }),
      'operator-1',
      manager,
    );
    expect(renew.signTransferLease).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({
        startDate: '2025-03-04',
      }),
      'operator-1',
      manager,
    );
  });
});
