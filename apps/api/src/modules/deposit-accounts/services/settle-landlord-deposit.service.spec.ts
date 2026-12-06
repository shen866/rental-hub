import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { LandlordDepositTransactionType } from '../entities/landlord-deposit-transaction.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from '../../master-leases';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { depositAvailable } from '../../../common/utils/money.util';
import { SettleLandlordDepositService } from './settle-landlord-deposit.service';

describe('depositAvailable（押金可用额，租客/房东共用）', () => {
  it('押金可用额 = 实收 − 已扣 − 已回收', () => {
    expect(
      depositAvailable({
        paidAmount: 3000,
        deductedAmount: 500,
        refundedAmount: 1000,
      }),
    ).toBe(1500);
  });
});

describe('SettleLandlordDepositService', () => {
  let service: SettleLandlordDepositService;
  let masterLeasesService: { getById: jest.Mock };
  let landlordDepositService: {
    findByMasterLease: jest.Mock;
    recordTransaction: jest.Mock;
  };

  const deposit = {
    id: 'd1',
    masterLeaseId: 'ml1',
    amount: 3000,
    paidAmount: 3000,
    deductedAmount: 0,
    refundedAmount: 0,
  };

  beforeEach(async () => {
    masterLeasesService = {
      getById: jest.fn().mockResolvedValue({ id: 'ml1' }),
    };
    landlordDepositService = {
      findByMasterLease: jest.fn().mockResolvedValue(deposit),
      recordTransaction: jest.fn((input) =>
        Promise.resolve({ id: 'tx1', ...input }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SettleLandlordDepositService,
        {
          provide: DataSource,
          useValue: {
            // 无外部事务时服务自包事务，并在事务内锁定父合同。
            transaction: jest.fn((cb: (manager: unknown) => unknown) =>
              cb({
                getRepository: (entity: unknown) =>
                  entity === MasterLease
                    ? { findOne: jest.fn().mockResolvedValue({ id: 'ml1' }) }
                    : undefined,
              }),
            ),
          },
        },
        { provide: MasterLeasesService, useValue: masterLeasesService },
        { provide: LandlordDepositService, useValue: landlordDepositService },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(SettleLandlordDepositService);
  });

  it('押金记录不存在时抛出 404', async () => {
    landlordDepositService.findByMasterLease.mockResolvedValue(null);
    await expect(service.execute('ml1', {})).rejects.toThrow(NotFoundException);
  });

  it('扣减加回收金额超过押金可用额时抛出 400', async () => {
    await expect(
      service.execute('ml1', {
        deductAmount: 2000,
        recoverAmount: 1500,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('按验收结果记 DEDUCT + RECOVER 流水（回收缺省 BANK_TRANSFER）', async () => {
    const result = await service.execute('ml1', {
      deductAmount: 500,
      recoverAmount: 2500,
      operatorId: 'u1',
    });
    expect(landlordDepositService.recordTransaction).toHaveBeenCalledTimes(2);
    expect(landlordDepositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        landlordDepositId: 'd1',
        type: LandlordDepositTransactionType.DEDUCT,
        amount: 500,
        operatorId: 'u1',
      }),
      expect.anything(),
    );
    expect(landlordDepositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        landlordDepositId: 'd1',
        type: LandlordDepositTransactionType.RECOVER,
        amount: 2500,
        method: PaymentMethod.BANK_TRANSFER,
      }),
      expect.anything(),
    );
    expect(result.deductTransaction).not.toBeNull();
    expect(result.recoverTransaction).not.toBeNull();
  });

  it('金额为 0 的方向不记流水', async () => {
    const result = await service.execute('ml1', {
      deductAmount: 0,
      recoverAmount: 3000,
    });
    expect(landlordDepositService.recordTransaction).toHaveBeenCalledTimes(1);
    expect(result.deductTransaction).toBeNull();
  });
});
