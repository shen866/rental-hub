import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, Not } from 'typeorm';
import { ApartmentStatus } from '../apartments/entities/apartment.entity';
import {
  Lease,
  LeaseStatus,
  CYCLE_MONTHS,
} from '../leases/entities/lease.entity';
import { Bill, BillStatus, BillSource } from '../bills/entities/bill.entity';
import { BillItem, BillCategory } from '../bills/entities/bill-item.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { MeterType } from '../apartments/entities/meter.entity';
import { Payment } from '../bills/entities/payment.entity';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../leases/entities/deposit-transaction.entity';
import {
  ImportHandoverDto,
  VerifyOpeningBillDto,
} from './dto/import-handover.dto';
import { ImportHandoverItemDto } from './dto/import-handover-item.dto';
import {
  normalizeHistoryDate,
  dateKeyOf,
} from './validators/history-row.validator';

@Injectable()
export class ImportHandoverService {
  constructor(private readonly dataSource: DataSource) {}

  /** 接管列表包含历史来源、已确认边界与欠缺项，并汇总各租约待核实的期初账单；归档后可继续办理。 */
  async list(): Promise<ImportHandoverItemDto[]> {
    const leases = await this.dataSource
      .getRepository(Lease)
      .createQueryBuilder('lease')
      .leftJoinAndSelect('lease.room', 'room')
      .leftJoinAndSelect('room.apartment', 'apartment')
      .leftJoinAndSelect('lease.tenant', 'tenant')
      .leftJoinAndSelect('lease.fees', 'fees')
      .where('lease.importHandover IS NOT NULL')
      .orderBy('lease.createdAt', 'DESC')
      .getMany();
    const rows = leases.length
      ? await this.dataSource
          .getRepository(Bill)
          .createQueryBuilder('bill')
          .select('bill.leaseId', 'leaseId')
          .addSelect('COUNT(bill.id)', 'count')
          .addSelect('SUM(bill.totalAmount - bill.paidAmount)', 'amount')
          .where('bill.leaseId IN (:...leaseIds)', {
            leaseIds: leases.map((lease) => lease.id),
          })
          .andWhere('bill.source = :source', { source: BillSource.HISTORY })
          .andWhere('bill.status = :status', { status: BillStatus.UNVERIFIED })
          .groupBy('bill.leaseId')
          .getRawMany<{ leaseId: string; count: string; amount: string }>()
      : [];
    const totals = new Map(rows.map((row) => [row.leaseId, row]));
    const today = dateKeyOf(new Date());
    return leases.map((lease) => {
      const row = totals.get(lease.id);
      return {
        lease: {
          ...lease,
          hasExpired:
            lease.status === LeaseStatus.ACTIVE &&
            lease.endDate !== null &&
            dateKeyOf(lease.endDate) < today,
        },
        unverifiedBillCount: Number(row?.count ?? 0),
        unverifiedAmount: Math.round(Number(row?.amount ?? 0) * 100) / 100,
      };
    });
  }

  /** 每项只能首次确认，避免已出账后移动边界造成漏收或重收；期限先于租金核实。 */
  async confirm(leaseId: string, input: ImportHandoverDto, operatorId: string) {
    if (!input.confirmed)
      throw new BadRequestException('请确认旧账覆盖范围与未结算用量归属');
    return this.dataSource.transaction(async (manager) => {
      const lease = await manager.getRepository(Lease).findOne({
        where: { id: leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease?.importHandover) throw new NotFoundException('导入租约不存在');
      if (![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED].includes(lease.status))
        throw new BadRequestException('仅在住租约可启用收费接管');
      const withRoom = await manager.getRepository(Lease).findOneOrFail({
        where: { id: leaseId },
        relations: { room: { apartment: true } },
      });
      if (withRoom.room.apartment.status !== ApartmentStatus.DELIVERED)
        throw new BadRequestException(
          '公寓尚未交付或已停止经营，请先处理公寓经营状态',
        );
      this.confirmTermType(lease, input);
      await this.confirmRent(manager, lease, input);
      await this.confirmMeter(manager, lease, input, 'water');
      await this.confirmMeter(manager, lease, input, 'power');
      await this.confirmDeposit(
        manager,
        lease,
        input,
        operatorId,
        'deposit',
        DepositType.ROOM,
      );
      await this.confirmDeposit(
        manager,
        lease,
        input,
        operatorId,
        'keyDeposit',
        DepositType.KEY,
      );
      return manager.getRepository(Lease).save(lease);
    });
  }

  /** 合同期限只能在「待核实」时落定；固定期限必须有晚于起租日的结束日。 */
  private confirmTermType(lease: Lease, input: ImportHandoverDto) {
    if (!input.termType) return;
    const handover = lease.importHandover!;
    if (handover.termType !== '待核实')
      throw new BadRequestException('合同期限已确认，不能重复修改');
    if (input.termType === '固定期限') {
      const endDate = input.endDate
        ? normalizeHistoryDate(input.endDate)
        : null;
      if (!endDate || endDate <= dateKeyOf(lease.startDate))
        throw new BadRequestException('固定期限需提供晚于起租日期的结束日期');
      lease.endDate = new Date(`${endDate}T00:00:00Z`);
    } else lease.endDate = null;
    handover.termType = input.termType;
  }

  /** 租金起点必须与付款周期对齐，同时检查所有旧账费用期间。 */
  private async confirmRent(
    manager: EntityManager,
    lease: Lease,
    input: ImportHandoverDto,
  ) {
    if (!input.rentFrom) return;
    const handover = lease.importHandover!;
    if (handover.rentFrom)
      throw new BadRequestException('租金已接管，不能再次修改起算范围');
    const rentFrom = normalizeHistoryDate(input.rentFrom);
    if (
      !rentFrom ||
      rentFrom < handover.takeoverDate ||
      rentFrom < dateKeyOf(lease.startDate)
    )
      throw new BadRequestException('租金接管日不能早于接管日期或起租日期');
    if (handover.termType === '待核实')
      throw new BadRequestException('合同期限待核实，请先核实期限后再启用收费');
    if (
      (!handover.rentKnown && input.rentAmount === undefined) ||
      (!handover.cycleKnown && !input.rentCycle)
    )
      throw new BadRequestException('请补齐每期租金与付款周期');
    if (input.rentAmount !== undefined) lease.rentAmount = input.rentAmount;
    if (input.rentCycle) lease.rentCycle = input.rentCycle;
    const start = new Date(`${dateKeyOf(lease.startDate)}T00:00:00Z`);
    const target = new Date(`${rentFrom}T00:00:00Z`);
    const months =
      (target.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      target.getUTCMonth() -
      start.getUTCMonth();
    const lastDay = new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    if (
      months % CYCLE_MONTHS[lease.rentCycle] ||
      target.getUTCDate() !== Math.min(start.getUTCDate(), lastDay)
    )
      throw new BadRequestException(
        '首个租金账期需与起租日及付款周期对齐；跨期旧账请先核对',
      );
    const items = await manager.getRepository(BillItem).find({
      where: { bill: { leaseId: lease.id, status: Not(BillStatus.VOID) } },
    });
    if (
      items.some(
        (item) =>
          [BillCategory.RENT, BillCategory.FEE].includes(item.category) &&
          dateKeyOf(item.periodEnd) >= rentFrom,
      )
    )
      throw new BadRequestException(
        '租金或固定费已被旧账覆盖，不能重复接管该期间',
      );
    if (items.some((item) => item.name === '历史费用未拆分'))
      throw new BadRequestException(
        '存在未拆分历史费用，请先核对并拆分费用期间，避免重复收费',
      );
    handover.rentFrom = rentFrom;
    handover.rentKnown = true;
    handover.cycleKnown = true;
    // 合同已到期仍在住：明确保留原合同，按到期占用状态经营，不自动续租。
    if (lease.endDate && dateKeyOf(lease.endDate) < rentFrom)
      lease.status = LeaseStatus.EXPIRED;
  }

  /** 起算点由用户明确选定，必须属于当前房间且不得遗漏此前未结算用量。 */
  private async confirmMeter(
    manager: EntityManager,
    lease: Lease,
    input: ImportHandoverDto,
    kind: 'water' | 'power',
  ) {
    const id = input[`${kind}ReadingId`];
    if (!id) return;
    const handover = lease.importHandover!;
    if (handover[`${kind}ReadingId`])
      throw new BadRequestException('该表已接管，不能重复修改已结算起点');
    const price = input[`${kind}UnitPrice`];
    if (!handover[`${kind}PriceKnown`] && price === undefined)
      throw new BadRequestException('请填写已确认的水电单价');
    const reading = await manager
      .getRepository(MeterReading)
      .findOne({ where: { id }, relations: { meter: true } });
    const type = kind === 'water' ? MeterType.WATER : MeterType.POWER;
    if (
      !reading ||
      reading.meter.roomId !== lease.roomId ||
      reading.meter.type !== type
    )
      throw new BadRequestException('起算读数不属于该房间和表计');
    if (
      dateKeyOf(reading.readingDate) < dateKeyOf(lease.startDate) ||
      dateKeyOf(reading.readingDate) >= handover.takeoverDate ||
      (reading.leaseId && reading.leaseId !== lease.id)
    )
      throw new BadRequestException(
        '请选择本租约起租后、接管日前的已结算终值或入住初值',
      );
    const items = await manager.getRepository(BillItem).find({
      where: {
        name: kind === 'water' ? '水费' : '电费',
        bill: { leaseId: lease.id, status: Not(BillStatus.VOID) },
      },
      order: { periodEnd: 'DESC' },
    });
    if (
      items[0] &&
      dateKeyOf(items[0].periodEnd) !== dateKeyOf(reading.readingDate)
    )
      throw new BadRequestException(
        '所选读数日期应与最后一笔历史水电费用结束日一致，请核对已结算区间',
      );
    if (price !== undefined) lease[`${kind}UnitPrice`] = price;
    handover[`${kind}PriceKnown`] = true;
    handover[`${kind}ReadingId`] = id;
  }

  /** 押金期初只补记一次余额事实（收、退、抵扣），流水方式为空表示非当日现金；已退与已抵扣合计不能超过已收。 */
  private async confirmDeposit(
    manager: EntityManager,
    lease: Lease,
    input: ImportHandoverDto,
    operatorId: string,
    prefix: 'deposit' | 'keyDeposit',
    type: DepositType,
  ) {
    const paid = input[`${prefix}Paid`];
    if (paid === undefined) return;
    const handover = lease.importHandover!;
    if (handover[`${prefix}Known`])
      throw new BadRequestException('押金已确认，不能重复入账');
    if (
      await manager.getRepository(Deposit).existsBy({ leaseId: lease.id, type })
    )
      throw new BadRequestException('该租约已有此押金记录，请通过押金管理办理');
    const refunded = input[`${prefix}Refunded`] ?? 0;
    const deducted = input[`${prefix}Deducted`] ?? 0;
    if (Math.round((refunded + deducted) * 100) > Math.round(paid * 100))
      throw new BadRequestException('已退与已抵扣合计不能超过已收');
    const amount = lease[`${prefix}Amount`] ?? 0;
    const status =
      deducted > 0
        ? DepositStatus.DEDUCTED
        : refunded > 0
          ? DepositStatus.REFUNDED
          : paid >= amount
            ? DepositStatus.PAID
            : paid > 0
              ? DepositStatus.PARTIAL
              : DepositStatus.UNPAID;
    const deposit = await manager.getRepository(Deposit).save({
      leaseId: lease.id,
      type,
      amount,
      paidAmount: paid,
      refundedAmount: refunded,
      deductedAmount: deducted,
      status,
      note: `历史期初余额，截至 ${handover.takeoverDate} 前一日`,
    });
    for (const [transactionType, value] of [
      [DepositTransactionType.CHARGE, paid],
      [DepositTransactionType.REFUND, refunded],
      [DepositTransactionType.DEDUCT, deducted],
    ] as const)
      if (value)
        await manager.getRepository(DepositTransaction).save({
          depositId: deposit.id,
          type: transactionType,
          amount: value,
          method: null,
          operatorId,
          note: '历史期初事实（非当日现金流水）',
        });
    handover[`${prefix}Known`] = true;
  }

  /** 核实期初已收只更新期初事实，无 Payment 现金流水；已发生后续收款则禁止覆盖。 */
  async verifyBill(billId: string, input: VerifyOpeningBillDto) {
    return this.dataSource.transaction(async (manager) => {
      const bill = await manager.getRepository(Bill).findOne({
        where: { id: billId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!bill || bill.source !== BillSource.HISTORY)
        throw new NotFoundException('历史账单不存在');
      if (
        bill.status !== BillStatus.UNVERIFIED ||
        (await manager.getRepository(Payment).existsBy({ billId }))
      )
        throw new BadRequestException(
          '仅尚未核实且无后续收款的历史账单可核实期初已收',
        );
      if (input.paidAmount > bill.totalAmount)
        throw new BadRequestException('期初已收不能超过减免后应收');
      const dueDate = input.dueDate
        ? normalizeHistoryDate(input.dueDate)
        : null;
      if (input.dueDate && !dueDate)
        throw new BadRequestException('应付日期无效');
      bill.openingPaidAmount = input.paidAmount;
      bill.paidAmount = input.paidAmount;
      if (dueDate) bill.dueDate = new Date(`${dueDate}T00:00:00Z`);
      bill.status =
        input.paidAmount >= bill.totalAmount
          ? BillStatus.PAID
          : BillStatus.UNPAID;
      return manager.getRepository(Bill).save(bill);
    });
  }
}
