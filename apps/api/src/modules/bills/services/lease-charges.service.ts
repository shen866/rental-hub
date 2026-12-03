import { randomUUID } from 'node:crypto';
import { DepositType } from '../../leases/entities/deposit.entity';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import { firstServiceMonthAmount } from '../utils/service-charge';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  businessDateStart,
  businessToday,
  startOfDay,
} from '../../../common/utils/date.util';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { isNetworkFee } from '../../leases/entities/network-fee';
import {
  DepositService,
  KeyDepositsService,
  isImportedLeaseManaged,
} from '../../leases';
import { LeaseCharge } from '../entities/lease-charge.entity';
import { Bill, BillSource } from '../entities/bill.entity';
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
  ) {}

  /** 一次读取在管租约当前生效的合同外月费，供列表按租约展示。 */
  listCurrentCharges() {
    return this.dataSource
      .getRepository(LeaseCharge)
      .createQueryBuilder('charge')
      .innerJoin(Lease, 'lease', 'lease.id = charge.leaseId')
      .select([
        'charge.id',
        'charge.leaseId',
        'charge.name',
        'charge.monthlyAmount',
      ])
      .where('charge.startDate <= :today', { today: businessToday() })
      .andWhere('(charge.stopDate IS NULL OR charge.stopDate > :today)')
      .andWhere('lease.status IN (:...statuses)', {
        statuses: EFFECTIVE_LEASE_STATUSES,
      })
      .andWhere(
        `(lease."importHandover" IS NULL OR lease."importHandover"->>'managementStatus' = 'MANAGED')`,
      )
      .orderBy('charge.createdAt', 'ASC')
      .addOrderBy('charge.id', 'ASC')
      .getMany();
  }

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

  /** 迁入的网费由上层事务与租约一起提交，按原台账的覆盖期接续出账。 */
  async importNetworkFee(
    manager: EntityManager,
    lease: Lease,
    monthlyAmount: number,
    prepaidThrough: string | null,
    existing?: LeaseCharge | null,
    stopDate?: string | null,
  ) {
    const repo = manager.getRepository(LeaseCharge);
    if (existing) {
      if (monthlyAmount === existing.monthlyAmount) return false;
      if (monthlyAmount > 0) await repo.update(existing.id, { monthlyAmount });
      else await repo.update(existing.id, { stopDate: businessToday() });
    } else {
      if (monthlyAmount <= 0) return false;
      await repo.save({
        leaseId: lease.id,
        name: '网费',
        monthlyAmount,
        startDate: startOfDay(lease.startDate).format('YYYY-MM-DD'),
        prepaidThrough,
        stopDate,
        nextMonth: 0,
      });
    }
    return true;
  }

  /** 按租赁月开通独立服务，到开通日才计收首期。 */
  async create(leaseId: string, dto: CreateLeaseChargeDto) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const name = isNetworkFee(dto.name) ? '网费' : dto.name.trim();
      if (!name) throw new BadRequestException('请输入费用名称');
      this.assertServiceDate(lease, dto.startDate);
      const matchesName = (fee: { name: string }) =>
        (isNetworkFee(fee.name) ? '网费' : fee.name.trim()) === name;
      if (lease.fees.some(matchesName))
        throw new BadRequestException('合同条款已包含此费用');
      let prepaidThrough: string | null = null;
      let nextMonth = rentalMonthIndex(lease.startDate, dto.startDate);
      const history = await manager
        .getRepository(LeaseCharge)
        .findBy({ leaseId });
      for (const previous of history.filter(matchesName)) {
        if (
          previous.prepaidThrough &&
          (!prepaidThrough || previous.prepaidThrough > prepaidThrough)
        )
          prepaidThrough = previous.prepaidThrough;
        if (previous.stopDate && previous.stopDate < previous.startDate)
          continue;
        if (!previous.stopDate || previous.stopDate >= dto.startDate)
          throw new BadRequestException('该服务已有重叠的开通期间');
        // 停用所在租赁月已由上一段服务覆盖，同月恢复时从下月继续收费。
        if (
          previous.prepaidThrough &&
          previous.stopDate <= previous.prepaidThrough
        )
          continue;
        nextMonth = Math.max(
          nextMonth,
          rentalMonthIndex(lease.startDate, previous.stopDate) + 1,
        );
      }
      const charge = await manager.getRepository(LeaseCharge).save({
        leaseId,
        name,
        monthlyAmount: dto.monthlyAmount,
        startDate: dto.startDate,
        stopDate: null,
        nextMonth,
        prepaidThrough,
        note: dto.note?.trim() ?? null,
      });
      await this.generate(lease, manager, businessDateStart());
      return manager
        .getRepository(LeaseCharge)
        .findOneByOrFail({ id: charge.id });
    });
  }

  /** 停用当月收整月，已收费用不退；停止以后的自动出账。 */
  async stop(leaseId: string, id: string, date: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const charge = await manager
        .getRepository(LeaseCharge)
        .findOneBy({ id, leaseId });
      if (charge?.stopDate === date) return charge;
      if (!charge || (charge.stopDate && charge.stopDate <= businessToday()))
        throw new BadRequestException('服务不存在或已停用');
      if (charge.stopDate && date > charge.stopDate)
        throw new BadRequestException('如需延长使用，请从原停用日之后重新开通');
      if (date < charge.startDate) {
        if (date !== businessToday() || charge.startDate <= businessToday())
          throw new BadRequestException('停用日不能早于开通日');
      } else {
        this.assertServiceDate(lease, date);
      }
      if (
        date >= charge.startDate &&
        rentalMonthIndex(lease.startDate, date) + 1 < charge.nextMonth
      )
        throw new BadRequestException(
          '停用月份之后已有账单，请核对最后使用日期',
        );
      charge.stopDate = date;
      await manager.getRepository(LeaseCharge).save(charge);
      await this.generate(lease, manager, businessDateStart());
      return charge;
    });
  }

  /** 月费变更只应用于尚未出账的月份，历史账单保持原金额。 */
  async changePrice(leaseId: string, id: string, monthlyAmount: number) {
    return this.dataSource.transaction(async (manager) => {
      await this.lockLease(leaseId, manager);
      const charge = await manager
        .getRepository(LeaseCharge)
        .findOneBy({ id, leaseId });
      if (!charge || (charge.stopDate && charge.stopDate <= businessToday()))
        throw new NotFoundException('未找到使用中的服务');
      charge.monthlyAmount = monthlyAmount;
      return manager.getRepository(LeaseCharge).save(charge);
    });
  }

  /** 临时费用直接生成独立应收，收款仍走现有账单入口。 */
  async incidental(leaseId: string, dto: CreateIncidentalFeeDto) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      const existing = await manager
        .getRepository(Bill)
        .findOneBy({ id: dto.requestId, leaseId, source: BillSource.EXTRA });
      if (existing) return existing;
      this.assertDate(lease, dto.date);
      if (!dto.name.trim()) throw new BadRequestException('请输入费用名称');
      return (
        await this.extraBills.create(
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
        )
      ).bill;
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
      await this.payments.recordBillPayment(
        bill.id,
        operatorId,
        {
          amount: record.amount,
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
        await repo.update(charge.id, { nextMonth: month });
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
    const repo = manager.getRepository(LeaseCharge);
    const charges = await repo.findBy({ leaseId: oldLeaseId });
    const newStart = startOfDay(lease.startDate);
    for (const charge of charges) {
      if (
        charge.stopDate &&
        (charge.stopDate < charge.startDate ||
          startOfDay(charge.stopDate).isBefore(newStart))
      )
        continue;
      await repo.update(charge.id, {
        leaseId: newLeaseId,
        nextMonth: Math.max(
          0,
          rentalMonthIndex(lease.startDate, charge.startDate),
        ),
      });
    }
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

  private assertServiceDate(lease: Lease, date: string) {
    const day = startOfDay(date);
    if (
      day.isBefore(startOfDay(lease.startDate)) ||
      (lease.status !== LeaseStatus.EXPIRED &&
        lease.endDate &&
        day.isAfter(startOfDay(lease.endDate)))
    )
      throw new BadRequestException('服务日期须在租期内');
  }

  private assertDate(lease: Lease, date: string) {
    if (
      startOfDay(date).isBefore(startOfDay(lease.startDate)) ||
      startOfDay(date).isAfter(startOfDay(businessDateStart()))
    )
      throw new BadRequestException('费用日期须在起租日至今天之间');
  }
}
