import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource } from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { DepositService, isImportedLeaseManaged } from '../../leases';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { Payment } from '../entities/payment.entity';

dayjs.extend(utc);

/** 逾期派生口径（T3 决策：不落库、不依赖 cron）：未结清且 dueDate 早于今天 */
const OPEN_BILL_STATUSES = [BillStatus.UNPAID, BillStatus.PENDING];

export const isBillOverdue = (
  bill: Pick<Bill, 'dueDate' | 'status' | 'paidAmount' | 'totalAmount'>,
  today: Date = new Date(),
): boolean =>
  bill.dueDate !== null &&
  OPEN_BILL_STATUSES.includes(bill.status) &&
  dayjs
    .utc(bill.dueDate)
    .startOf('day')
    .isBefore(dayjs.utc(today).startOf('day')) &&
  subMoney(bill.totalAmount, bill.paidAmount) > 0;

/** 账单逾期未收金额 */
export const billOverdueAmount = (bill: Bill): number =>
  Math.max(0, subMoney(bill.totalAmount, bill.paidAmount));

/** 账单查询与管理：列表、详情、作废、删除 */
@Injectable()
export class BillsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
  ) {}

  private bills() {
    return this.dataSource.getRepository(Bill);
  }

  /** 账单列表（可按状态过滤、仅看逾期；含租约房间/租客、条目、收款，附派生 isOverdue） */
  async list(
    status?: BillStatus,
    overdue?: boolean,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<Bill & { isOverdue: boolean }>> {
    const repo = this.bills();
    const qb = repo
      .createQueryBuilder('bill')
      .leftJoinAndSelect('bill.lease', 'lease')
      .leftJoinAndSelect('lease.room', 'room')
      .leftJoinAndSelect('lease.tenant', 'tenant')
      .leftJoinAndSelect('bill.items', 'items')
      .leftJoinAndSelect('bill.payments', 'payments')
      .andWhere(
        `(lease."importHandover" IS NULL OR lease."importHandover"->>'managementStatus' = 'MANAGED')`,
      )
      .andWhere('bill.status != :unverifiedStatus', {
        unverifiedStatus: BillStatus.UNVERIFIED,
      })
      .orderBy('bill.dueDate', 'ASC');

    if (status) {
      qb.andWhere('bill.status = :status', { status });
    }
    if (overdue === true) {
      qb.andWhere('bill.status IN (:...openStatuses)', {
        openStatuses: [BillStatus.UNPAID, BillStatus.PENDING],
      });
      qb.andWhere('bill.dueDate < :today', {
        today: dayjs.utc().startOf('day').toDate(),
      });
      qb.andWhere('(bill.totalAmount - bill.paidAmount) > 0');
    } else if (overdue === false) {
      qb.andWhere(
        '(bill.status NOT IN (:...openStatuses) OR bill.dueDate IS NULL OR bill.dueDate >= :today OR (bill.totalAmount - bill.paidAmount) <= 0)',
        {
          openStatuses: [BillStatus.UNPAID, BillStatus.PENDING],
          today: dayjs.utc().startOf('day').toDate(),
        },
      );
    }

    const p = page ?? 1;
    const ps = pageSize ?? 20;
    qb.skip((p - 1) * ps).take(ps);
    const [items, total] = await qb.getManyAndCount();
    return {
      items: items.map((bill) => ({ ...bill, isOverdue: isBillOverdue(bill) })),
      total,
    };
  }

  /** 账单详情（附派生 isOverdue） */
  async getById(id: string) {
    const bill = await this.bills().findOne({
      where: { id },
      relations: {
        lease: { room: true, tenant: true },
        items: true,
        payments: true,
      },
    });
    if (!bill || bill.status === BillStatus.UNVERIFIED)
      throw new NotFoundException('账单不存在');
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new NotFoundException('账单不存在');
    return { ...bill, isOverdue: isBillOverdue(bill) };
  }

  /**
   * 逾期汇总（F-13 / B-4）：逾期单数 + 逾期金额合计，
   * 支持按租客、按公寓维度分组（均返回，前端按需取用）。
   */
  async overdueSummary(): Promise<{
    totalCount: number;
    totalAmount: number;
    byTenant: Array<{
      tenantId: string;
      tenantName: string | null;
      count: number;
      amount: number;
    }>;
    byApartment: Array<{
      apartmentId: string;
      apartmentName: string | null;
      count: number;
      amount: number;
    }>;
  }> {
    const bills = await this.bills().find({
      relations: { lease: { room: { apartment: true }, tenant: true } },
    });
    const overdueBills = bills.filter(
      (bill) =>
        isImportedLeaseManaged(bill.lease?.importHandover) &&
        isBillOverdue(bill),
    );

    const tenantMap = new Map<
      string,
      { tenantName: string | null; count: number; amount: number }
    >();
    const apartmentMap = new Map<
      string,
      { apartmentName: string | null; count: number; amount: number }
    >();
    let totalCount = 0;
    let totalAmount = 0;
    for (const bill of overdueBills) {
      const amount = billOverdueAmount(bill);
      totalCount += 1;
      totalAmount = addMoney(totalAmount, amount);

      const tenant = bill.lease?.tenant;
      const tenantKey = bill.lease?.tenantId ?? 'unknown';
      const tenantEntry = tenantMap.get(tenantKey) ?? {
        tenantName: tenant?.name ?? null,
        count: 0,
        amount: 0,
      };
      tenantEntry.count += 1;
      tenantEntry.amount = addMoney(tenantEntry.amount, amount);
      tenantMap.set(tenantKey, tenantEntry);

      const apartment = bill.lease?.room?.apartment;
      const apartmentKey = bill.lease?.room?.apartmentId ?? 'unknown';
      const apartmentEntry = apartmentMap.get(apartmentKey) ?? {
        apartmentName: apartment?.name ?? null,
        count: 0,
        amount: 0,
      };
      apartmentEntry.count += 1;
      apartmentEntry.amount = addMoney(apartmentEntry.amount, amount);
      apartmentMap.set(apartmentKey, apartmentEntry);
    }

    return {
      totalCount,
      totalAmount,
      byTenant: [...tenantMap.entries()].map(([tenantId, entry]) => ({
        tenantId,
        ...entry,
      })),
      byApartment: [...apartmentMap.entries()].map(([apartmentId, entry]) => ({
        apartmentId,
        ...entry,
      })),
    };
  }

  /** 作废账单：条目清零、状态置 VOID，联动删除未支付的押金记录 */
  async void(id: string) {
    const bill = await this.bills().findOne({
      where: { id },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new BadRequestException('该账单仍在导入模块中，请先完成接管检查');

    // 零金额的已结清账单（如无应收自动结清）允许作废
    const isZeroAmountPaid =
      bill.status === BillStatus.PAID &&
      bill.totalAmount === 0 &&
      bill.paidAmount === 0;
    if (
      !isZeroAmountPaid &&
      bill.status !== BillStatus.UNPAID &&
      bill.status !== BillStatus.PENDING
    ) {
      throw new BadRequestException('当前账单状态不允许此操作');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(BillItem)
        .update({ billId: id }, { amount: 0 });
      await manager.getRepository(Bill).update(id, {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
      const deposit = await this.depositService.findByBillId(id, manager);
      if (deposit && deposit.status === DepositStatus.UNPAID) {
        await this.depositService.remove(deposit.id, manager);
      }
    });

    return this.bills().findOne({ where: { id }, relations: { items: true } });
  }

  /** 核销账单：确认收不回的尾账转 WRITTEN_OFF（保留应收事实与追缴历史，仅不再计入未收） */
  async writeOff(id: string, note: string) {
    const bill = await this.bills().findOne({
      where: { id },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new BadRequestException('该账单仍在导入模块中，请先完成接管检查');
    if (
      bill.status !== BillStatus.UNPAID &&
      bill.status !== BillStatus.PENDING
    ) {
      throw new BadRequestException('仅未结清账单可以核销');
    }
    if (subMoney(bill.totalAmount, bill.paidAmount) <= 0) {
      throw new BadRequestException('账单已无未收余额，无需核销');
    }
    await this.bills().update(id, {
      status: BillStatus.WRITTEN_OFF,
      note: `核销：${note}`,
    });
    return this.bills().findOne({ where: { id } });
  }

  /** 删除账单及其收款记录：仅允许零额的已结清/已作废账单 */
  async remove(id: string) {
    const bill = await this.bills().findOne({
      where: { id },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new BadRequestException('该账单仍在导入模块中，请先完成接管检查');

    const isZeroAmountDeletable =
      (bill.status === BillStatus.PAID || bill.status === BillStatus.VOID) &&
      bill.totalAmount === 0;
    if (!isZeroAmountDeletable) {
      throw new BadRequestException(
        `当前账单状态不允许删除（状态：${bill.status}，金额：${bill.totalAmount}，已付：${bill.paidAmount}）`,
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(Payment).delete({ billId: id });
      await manager.getRepository(Bill).delete(id);
    });
  }
}
