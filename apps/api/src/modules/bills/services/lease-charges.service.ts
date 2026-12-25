import {
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { settlementCashPermissions } from '../../identity/permissions.constants';
import {
  leaseExists,
  leaseWithBillingTerms,
  lockLeaseRow,
  requireLeaseLocation,
  isImportedLeaseManaged,
} from '../../leases';
import { requestRecordId } from '../../../shared/database/request-record';
import { AuditService } from '../../audit';
import { rentalMonthIndex } from '../../leases/entities/rental-month';
import { randomUUID } from 'node:crypto';
import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import { serviceChargePeriod } from '../utils/service-charge';
import { mulMoney } from '../../../common/utils/money.util';
import { DataSource, EntityManager } from 'typeorm';
import {
  businessToday,
  businessDateStart,
  startOfDay,
} from '../../../common/utils/date.util';
import { canSettleLease, Lease } from '../../leases/entities/lease.entity';
import { LeaseChargeAgreementsService } from './lease-charge-agreements.service';
import { DepositService, KeyDepositsService } from '../../deposit-accounts';
import { LeaseCharge } from '../entities/lease-charge.entity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';
import { BillCategory } from '../entities/receivable.types';
import {
  CreateLeaseChargeDto,
  CreateIncidentalFeeDto,
  IssueKeysDto,
  ReturnKeysDto,
} from '../dto/lease-charges.dto';
import { rentMonthStart } from '../utils/rent-calculator';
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
    private readonly audit: AuditService,
  ) {}

  /** 按本页在管租约批量读取当前生效的服务名称和月费。 */
  async currentMonthlyItems(leaseIds: string[]) {
    const byLease = new Map<string, { name: string; amount: number }[]>();
    if (!leaseIds.length) return byLease;
    const rows = await this.dataSource
      .getRepository(LeaseCharge)
      .createQueryBuilder('charge')
      .select([
        'charge.id',
        'charge.leaseId',
        'charge.name',
        'charge.monthlyAmount',
      ])
      .where('charge.leaseId IN (:...leaseIds)', { leaseIds })
      .andWhere('charge.startDate <= :today', { today: businessToday() })
      .andWhere('(charge.stopDate IS NULL OR charge.stopDate > :today)')
      .orderBy('charge.createdAt', 'ASC')
      .addOrderBy('charge.id', 'ASC')
      .getMany();
    for (const row of rows) {
      const items = byLease.get(row.leaseId) ?? [];
      items.push({ name: row.name, amount: row.monthlyAmount });
      byLease.set(row.leaseId, items);
    }
    return byLease;
  }
  /** 费用和钥匙实际记录在同一详情查询，读取不产生收退款。 */
  async summary(leaseId: string) {
    const exists = await leaseExists(this.dataSource.manager, leaseId);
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
      await this.generate(lease, manager);
      return manager.findOneByOrFail(LeaseCharge, { id: charge.id });
    });
  }

  /** 只删除从未出账的服务，保留已经由账单确认的服务历史。 */
  async remove(leaseId: string, id: string, actorId: string) {
    await this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const repo = manager.getRepository(LeaseCharge);
      const charge = await repo.findOneBy({ id, leaseId });
      if (!charge) throw new NotFoundException('合同外服务不存在');
      if (
        charge.prepaidThrough ||
        charge.nextMonth !== rentalMonthIndex(lease.startDate, charge.startDate)
      )
        throw new ConflictException('已有账单覆盖的服务只能停用');
      await repo.delete(id);
      await this.audit.record(
        {
          action: 'leaseCharge.delete',
          actorId,
          targetType: 'leaseCharge',
          targetId: id,
          details: { leaseId },
        },
        manager,
      );
    });
  }

  /** 停用与最后一期账单一起提交。 */
  stop(leaseId: string, id: string, date: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const charge = await this.agreements.stop(manager, lease, id, date);
      await this.generate(lease, manager);
      return charge;
    });
  }

  changePrice(leaseId: string, id: string, monthlyAmount: number) {
    return this.dataSource.transaction(async (manager) => {
      await this.lockLease(leaseId, manager);
      return this.agreements.changePrice(manager, leaseId, id, monthlyAmount);
    });
  }

  /** 临时费用可单独出账，已收款时同事务登记实收。重试校验收款状态。 */
  async incidental(
    leaseId: string,
    dto: CreateIncidentalFeeDto,
    operatorId: string,
    grants: string[],
  ) {
    if (!dto.deferred && !settlementCashPermissions(grants).canCollect)
      throw new ForbiddenException('无收款权限');
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      if (dto.deferred ? !!dto.method : !dto.method)
        throw new BadRequestException('请核对临时收费的收款方式');
      const recordId = await requestRecordId(manager, 'bills', dto.requestId);
      const existing = await manager
        .getRepository(Bill)
        .findOneBy({ id: recordId });
      if (existing) {
        const received = await manager.getRepository(Payment).findOneBy({
          requestId: dto.requestId,
          billId: existing.id,
        });
        if (
          existing.leaseId !== leaseId ||
          existing.source !== BillSource.EXTRA ||
          existing.totalAmount !== dto.amount ||
          (dto.deferred
            ? !!received
            : !received ||
              received.method !== dto.method ||
              received.amount !== dto.amount) ||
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
        { source: BillSource.EXTRA, id: recordId },
      );
      if (dto.deferred) return bill;
      await this.payments.recordLeasePayment(
        leaseId,
        operatorId,
        {
          requestId: dto.requestId,
          statementIds: [bill.statementId!],
          amount: dto.amount,
          method: dto.method!,
          note: dto.note?.trim(),
        },
        manager,
      );
      return manager.getRepository(Bill).findOneByOrFail({ id: bill.id });
    });
  }

  /** 发放直接填写数量和实收押金，零金额仅保留钥匙记录。 */
  async issue(
    leaseId: string,
    dto: IssueKeysDto,
    operatorId: string,
    grants: string[],
  ) {
    if (dto.amount > 0 && !settlementCashPermissions(grants).canCollect)
      throw new ForbiddenException('无钥匙押金收退权限');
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
  async returnKeys(
    leaseId: string,
    dto: ReturnKeysDto,
    operatorId: string,
    grants: string[],
  ) {
    if (dto.amount > 0 && !settlementCashPermissions(grants).canRefund)
      throw new ForbiddenException('无钥匙押金收退权限');
    return this.dataSource.transaction(async (manager) => {
      await this.lockLease(leaseId, manager);
      const record = await this.keys.returnKeys(
        leaseId,
        dto,
        operatorId,
        manager,
      );
      if (record.billId || record.amount === 0) return record;
      const lease = await requireLeaseLocation(manager, leaseId);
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

  /** 按已出具的租金账期生成服务费；与租金同事务时合单，已出具的历史账单单独补费。 */
  async generate(lease: Lease, manager: EntityManager, checkoutDate?: Date) {
    const charges = await manager.findBy(LeaseCharge, { leaseId: lease.id });
    const billIds: string[] = [];
    const supplements = new Map<string, string>();
    for (const charge of charges) {
      const rents = manager
        .getRepository(Bill)
        .createQueryBuilder('rent')
        .leftJoinAndSelect('rent.issuance', 'issuance')
        .leftJoinAndSelect(
          'issuance.statement',
          'statement',
          'statement.issueTransaction = txid_current()',
        )
        .where('rent.leaseId = :leaseId', { leaseId: lease.id })
        .andWhere(
          'rent.category = :category AND rent.source IN (:...sources)',
          {
            category: BillCategory.RENT,
            sources: [BillSource.INITIAL, BillSource.PERIODIC],
          },
        )
        .andWhere('rent.status <> :void', { void: BillStatus.VOID })
        .andWhere('rent.billingCycleStart >= :opening', {
          opening: charge.startDate,
        })
        .andWhere('rent.billingCycleStart >= :cursor', {
          cursor: rentMonthStart(lease.startDate, charge.nextMonth).format(
            'YYYY-MM-DD',
          ),
        })
        .orderBy('rent.billingCycleStart', 'ASC');
      if (charge.prepaidThrough)
        rents.andWhere('rent.billingCycleStart > :paid', {
          paid: charge.prepaidThrough,
        });
      if (charge.stopDate)
        rents.andWhere('rent.billingCycleStart <= :stop', {
          stop: charge.stopDate,
        });
      if (checkoutDate)
        rents.andWhere('rent.billingCycleStart <= :checkout', {
          checkout: checkoutDate,
        });
      else rents.take(BILLING_CATCH_UP_LIMIT);

      for (const rent of await rents.getMany()) {
        const period = serviceChargePeriod(
          lease.startDate,
          rent,
          charge.stopDate,
        );
        if (!period) continue;
        const key = startOfDay(rent.billingCycleStart).format('YYYY-MM-DD');
        const statementId =
          rent.issuance?.statement?.id ?? supplements.get(key) ?? randomUUID();
        supplements.set(key, statementId);
        const { bill } = await this.extraBills.create(
          lease,
          {
            category: BillCategory.FEE,
            name: charge.name,
            amount: mulMoney(charge.monthlyAmount, period.months),
            periodStart: rent.periodStart,
            periodEnd: period.end,
            note: '随租约账期收取，已收不退',
          },
          manager,
          {
            statementId,
            billingCycleStart: rent.billingCycleStart,
            billingDate: rent.issuance?.statement
              ? rent.billingDate
              : businessDateStart(),
            dueDate: rent.dueDate,
          },
        );
        billIds.push(bill.id);
        await this.agreements.advance(manager, charge.id, period.nextMonth);
      }
    }
    return billIds;
  }

  /** 换房延续服务，在新合同下跳过原房已覆盖的租赁月。 */
  async transfer(
    oldLease: Pick<Lease, 'id' | 'startDate'>,
    newLeaseId: string,
    manager: EntityManager,
  ) {
    const lease = await requireLeaseLocation(manager, newLeaseId);
    await this.agreements.transfer(manager, oldLease, lease);
    await this.generate(lease, manager);
  }

  /** 统一锁定租约，阻止与退租和并发收费交错。 */
  private async lockLease(leaseId: string, manager: EntityManager) {
    const lease = await lockLeaseRow(manager, leaseId);
    if (!lease) throw new NotFoundException('租约不存在');
    if (!isImportedLeaseManaged(lease.importHandover) || !canSettleLease(lease))
      throw new BadRequestException('仅生效租约可以操作费用');
    const terms = await leaseWithBillingTerms(manager, leaseId);
    if (!terms) throw new NotFoundException('租约不存在');
    return terms;
  }

  private assertDate(lease: Lease, date: string) {
    if (
      startOfDay(date).isBefore(startOfDay(lease.startDate)) ||
      startOfDay(date).isAfter(startOfDay(businessDateStart()))
    )
      throw new BadRequestException('费用日期须在起租日至今天之间');
  }
}
