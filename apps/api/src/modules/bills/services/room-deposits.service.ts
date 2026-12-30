import {
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  hasPermission,
  PERMISSIONS,
  settlementCashPermissions,
} from '../../identity/permissions.constants';
import { DataSource, EntityManager, In } from 'typeorm';
import { requestRecordId } from '../../../shared/database/request-record';
import { businessToday } from '../../../common/utils/date.util';
import { depositAvailable, DepositService } from '../../deposit-accounts';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import {
  Deposit,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import { DepositTransactionType as Operation } from '../../deposit-accounts/entities/deposit-transaction.entity';
import {
  isImportedLeaseManaged,
  lockLeaseRow,
  leaseById,
  leaseRentOn,
  monthlyLeaseAmount,
} from '../../leases';
import { canSettleLease, Lease } from '../../leases/entities/lease.entity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';
import { BillCategory } from '../entities/receivable.types';
import { collectibleAmount } from '../utils/bill-amounts';
import { compareReceivables } from '../utils/receivable-order';
import { ExtraBillsService } from './extra-bills.service';
import { PaymentsService } from './payments.service';
import { RoomDepositInputDto } from '../dto/room-deposit.dto';

@Injectable()
export class RoomDepositsService {
  constructor(
    private readonly db: DataSource,
    private readonly deposits: DepositService,
    private readonly extras: ExtraBillsService,
    private readonly payments: PaymentsService,
  ) {}
  async summary(id: string, grants: string[]) {
    const lease = await leaseById(this.db.manager, id);
    if (!lease || !isImportedLeaseManaged(lease.importHandover))
      throw new NotFoundException('租约不存在');
    const { summary } = await this.read(this.db.manager, lease);
    if (hasPermission(grants, PERMISSIONS.DEPOSIT_VIEW)) return summary;
    return {
      monthlyRent: summary.monthlyRent,
      totalDueAmount: summary.totalDueAmount,
    };
  }
  /** 待收总额含押金，抵扣上限只包含已确认的非押金应收。 */
  private async read(m: EntityManager, lease: Lease, lock = false) {
    const leaseId = lease.id;
    const room = (await this.deposits.findByLeaseId(leaseId, m)).find(
      (d) => d.type === DepositType.ROOM,
    );
    const bills = await m.find(Bill, {
      where: {
        leaseId,
        status: In([BillStatus.PARTIAL, BillStatus.UNPAID, BillStatus.PENDING]),
      },
      order: { id: 'ASC' },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    const due = bills
      .filter((b) => collectibleAmount(b) > 0)
      .sort(compareReceivables);
    const charges = due.filter(
      (b) =>
        b.category === BillCategory.DEPOSIT &&
        b.depositType === DepositType.ROOM,
    );
    const fees = due.filter((b) => b.category !== BillCategory.DEPOSIT);
    const today = businessToday();
    return {
      room,
      charges,
      fees,
      summary: {
        balance: room ? depositAvailable(room) : 0,
        monthlyRent: monthlyLeaseAmount(
          lease,
          today,
          leaseRentOn(lease, today),
        ),
        depositDueAmount: addMoney(...charges.map(collectibleAmount)),
        unpaidAmount: addMoney(...fees.map(collectibleAmount)),
        totalDueAmount: addMoney(...due.map(collectibleAmount)),
      },
    };
  }
  /** 租约锁下重验余额。资金、账单、核销和押金流水必须一起提交。 */
  async post(
    id: string,
    dto: RoomDepositInputDto,
    actor: string,
    grants: string[],
  ) {
    const permissions = settlementCashPermissions(grants);
    const allowed =
      dto.type === Operation.CHARGE
        ? permissions.canCollect
        : permissions.canRefund;
    if (!allowed) throw new ForbiddenException('无押金收退权限');
    if (dto.type === Operation.DEDUCT ? !!dto.method : !dto.method)
      throw new BadRequestException('请核对收付方式');
    await this.db.transaction(async (m) => {
      const lease = await lockLeaseRow(m, id);
      if (!lease || !isImportedLeaseManaged(lease.importHandover))
        throw new NotFoundException('租约不存在');
      const key = await requestRecordId(m, 'room_deposits', dto.requestId);
      if (await this.replayed(m, key, id, dto)) return;
      if (!canSettleLease(lease))
        throw new BadRequestException('仅生效租约可操作押金');
      if (
        await m.existsBy(Bill, {
          leaseId: id,
          category: BillCategory.DEPOSIT,
          depositType: DepositType.ROOM,
          status: BillStatus.REFUND_PENDING,
        })
      )
        throw new ConflictException('已有待退房租押金，请先处理原退款单');
      const { room, charges, fees, summary } = await this.read(m, lease, true);
      const due =
        dto.type === Operation.CHARGE
          ? summary.depositDueAmount
          : summary.unpaidAmount;
      if (
        summary.balance !== dto.expectedBalance ||
        due !== dto.expectedDueAmount
      )
        throw new ConflictException('余额已变化，请重新核对');
      if (dto.type === Operation.CHARGE)
        return this.collect(m, lease, room, charges, dto, key, actor);
      if (
        !room ||
        dto.amount > summary.balance ||
        (dto.type === Operation.DEDUCT && dto.amount > due)
      )
        throw new BadRequestException('超过可退还或可抵扣金额');
      const refund = dto.type === Operation.REFUND;
      const { bill } = await this.extras.create(
        lease,
        {
          category: BillCategory.DEPOSIT,
          depositType: DepositType.ROOM,
          name: refund ? '退还房租押金' : '房租押金抵扣',
          amount: -dto.amount,
          note: dto.note,
        },
        m,
        { id: key, source: BillSource.EXTRA },
      );
      const payment = refund
        ? await this.payments.recordRefund(
            bill.id,
            actor,
            { amount: dto.amount, method: dto.method!, requestId: key },
            m,
          )
        : undefined;
      const refs = refund ? '' : await this.offset(m, bill, fees, dto.amount);
      await this.deposits.recordTransaction(
        {
          depositId: room.id,
          type: dto.type,
          amount: dto.amount,
          operatorId: actor,
          paymentId: payment?.id,
          method: dto.method,
          note: [dto.note, refs].filter(Boolean).join(' · '),
        },
        m,
      );
    });
    return { success: true };
  }
  /** 每个公寓请求号只允许原收退款或原抵扣重试。 */
  private async replayed(
    m: EntityManager,
    key: string,
    id: string,
    dto: RoomDepositInputDto,
  ) {
    const bill = await m.findOne(Bill, {
      where: { id: key },
      withDeleted: true,
    });
    const cash = await m.findOneBy(Payment, { requestId: key });
    if (!cash && !bill) return false;
    const match =
      dto.type === Operation.CHARGE
        ? !bill &&
          cash?.leaseId === id &&
          cash.amount === dto.amount &&
          (cash.note ?? '') === (dto.note ?? '')
        : bill?.leaseId === id &&
          bill.totalAmount === -dto.amount &&
          (bill.note ?? '') === (dto.note ?? '') &&
          bill.name ===
            (dto.type === Operation.REFUND ? '退还房租押金' : '房租押金抵扣');
    if (!match || (cash?.method ?? null) !== (dto.method ?? null))
      throw new ConflictException('请求编号已用于其他押金操作');
    return true;
  }
  /** 原押金单优先核销，仅对超出部分开补收单，保持合同约定不变。 */
  private async collect(
    m: EntityManager,
    lease: Lease,
    existing: Deposit | undefined,
    charges: Bill[],
    dto: RoomDepositInputDto,
    key: string,
    actor: string,
  ) {
    const room =
      existing ??
      (await this.deposits.create(
        {
          leaseId: lease.id,
          type: DepositType.ROOM,
          amount: lease.depositAmount,
        },
        m,
      ));
    const ids = charges.map((b) => b.id);
    const excess = subMoney(dto.amount, dto.expectedDueAmount);
    if (excess > 0) {
      const { bill } = await this.extras.create(
        lease,
        {
          category: BillCategory.DEPOSIT,
          depositType: DepositType.ROOM,
          name: '补收房租押金',
          amount: excess,
          adjustsBillId: room.billId,
          note: dto.note,
        },
        m,
        { source: BillSource.DEPOSIT },
      );
      ids.push(bill.id);
    }
    if (!room.billId)
      await this.deposits.linkToBill(room.id, { billId: ids[0] }, m);
    const [payment] = await this.payments.recordLeasePayment(
      lease.id,
      actor,
      {
        amount: dto.amount,
        requestId: key,
        method: dto.method!,
        note: dto.note,
      },
      m,
      ids,
    );
    if (payment.unallocatedAmount)
      throw new ConflictException('押金未完成核销');
    const share = subMoney(
      addMoney(room.paidAmount, dto.amount),
      await this.deposits.nonBillChargeTotal(room.id, m),
    );
    await this.deposits.syncChargeFromBill(
      room.id,
      share,
      m,
      actor,
      payment.id,
    );
    await this.deposits.describeCharge(
      room.id,
      payment.id,
      dto.method!,
      dto.note,
      m,
    );
  }
  /** 正负核销相抵，不产生现金收付。 */
  private async offset(
    m: EntityManager,
    credit: Bill,
    fees: Bill[],
    amount: number,
  ) {
    let left = amount;
    const refs: string[] = [];
    for (const bill of [credit, ...fees]) {
      const part =
        bill === credit ? -amount : Math.min(left, collectibleAmount(bill));
      await m.update(Bill, bill.id, {
        settlementOffsetAmount: addMoney(bill.settlementOffsetAmount, part),
      });
      await this.payments.refreshBillTotals(bill.id, m);
      if (bill !== credit) {
        refs.push(bill.ref + ' ' + part.toFixed(2));
        left = subMoney(left, part);
        if (!left) break;
      }
    }
    if (left) throw new ConflictException('可抵扣账单已变化');
    return refs.join('、');
  }
}
