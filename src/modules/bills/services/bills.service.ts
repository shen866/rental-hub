import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { Payment } from '../entities/payment.entity';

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

  /** 账单列表（可按状态过滤，含租约房间、条目、收款） */
  list(orgId: string, status?: BillStatus) {
    return this.bills().find({
      where: { organizationId: orgId, ...(status ? { status } : {}) },
      relations: { lease: { room: true }, items: true, payments: true },
      order: { dueDate: 'ASC' },
    });
  }

  /** 账单详情 */
  async getById(orgId: string, id: string) {
    const bill = await this.bills().findOne({
      where: { id, organizationId: orgId },
      relations: { lease: { room: true }, items: true, payments: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    return bill;
  }

  /** 作废账单：条目清零、状态置 VOID，联动删除未支付的押金记录 */
  async void(orgId: string, id: string) {
    const bill = await this.bills().findOne({
      where: { id, organizationId: orgId },
    });
    if (!bill) throw new NotFoundException('账单不存在');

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

  /** 删除账单及其收款记录：仅允许零额的已结清/已作废账单 */
  async remove(orgId: string, id: string) {
    const bill = await this.bills().findOne({
      where: { id, organizationId: orgId },
    });
    if (!bill) throw new NotFoundException('账单不存在');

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
