import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import { firstServiceMonthAmount } from '../utils/service-charge';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { DepositService, KeyDepositsService } from '../../leases';
import { LeaseCharge } from '../entities/lease-charge.entity';
import { Bill, BillSource } from '../entities/bill.entity';
import { BillCategory } from '../entities/bill-item.entity';
import { PaymentMethod } from '../entities/payment-method.enum';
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

  /** 统一锁定租约，阻止与退租和并发收费交错。 */
  private async lockLease(
    leaseId: string,
    manager: EntityManager,
    allowTerminating = false,
  ) {
    const lease = await manager
      .getRepository(Lease)
      .findOne({ where: { id: leaseId }, lock: { mode: 'pessimistic_write' } });
    if (!lease) throw new NotFoundException('租约不存在');
    if (
      ![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED, LeaseStatus.RENEWING].includes(
        lease.status,
      ) &&
      !(allowTerminating && lease.status === LeaseStatus.TERMINATING)
    )
      throw new BadRequestException('仅未办理退租的生效租约可以操作费用');
    return manager.getRepository(Lease).findOneOrFail({
      where: { id: leaseId },
      relations: { room: { apartment: true } },
    });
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

  /** 开通周期服务，立即补收本月剩余天数，往后随租金账期收整月。 */
  async create(leaseId: string, dto: CreateLeaseChargeDto) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      if (lease.rentCycle !== RentCycle.MONTHLY)
        throw new BadRequestException('周期服务目前只支持月付租约');
      if (!dto.name.trim()) throw new BadRequestException('请输入费用名称');
      this.assertDate(lease, dto.startDate);
      const charge = await manager.getRepository(LeaseCharge).save({
        leaseId,
        name: dto.name.trim(),
        monthlyAmount: dto.monthlyAmount,
        startDate: dto.startDate,
        stopDate: null,
        nextMonth: rentalMonthIndex(lease.startDate, dto.startDate),
        note: dto.note?.trim() ?? null,
      });
      await this.generate(lease, manager, businessDateStart());
      return charge;
    });
  }

  /** 停用当月收整月，已收费用不退；停止以后的自动出账。 */
  async stop(leaseId: string, id: string, date: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      this.assertDate(lease, date);
      const charge = await manager
        .getRepository(LeaseCharge)
        .findOneBy({ id, leaseId });
      if (!charge || charge.stopDate)
        throw new BadRequestException('服务不存在或已停用');
      if (startOfDay(date).isBefore(startOfDay(charge.startDate)))
        throw new BadRequestException('停用日不能早于开通日');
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
        .findOneBy({ id, leaseId, stopDate: IsNull() });
      if (!charge) throw new NotFoundException('未找到使用中的服务');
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
          dto.name.trim(),
          [
            {
              category: BillCategory.FEE,
              name: dto.name.trim(),
              amount: dto.amount,
              periodStart: startOfDay(dto.date).toDate(),
              periodEnd: startOfDay(dto.date).toDate(),
              note: dto.note?.trim(),
            },
          ],
          manager,
          BillSource.EXTRA,
          dto.requestId,
        )
      ).bill;
    });
  }

  /** 发放直接填写数量和实收押金，零金额仅保留钥匙记录。 */
  async issue(leaseId: string, dto: IssueKeysDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockLease(leaseId, manager);
      this.assertCash(dto.method);
      const record = await this.keys.issue(leaseId, dto, operatorId, manager);
      if (record.billId || record.amount === 0) return record;
      const date = businessDateStart();
      const { bill, items } = await this.extraBills.create(
        lease,
        '发放钥匙收押金',
        [
          {
            category: BillCategory.DEPOSIT,
            name: '钥匙押金',
            amount: record.amount,
            periodStart: date,
            periodEnd: date,
          },
        ],
        manager,
        BillSource.DEPOSIT,
      );
      await this.deposits.linkToBill(
        record.depositId!,
        { billId: bill.id, itemId: items[0].id },
        manager,
      );
      await this.payments.recordBillPayment(
        bill.id,
        operatorId,
        {
          amount: record.amount,
          method: dto.method ?? PaymentMethod.OTHER,
          note: `发放钥匙 ${record.quantity} 把`,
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
      await this.lockLease(leaseId, manager, true);
      this.assertCash(dto.method);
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
        '退还钥匙退押金',
        [
          {
            category: BillCategory.DEPOSIT,
            name: '退还钥匙押金',
            amount: -record.amount,
            periodStart: date,
            periodEnd: date,
          },
        ],
        manager,
        BillSource.EXTRA,
      );
      await this.payments.recordRefund(
        bill.id,
        operatorId,
        { amount: record.amount, method: dto.method ?? PaymentMethod.OTHER },
        manager,
      );
      await this.keys.linkBill(record.id, bill.id, manager);
      return { ...record, billId: bill.id };
    });
  }

  /** 在租约锁内推进服务账期，游标和账单同事务提交以保证幂等。 */
  async generate(lease: Lease, manager: EntityManager, horizon: Date) {
    const repo = manager.getRepository(LeaseCharge);
    const charges = await repo.find({
      where: { leaseId: lease.id },
      order: { id: 'ASC' },
    });
    const billIds: string[] = [];
    for (const charge of charges) {
      const stop = charge.stopDate ? startOfDay(charge.stopDate) : null;
      let month = charge.nextMonth;
      let processed = 0;
      while (processed < BILLING_CATCH_UP_LIMIT) {
        const start = rentMonthStart(lease.startDate, month);
        const next = rentMonthStart(lease.startDate, month + 1);
        if (
          start.isAfter(startOfDay(horizon)) ||
          (stop && start.isAfter(stop)) ||
          (![LeaseStatus.EXPIRED, LeaseStatus.TERMINATING].includes(
            lease.status,
          ) &&
            lease.endDate &&
            start.isAfter(startOfDay(lease.endDate)))
        )
          break;
        const first =
          rentalMonthIndex(lease.startDate, charge.startDate) === month;
        const from = first ? startOfDay(charge.startDate) : start;
        const amount = first
          ? firstServiceMonthAmount(
              charge.monthlyAmount,
              lease.startDate,
              charge.startDate,
            )
          : charge.monthlyAmount;
        const bill = await this.extraBills.recurring(
          lease,
          `${charge.name} ${from.format('YYYY-MM-DD')}～${next.subtract(1, 'day').format('YYYY-MM-DD')}`,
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
    const charges = await manager
      .getRepository(LeaseCharge)
      .findBy({ leaseId: oldLeaseId, stopDate: IsNull() });
    for (const charge of charges)
      await manager.getRepository(LeaseCharge).update(charge.id, {
        leaseId: newLeaseId,
        nextMonth: 0,
      });
    await this.generate(lease, manager, startOfDay(lease.startDate).toDate());
  }

  private assertCash(method?: PaymentMethod) {
    if (method === PaymentMethod.DEPOSIT_DEDUCT)
      throw new BadRequestException('钥匙押金收退请选择实际收付方式');
  }

  private assertDate(lease: Lease, date: string) {
    if (
      startOfDay(date).isBefore(startOfDay(lease.startDate)) ||
      startOfDay(date).isAfter(startOfDay(businessDateStart()))
    )
      throw new BadRequestException('费用日期须在起租日至今天之间');
  }
}
