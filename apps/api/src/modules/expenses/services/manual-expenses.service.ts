import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import {
  ManualExpenseDto,
  AdjustManualExpenseDto,
} from '../dto/manual-expense.dto';
import { ExpensePaymentsService } from './expense-payments.service';

@Injectable()
export class ManualExpensesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly expensePayments: ExpensePaymentsService,
  ) {}

  /** 公寓必填，合同可选；已终止合同也可登记实际发生的清退损失。 */
  private async validate(manager: EntityManager, input: ManualExpenseDto) {
    if (!input.expenseCategory.trim())
      throw new BadRequestException('支出分类必填');
    if (
      !(await manager
        .getRepository(Apartment)
        .existsBy({ id: input.apartmentId }))
    )
      throw new BadRequestException('公寓不存在');
    if (
      input.masterLeaseId &&
      !(await manager
        .getRepository(MasterLease)
        .existsBy({ id: input.masterLeaseId, apartmentId: input.apartmentId }))
    )
      throw new BadRequestException('拿房合同不属于所选公寓');
  }

  private values(input: ManualExpenseDto) {
    return {
      source: ExpenseSource.MANUAL,
      apartmentId: input.apartmentId,
      masterLeaseId: input.masterLeaseId ?? null,
      payee: input.payee?.trim() || null,
      expenseCategory: input.expenseCategory.trim(),
      expenseType: input.expenseType ?? null,
      occurredDate: new Date(input.occurredDate),
      billingDate: new Date(input.occurredDate),
      periodStart: new Date(input.occurredDate),
      dueDate: new Date(input.dueDate ?? input.occurredDate),
      totalAmount: input.amount,
      voucher: input.voucher ?? null,
      note: input.note ?? null,
    };
  }

  private item(expenseId: string, input: ManualExpenseDto) {
    const expenseCategory = input.expenseCategory.trim();
    return {
      expenseId,
      category:
        expenseCategory === '房东水电'
          ? ExpenseCategory.UTILITY
          : ExpenseCategory.OTHER,
      name: expenseCategory,
      amount: input.amount,
      periodStart: new Date(input.occurredDate),
      periodEnd: new Date(input.occurredDate),
    };
  }

  /** 创建未付款应付，供工单等事务在完工时确认成本。 */
  async createUnpaid(
    input: ManualExpenseDto,
    operatorId: string,
    manager: EntityManager,
  ) {
    await this.validate(manager, input);
    const expense = await manager.getRepository(Expense).save({
      ...this.values(input),
      status: ExpenseStatus.UNPAID,
      paidAmount: 0,
      recordedById: operatorId,
    });
    await manager.getRepository(ExpenseItem).save(this.item(expense.id, input));
    return expense;
  }

  /** 创建切换日未结应付，历史已核销金额只作快照，不虚构付款流水。 */
  async createOpeningPayable(
    input: {
      masterLeaseId: string;
      apartmentId: string;
      billType: string;
      period: Date;
      dueDate: Date;
      amount: number;
      settledAmount: number;
      operatorId: string;
    },
    manager: EntityManager,
  ) {
    const expense = await manager.getRepository(Expense).save({
      masterLeaseId: input.masterLeaseId,
      apartmentId: input.apartmentId,
      source: ExpenseSource.CONTRACT,
      billKind:
        input.billType === '租金'
          ? ExpenseBillKind.RENT
          : ExpenseBillKind.UTILITY,
      billingDate: input.period,
      periodStart: input.period,
      dueDate: input.dueDate,
      status:
        input.settledAmount === input.amount
          ? ExpenseStatus.PAID
          : ExpenseStatus.UNPAID,
      totalAmount: input.amount,
      paidAmount: input.settledAmount,
      openingPaidAmount: input.settledAmount,
      recordedById: input.operatorId,
      note: '历史未结应付，已核销金额非当日现金流水',
    });
    await manager.getRepository(ExpenseItem).save({
      expenseId: expense.id,
      category:
        input.billType === '租金'
          ? ExpenseCategory.RENT
          : ExpenseCategory.UTILITY,
      name: input.billType,
      amount: input.amount,
      periodStart: input.period,
      periodEnd: input.period,
    });
    return expense;
  }

  /**
   * 登记手工支出，可选择稍后付款或按发生日期同步登记付款。
   */
  async create(input: ManualExpenseDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      const expense = await this.createUnpaid(input, operatorId, manager);
      if (input.paid !== false)
        await this.expensePayments.recordExpensePayment(
          expense.id,
          operatorId,
          {
            amount: input.amount,
            method: input.method ?? PaymentMethod.OTHER,
            paidAt: new Date(input.occurredDate),
          },
          manager,
        );
      const paid = await manager
        .getRepository(Expense)
        .findOne({ where: { id: expense.id } });
      await manager.getRepository(ExpenseAudit).save({
        expenseId: expense.id,
        operatorId,
        action: 'CREATE',
        reason: '登记手工经营支出',
        before: {},
        after: { ...(paid ?? expense) },
      });
      return paid ?? expense;
    });
  }

  /** 已付款的调整保留原条目与版本，金额不能小于净付款；错误付款先冲正。 */
  async adjust(id: string, input: AdjustManualExpenseDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      const expense = await manager
        .getRepository(Expense)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!expense) throw new NotFoundException('支出不存在');
      if (
        expense.source !== ExpenseSource.MANUAL ||
        expense.status === ExpenseStatus.VOID
      )
        throw new BadRequestException('仅未作废的手工支出可调整');
      if (expense.revision !== input.revision)
        throw new ConflictException('支出已变化，请刷新后重新填写');
      if (!input.reason.trim()) throw new BadRequestException('请填写调整原因');
      if (input.amount < expense.paidAmount)
        throw new BadRequestException(
          '调整后金额不能低于已付，请先核实并冲正错误付款',
        );
      await this.validate(manager, input);
      const before = {
        ...expense,
        items: await manager
          .getRepository(ExpenseItem)
          .findBy({ expenseId: id }),
      };
      const after = {
        ...expense,
        ...this.values(input),
        revision: expense.revision + 1,
        status:
          input.amount === expense.paidAmount
            ? ExpenseStatus.PAID
            : ExpenseStatus.UNPAID,
      };
      await manager.getRepository(ExpenseItem).softDelete({ expenseId: id });
      await manager.getRepository(ExpenseItem).save(this.item(id, input));
      await manager.getRepository(Expense).save(after);
      await manager.getRepository(ExpenseAudit).save({
        expenseId: id,
        operatorId,
        action: 'ADJUSTMENT',
        reason: input.reason.trim(),
        before,
        after,
      });
      return after;
    });
  }

  history(expenseId: string) {
    return this.dataSource
      .getRepository(ExpenseAudit)
      .find({ where: { expenseId }, order: { createdAt: 'DESC' } });
  }
}
