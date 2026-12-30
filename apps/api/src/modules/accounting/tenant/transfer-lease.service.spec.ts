import * as dates from '../../../common/utils/date.util';
import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { LeaseChargesService } from '../../bills';
import { Lease } from '../../leases/entities/lease.entity';
import { Test } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { LeaseCheckoutService, TerminationReason } from '../../checkouts';
import { TransferLeaseDto } from './transfer-lease.dto';
import { SignTransferLeaseService } from './sign-transfer-lease.service';
import { TransferLeaseService } from './transfer-lease.service';
import { RoomsService } from '../../rental-properties';
import { Room } from '../../apartments/entities/room.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';

describe('TransferLeaseService', () => {
  let service: TransferLeaseService;
  let manager: EntityManager;
  let checkout: {
    terminateInTransaction: jest.Mock;
    previewTransfer: jest.Mock;
  };
  let renew: { signTransferLease: jest.Mock };
  let dataSource: { transaction: jest.Mock; getRepository: jest.Mock };

  const dto: TransferLeaseDto = {
    targetRoomId: 'target-room',
    newEndDate: '2026-03-15',
    finalWaterReading: 0,
    finalPowerReading: 0,
    initialWaterReading: 0,
    initialPowerReading: 0,
    handoverDate: '2025-03-16',
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });
  beforeEach(async () => {
    jest.spyOn(dates, 'businessToday').mockReturnValue(dto.handoverDate);
    const plan = {
      id: 'lease-1',
      rentChanges: [
        {
          termsVersionIds: ['lease-1'],
          effectiveDate: dto.handoverDate,
          depositAmount: 1500,
        },
      ],
      plannedTransferDate: '2025-03-16',
      plannedTransferRoomId: 'target-room',
      startDate: new Date('2025-02-16'),
      rentCycle: 'MONTHLY',
      depositAmount: 1000,
    };
    const targets = new Map<unknown, object>([
      [Room, { apartment: { currentMasterLeaseId: 'master-2' } }],
      [
        MasterLease,
        {
          id: 'master-2',
          performanceStatus: 'OPERATING',
          endDate: new Date('2099-12-31'),
          status: MasterLeaseStatus.ACTIVE,
        },
      ],
      [Lease, plan],
    ]);
    manager = {
      id: 'shared-transaction',
      getRepository: jest.fn((entity: unknown) => ({
        findOneByOrFail: jest.fn().mockResolvedValue(plan),
        findOne: jest.fn().mockResolvedValue(targets.get(entity) ?? null),
      })),
    } as unknown as EntityManager;
    checkout = {
      previewTransfer: jest.fn(),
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
      getRepository: jest.fn(() => ({
        findOneBy: jest.fn().mockResolvedValue(plan),
      })),
      transaction: jest.fn((callback: (manager: EntityManager) => unknown) =>
        callback(manager),
      ),
    };
    const module = await Test.createTestingModule({
      providers: [
        TransferLeaseService,
        { provide: RoomsService, useValue: { listOptions: jest.fn() } },
        { provide: LeaseChargesService, useValue: { transfer: jest.fn() } },
        { provide: DataSource, useValue: dataSource },
        { provide: LeaseCheckoutService, useValue: checkout },
        { provide: SignTransferLeaseService, useValue: renew },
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
        transferRoomDeposit: 1500,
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

  it.each([
    [undefined, 1500],
    [1800, 1800],
  ])(
    '换房预览和结算使用相同的交接日押金，指定值 %s',
    async (specified, expected) => {
      const input = { ...dto, roomDepositAmount: specified };
      await service.preview('lease-1', input);
      await service.execute('lease-1', input, 'operator-1');
      expect(checkout.previewTransfer).toHaveBeenCalledWith(
        'lease-1',
        '2025-03-15',
        expect.objectContaining({ roomDepositAmount: expected }),
      );
      expect(checkout.terminateInTransaction).toHaveBeenCalledWith(
        'lease-1',
        expect.objectContaining({ transferRoomDeposit: expected }),
        'operator-1',
        manager,
      );
    },
  );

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
    await service.execute('lease-1', dto, 'operator-1');
    expect(checkout.terminateInTransaction).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({
        terminateDate: '2025-03-15',
        moveOutOn: '2025-03-16',
      }),
      'operator-1',
      manager,
    );
    expect(renew.signTransferLease).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({
        startDate: '2025-03-16',
      }),
      'operator-1',
      manager,
    );
  });
});
