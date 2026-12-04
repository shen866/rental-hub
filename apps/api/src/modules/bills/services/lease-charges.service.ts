import { randomUUID } from 'node:crypto';
import { DepositType } from '../../leases/entities/deposit.entity';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import { firstServiceMonthAmount } from '../utils/service-charge';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { LeaseChargeAgreementsService } from '../../leases';
import {
  DepositService,
  KeyDepositsService,
  isImportedLeaseManaged,
} from '../../leases';
import { LeaseCharge } from '../../leases/entities/lease-charge.entity';
import { Bill, BillSource } from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';
import { BillCategory } from '../entities/receivable.types';
import {
  CreateLeaseChargeDto,
  CreateIncidentalFeeDto,
  IssueKeysDto,
  ReturnKeysDto,
} from '../dto/lease-charges.dto';
import { rentalMonthIndex, rentMonthStart } from '../utils/rent-calculator';
import { ExtraBillsService } from './extra-bills.service';
import { PaymentsService } from './payments.service';

@Injectable()
export class LeaseChargesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly extraBills: ExtraBillsService,
    private readonly payments: PaymentsService,
    private readonly deposits: DepositService,
    private readonly keys: KeyDepositsService,
    private readonly agreements: LeaseChargeAgreementsService,
  ) {}

  /** 费用和钥匙实际记录在同一详情查询，读取不产生收退款。 */
  async summary(leaseId: string) {
    const exists = await this.dataSource
      .getRepository(Lease)
      .existsBy({ id: leaseId });
    if (!exists) throw new NotFoundException('租约不存在');
    const [charges, keys] = await Promise.all([
      this.dataSource
        .getRepository(LeaseCharge)
        .find({ where: { leaseId }, order: { createdAt: 'ASC' } }),
      this.keys.snapshot(leaseId, this.dataSource.manager),
    ]);
    return {
      charges,
      keyRecords: keys.records,
      keyHolding: keys.holding,
      keyDepositBalance: keys.balance,
    };
  }

  /** 开通与已到期费用一起提交。 */
  create(leaseId: string, dto: CreateLeaseChargeDto) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const charge = await this.agreements.create(manager, lease, dto);
      await this.generate(lease, manager, businessDateStart());
      return manager.findOneByOrFail(LeaseCharge, { id: charge.id });
    });
  }

  /** 停用与最后一期账单一起提交。 */
  stop(leaseId: string, id: string, date: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const charge = await this.agreements.stop(manager, lease, id, date);
      await this.generate(lease, manager, businessDateStart());
      return charge;
    });
  }

  changePrice(leaseId: string, id: string, monthlyAmount: number) {
    return this.dataSource.transaction(async (manager) => {
      await this.lockLease(leaseId, manager);
      return this.agreements.changePrice(manager, leaseId, id, monthlyAmount);
    });
  }

  /** 临时费用和对应实收在同一事务内登记，重试返回原单。 */
  async incidental(
    leaseId: string,
    dto: CreateIncidentalFeeDto,
    operatorId: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const existing = await manager
        .getRepository(Bill)
        .findOneBy({ id: dto.requestId, leaseId, source: BillSource.EXTRA });
      if (existing) {
        const received = await manager.getRepository(Payment).existsBy({
          requestId: dto.requestId,
          billId: existing.id,
          method: dto.method,
          amount: dto.amount,
        });
        if (
          !received ||
          existing.name !== dto.name.trim() ||
          (existing.note ?? '') !== (dto.note?.trim() ?? '') ||
          !startOfDay(existing.periodStart).isSame(startOfDay(dto.date))
        )
          throw new ConflictException('该请求编号已用于其他收费记录');
        return existing;
      }
      this.assertDate(lease, dto.date);
      if (!dto.name.trim()) throw new BadRequestException('请输入费用名称');
      const { bill } = await this.extraBills.create(
        lease,
        {
          category: BillCategory.FEE,
          name: dto.name.trim(),
          amount: dto.amount,
          periodStart: startOfDay(dto.date).toDate(),
          periodEnd: startOfDay(dto.date).toDate(),
          note: dto.note?.trim(),
        },
        manager,
        { source: BillSource.EXTRA, id: dto.requestId },
      );
      await this.payments.recordLeasePayment(
        leaseId,
        operatorId,
        {
          requestId: dto.requestId,
          statementIds: [bill.statementId!],
          amount: dto.amount,
          method: dto.method,
          note: dto.note?.trim(),
        },
        manager,
      );
      return manager.getRepository(Bill).findOneByOrFail({ id: bill.id });
    });
  }

  /** 发放直接填写数量和实收押金，零金额仅保留钥匙记录。 */
  async issue(leaseId: string, dto: IssueKeysDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const record = await this.keys.issue(leaseId, dto, operatorId, manager);
      if (record.billId || record.amount === 0) return record;
      const date = businessDateStart();
      const { bill } = await this.extraBills.create(
        lease,
        {
          category: BillCategory.DEPOSIT,
          depositType: DepositType.KEY,
          name: '钥匙押金',
          amount: record.amount,
          periodStart: date,
          periodEnd: date,
        },
        manager,
        { source: BillSource.DEPOSIT },
      );
      await this.deposits.linkToBill(
        record.depositId!,
        { billId: bill.id },
        manager,
      );
      await this.payments.recordLeasePayment(
        leaseId,
        operatorId,
        {
          amount: record.amount,
          statementIds: [bill.statementId!],
          method: record.method!,
          note: record.note || `发放钥匙 ${record.quantity} 把`,
        },
        manager,
      );
      await this.keys.linkBill(record.id, bill.id, manager);
      return { ...record, billId: bill.id };
    });
  }

  /** 退还只记录实际数量和退款，不再按单价或批次计算。 */
  async returnKeys(leaseId: string, dto: ReturnKeysDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      await this.lockLease(leaseId, manager);
      const record = await this.keys.returnKeys(
        leaseId,
        dto,
        operatorId,
        manager,
      );
      if (record.billId || record.amount === 0) return record;
      const lease = await manager.getRepository(Lease).findOneOrFail({
        where: { id: leaseId },
        relations: { room: { apartment: true } },
      });
      const date = businessDateStart();
      const { bill } = await this.extraBills.create(
        lease,
        {
          category: BillCategory.DEPOSIT,
          depositType: DepositType.KEY,
          name: '退还钥匙押金',
          amount: -record.amount,
          periodStart: date,
          periodEnd: date,
        },
        manager,
        { source: BillSource.EXTRA },
      );
      await this.payments.recordRefund(
        bill.id,
        operatorId,
        { amount: record.amount, method: record.method! },
        manager,
      );
      await this.keys.linkBill(record.id, bill.id, manager);
      return { ...record, billId: bill.id };
    });
  }

  /** 在租约锁内推进服务账期，游标和账单同事务提交以保证幂等。 */
  async generate(
    lease: Lease,
    manager: EntityManager,
    horizon: Date,
    options: { forCheckout?: boolean; statements?: Map<string, string> } = {},
  ) {
    const repo = manager.getRepository(LeaseCharge);
    const charges = await repo.find({
      where: { leaseId: lease.id },
      order: { id: 'ASC' },
    });
    const billIds: string[] = [];
    const statements = options.statements ?? new Map<string, string>();
    for (const charge of charges) {
      const stop = charge.stopDate ? startOfDay(charge.stopDate) : null;
      const uncovered = charge.prepaidThrough
        ? startOfDay(charge.prepaidThrough).add(1, 'day')
        : null;
      const opening = uncovered?.isAfter(startOfDay(charge.startDate))
        ? uncovered
        : startOfDay(charge.startDate);
      const firstMonth = rentalMonthIndex(lease.startDate, opening.toDate());
      let month = Math.max(charge.nextMonth, firstMonth);
      let processed = 0;
      while (options.forCheckout || processed < BILLING_CATCH_UP_LIMIT) {
        const start = rentMonthStart(lease.startDate, month);
        const first = firstMonth === month;
        const from = first ? opening : start;
        const next = rentMonthStart(lease.startDate, month + 1);
        if (
          from.isAfter(startOfDay(horizon)) ||
          (stop && from.isAfter(stop)) ||
          (lease.status !== LeaseStatus.EXPIRED &&
            lease.endDate &&
            from.isAfter(startOfDay(lease.endDate)))
        )
          break;
        const amount = first
          ? firstServiceMonthAmount(
              charge.monthlyAmount,
              lease.startDate,
              opening.toDate(),
            )
          : charge.monthlyAmount;
        const key = start.format('YYYY-MM-DD');
        const statementId = statements.get(key) ?? randomUUID();
        statements.set(key, statementId);
        const bill = await this.extraBills.recurring(
          lease,
          {
            category: BillCategory.FEE,
            name: charge.name,
            amount,
            periodStart: from.toDate(),
            periodEnd: next.subtract(1, 'day').toDate(),
            note: first ? '首月按账期实际天数计算' : '按租赁月收取，已收不退',
          },
          start.toDate(),
          manager,
          statementId,
        );
        billIds.push(bill.id);
        month += 1;
        processed += 1;
        await this.agreements.advance(manager, charge.id, month);
      }
    }
    return billIds;
  }

  /** 换房延续服务，新合同首期正常收整月，原房账期结束无重叠收费。 */
  async transfer(
    oldLeaseId: string,
    newLeaseId: string,
    manager: EntityManager,
  ) {
    const lease = await manager.getRepository(Lease).findOneOrFail({
      where: { id: newLeaseId },
      relations: { room: { apartment: true } },
    });
    await this.agreements.transfer(manager, oldLeaseId, lease);
    await this.generate(lease, manager, startOfDay(lease.startDate).toDate());
  }

  /** 统一锁定租约，阻止与退租和并发收费交错。 */
  private async lockLease(leaseId: string, manager: EntityManager) {
    const lease = await manager
      .getRepository(Lease)
      .findOne({ where: { id: leaseId }, lock: { mode: 'pessimistic_write' } });
    if (!lease) throw new NotFoundException('租约不存在');
    if (
      !isImportedLeaseManaged(lease.importHandover) ||
      !EFFECTIVE_LEASE_STATUSES.includes(lease.status)
    )
      throw new BadRequestException('仅生效租约可以操作费用');
    return manager.getRepository(Lease).findOneOrFail({
      where: { id: leaseId },
      relations: { fees: true, room: { apartment: true } },
    });
  }

  private assertDate(lease: Lease, date: string) {
    if (
      startOfDay(date).isBefore(startOfDay(lease.startDate)) ||
      startOfDay(date).isAfter(startOfDay(businessDateStart()))
    )
      throw new BadRequestException('费用日期须在起租日至今天之间');
  }
}
