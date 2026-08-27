import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { subMoney } from '../../../common/utils/money.util';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import {
  AggregateType,
  DomainEventType,
} from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '../entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../entities/landlord-deposit.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';

/** 押金清算入参 */
export type SettleLandlordDepositInput = {
  deductAmount?: number;
  recoverAmount?: number;
  recoverMethod?: PaymentMethod;
  note?: string;
  operatorId?: string;
};

/** 押金可用额 = 实收 − 已扣 − 已回收（处置基准是实收 paidAmount，§4.3） */
export const landlordDepositAvailable = (
  deposit: Pick<
    LandlordDeposit,
    'paidAmount' | 'deductedAmount' | 'refundedAmount'
  >,
): number =>
  subMoney(
    subMoney(deposit.paidAmount, deposit.deductedAmount),
    deposit.refundedAmount,
  );

/**
 * 房东押金清算编排（landlordDeposit.settle）：按验收结果被扣（DEDUCT）+ 回收（RECOVER），
 * 只写 LandlordDepositTransaction 流水，金额快照由流水重算。供退房编排与独立端点共用。
 */
@Injectable()
export class SettleLandlordDepositService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly landlordDepositService: LandlordDepositService,
    private readonly outbox: OutboxPublisher,
  ) {}

  async execute(
    masterLeaseId: string,
    input: SettleLandlordDepositInput,
    manager?: EntityManager,
  ): Promise<{
    deposit: LandlordDeposit;
    deductTransaction: LandlordDepositTransaction | null;
    recoverTransaction: LandlordDepositTransaction | null;
  }> {
    // 无外部事务时自包事务：清算流水 + Outbox 事件同事务提交（ADR-002）
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.execute(masterLeaseId, input, transaction),
      );
    }
    await this.masterLeasesService.getById(masterLeaseId);
    const deposit = await this.landlordDepositService.findByMasterLease(
      masterLeaseId,
      manager,
    );
    if (!deposit) throw new NotFoundException('该拿房合同没有押金记录');

    const available = landlordDepositAvailable(deposit);
    const deductAmount = input.deductAmount ?? 0;
    const recoverAmount = input.recoverAmount ?? 0;
    if (deductAmount < 0 || recoverAmount < 0)
      throw new BadRequestException('扣减/回收金额不能为负');
    if (deductAmount + recoverAmount > available)
      throw new BadRequestException(
        `扣减加回收金额不能超过押金可用额 ¥${available.toFixed(2)}`,
      );

    let deductTransaction: LandlordDepositTransaction | null = null;
    let recoverTransaction: LandlordDepositTransaction | null = null;
    if (deductAmount > 0) {
      deductTransaction = await this.landlordDepositService.recordTransaction(
        {
          landlordDepositId: deposit.id,
          type: LandlordDepositTransactionType.DEDUCT,
          amount: deductAmount,
          operatorId: input.operatorId ?? null,
          note: input.note ?? '退房清算：被房东扣减',
        },
        manager,
      );
    }
    if (recoverAmount > 0) {
      recoverTransaction = await this.landlordDepositService.recordTransaction(
        {
          landlordDepositId: deposit.id,
          type: LandlordDepositTransactionType.RECOVER,
          amount: recoverAmount,
          method: input.recoverMethod ?? PaymentMethod.BANK_TRANSFER,
          operatorId: input.operatorId ?? null,
          note: input.note ?? '退房清算：从房东回收',
        },
        manager,
      );
    }

    const refreshed = await this.landlordDepositService.findByMasterLease(
      masterLeaseId,
      manager,
    );
    // 押金清算完成（房东侧）：本次发生扣减或回收才发事件（同事务，ADR-002）
    if (deductTransaction || recoverTransaction) {
      await this.outbox.record(
        {
          eventType: DomainEventType.DepositSettled,
          aggregateType: AggregateType.Deposit,
          aggregateId: deposit.id,
          payload: { depositId: deposit.id, masterLeaseId },
        },
        manager,
      );
    }
    return {
      deposit: refreshed as LandlordDeposit,
      deductTransaction,
      recoverTransaction,
    };
  }
}
