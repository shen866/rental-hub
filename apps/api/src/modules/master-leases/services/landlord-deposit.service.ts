import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { PaymentMethod } from '../../bills/entities/payment.entity';
import {
  LandlordDepositTransaction,
  LandlordDepositTransactionType,
} from '../entities/landlord-deposit-transaction.entity';
import {
  LandlordDeposit,
  LandlordDepositStatus,
} from '../entities/landlord-deposit.entity';

/** 创建付房东押金入参 */
export type CreateLandlordDepositInput = {
  organizationId: string;
  masterLeaseId: string;
  amount: number;
  note?: string | null;
};

/** 记录押金流水入参 */
export type RecordLandlordDepositTransactionInput = {
  landlordDepositId: string;
  type: LandlordDepositTransactionType;
  amount: number;
  method?: PaymentMethod | null;
  paidAt?: Date;
  operatorId?: string | null;
  note?: string | null;
};

/**
 * 付房东押金持久化服务：押金记录创建/查询 + 流水记录 + 金额快照重算。
 * 金额字段（paidAmount/deductedAmount/refundedAmount）始终由流水汇总推导，
 * 状态按 §4.3 判定表推导（处置基准是实收 paidAmount）。
 */
@Injectable()
export class LandlordDepositService {
  constructor(private readonly dataSource: DataSource) {}

  private deposits(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(LandlordDeposit);
  }

  private transactions(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(
      LandlordDepositTransaction,
    );
  }

  /** 组织付房东押金台账：含拿房合同/公寓/房东与流水（按创建时间倒序，流水按时间正序） */
  listByOrg(
    orgId: string,
    status?: LandlordDepositStatus,
  ): Promise<LandlordDeposit[]> {
    return this.deposits().find({
      where: { organizationId: orgId, ...(status ? { status } : {}) },
      relations: {
        masterLease: { apartment: true, landlord: true },
        transactions: true,
      },
      order: { createdAt: 'DESC', transactions: { paidAt: 'ASC' } },
    });
  }

  /** 新建押金记录（初始 UNPAID） */
  create(
    input: CreateLandlordDepositInput,
    manager?: EntityManager,
  ): Promise<LandlordDeposit> {
    return this.deposits(manager).save(
      this.deposits(manager).create({
        ...input,
        status: LandlordDepositStatus.UNPAID,
      }),
    );
  }

  /** 查拿房合同的押金记录（每份合同一份） */
  findByMasterLease(
    masterLeaseId: string,
    manager?: EntityManager,
  ): Promise<LandlordDeposit | null> {
    return this.deposits(manager).findOne({
      where: { masterLeaseId },
      order: { createdAt: 'DESC' },
    });
  }

  /** 查押金及其流水 */
  async getWithTransactions(
    masterLeaseId: string,
    manager?: EntityManager,
  ): Promise<
    (LandlordDeposit & { transactions: LandlordDepositTransaction[] }) | null
  > {
    const deposit = await this.findByMasterLease(masterLeaseId, manager);
    if (!deposit) return null;
    const transactions = await this.transactions(manager).find({
      where: { landlordDepositId: deposit.id },
      order: { paidAt: 'ASC' },
    });
    return { ...deposit, transactions };
  }

  /**
   * 支付付房东押金（PAY 流水，自带 method/paidAt，不经 Expense/Disbursement）；
   * 金额不能超过押金未付部分
   */
  async pay(
    masterLeaseId: string,
    input: {
      amount: number;
      method: PaymentMethod;
      paidAt?: Date;
      operatorId?: string | null;
      note?: string | null;
    },
    manager?: EntityManager,
  ): Promise<LandlordDepositTransaction> {
    const deposit = await this.findByMasterLease(masterLeaseId, manager);
    if (!deposit) throw new NotFoundException('该拿房合同没有押金记录');
    const remaining = subMoney(deposit.amount, deposit.paidAmount);
    if (input.amount <= 0) throw new BadRequestException('支付金额必须大于 0');
    if (input.amount > remaining)
      throw new BadRequestException(
        `支付金额不能超过押金未付部分 ¥${remaining.toFixed(2)}`,
      );
    return this.recordTransaction(
      {
        landlordDepositId: deposit.id,
        type: LandlordDepositTransactionType.PAY,
        amount: input.amount,
        method: input.method,
        paidAt: input.paidAt,
        operatorId: input.operatorId,
        note: input.note,
      },
      manager,
    );
  }

  /** 记录一笔流水并重算押金快照（金额与状态由流水推导） */
  async recordTransaction(
    input: RecordLandlordDepositTransactionInput,
    manager?: EntityManager,
  ): Promise<LandlordDepositTransaction> {
    const transaction = await this.transactions(manager).save(
      this.transactions(manager).create({
        landlordDepositId: input.landlordDepositId,
        type: input.type,
        amount: input.amount,
        method: input.method ?? null,
        paidAt: input.paidAt ?? new Date(),
        operatorId: input.operatorId ?? null,
        note: input.note ?? null,
      }),
    );
    await this.refresh(input.landlordDepositId, manager);
    return transaction;
  }

  /** 按流水重算押金金额快照与状态（§4.3 判定表） */
  async refresh(depositId: string, manager?: EntityManager): Promise<void> {
    const deposit = await this.deposits(manager).findOne({
      where: { id: depositId },
    });
    if (!deposit) return;
    const transactions = await this.transactions(manager).find({
      where: { landlordDepositId: depositId },
    });
    const sumOf = (type: LandlordDepositTransactionType) =>
      addMoney(
        ...transactions
          .filter((transaction) => transaction.type === type)
          .map((transaction) => transaction.amount),
      );
    const paidAmount = sumOf(LandlordDepositTransactionType.PAY);
    const deductedAmount = sumOf(LandlordDepositTransactionType.DEDUCT);
    const refundedAmount = sumOf(LandlordDepositTransactionType.RECOVER);

    const disposed = addMoney(deductedAmount, refundedAmount);
    let status: LandlordDepositStatus;
    if (paidAmount === 0) {
      status = LandlordDepositStatus.UNPAID;
    } else if (disposed >= paidAmount && deductedAmount > 0) {
      // 混合处置终态优先级 DEDUCTED > REFUNDED
      status = LandlordDepositStatus.DEDUCTED;
    } else if (disposed >= paidAmount) {
      status = LandlordDepositStatus.REFUNDED;
    } else if (paidAmount < deposit.amount) {
      status = LandlordDepositStatus.PARTIAL;
    } else {
      status = LandlordDepositStatus.PAID;
    }

    await this.deposits(manager).update(depositId, {
      paidAmount,
      deductedAmount,
      refundedAmount,
      status,
    });
  }
}
