import { sniffFileContentType } from '../../../common/utils/file-signature';
import {
  openingBillChoices,
  payableItemLabels,
} from '../../../shared/opening-bill-categories';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { requestRecordId } from '../../../shared/database/request-record';
import { DataSource, EntityManager } from 'typeorm';
import { ManagementHandover } from '../../master-leases/entities/management-handover.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import {
  Apartment,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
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
  ManualExpenseType,
  AdjustManualExpenseDto,
} from '../dto/manual-expense.dto';
import { ExpensePaymentsService } from './expense-payments.service';

@Injectable()
export class ManualExpensesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly expensePayments: ExpensePaymentsService,
  ) {}

  /** 创建未付款应付，供工单等事务在完工时确认成本。 */
  async createUnpaid(
    input: ManualExpenseDto,
    operatorId: string,
    manager: EntityManager,
    {
      sourceWorkOrderId,
      recordId,
    }: { sourceWorkOrderId?: string; recordId?: string } = {},
  ) {
    await this.validate(manager, input);
    const expense = await manager.getRepository(Expense).save({
      ...this.values(input),
      ...(recordId && { id: recordId }),
      ...(sourceWorkOrderId ? { sourceWorkOrderId } : {}),
      masterLeaseId: null,
      status: ExpenseStatus.UNPAID,
      paidAmount: 0,
      recordedById: operatorId,
    });
    await manager.getRepository(ExpenseItem).save(this.item(expense.id, input));
    return expense;
  }

  /** 按本页工单批量读取应付。 */
  async workOrderExpenses(ids: string[], manager = this.dataSource.manager) {
    if (!ids.length) return new Map<string, string>();
    const rows = await manager.query<
      Array<{ workOrderId: string; expenseId: string }>
    >(
      'SELECT "sourceWorkOrderId" AS "workOrderId", id AS "expenseId" FROM expenses WHERE "sourceWorkOrderId"=ANY($1::uuid[])',
      [ids],
    );
    return new Map(rows.map((row) => [row.workOrderId, row.expenseId]));
  }

  /** 接受工单时调用方持有工单锁，生成应付和绑定来源共用该事务。 */
  async recordWorkOrderExpense(
    manager: EntityManager,
    workOrderId: string,
    input: ManualExpenseDto,
    operatorId: string,
  ) {
    const existing = (await this.workOrderExpenses([workOrderId], manager)).get(
      workOrderId,
    );
    if (existing) return existing;
    const expense = await this.createUnpaid(input, operatorId, manager, {
      sourceWorkOrderId: workOrderId,
    });
    return expense.id;
  }

  /** 创建切换日未结应付，历史已核销金额只作快照，不虚构付款流水。 */
  async createOpeningPayable(
    input: {
      masterLeaseId: string | null;
      sourceBillId?: string;
      apartmentId: string;
      billType: string;
      name?: string;
      period: Date;
      dueDate: Date;
      amount: number;
      settledAmount: number;
      operatorId: string;
    },
    manager: EntityManager,
  ) {
    if (!openingBillChoices.应付.includes(input.billType))
      throw new BadRequestException('请选择有效的应付费用类型');
    const category =
      Object.values(ExpenseCategory).find(
        (key) => payableItemLabels[key] === input.billType,
      ) ?? ExpenseCategory.OTHER;
    const manual = !input.masterLeaseId || category === ExpenseCategory.OTHER;
    const name = input.name ?? input.billType;
    const expense = await manager.getRepository(Expense).save({
      masterLeaseId: input.masterLeaseId,
      openingSourceId: input.sourceBillId,
      apartmentId: input.masterLeaseId ? null : input.apartmentId,
      source: manual
        ? ExpenseSource.MANUAL
        : category === ExpenseCategory.DEPOSIT
          ? ExpenseSource.DEPOSIT
          : ExpenseSource.CONTRACT,
      billKind: manual
        ? null
        : category === ExpenseCategory.RENT
          ? ExpenseBillKind.RENT
          : category === ExpenseCategory.UTILITY
            ? ExpenseBillKind.UTILITY
            : null,
      expenseType: manual ? input.billType : null,
      expenseCategory: manual ? name : null,
      occurredDate: manual ? input.period : null,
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
      note: '历史应付，迁入前已付金额按原台账登记',
    });
    await manager.getRepository(ExpenseItem).save({
      expenseId: expense.id,
      category,
      name,
      amount: input.amount,
      periodStart: input.period,
      periodEnd: input.period,
    });
    return expense;
  }

  async voucher(id: string) {
    const data = await this.dataSource.getRepository(Expense).findOne({
      where: { id },
      select: { voucherName: true, voucherData: true },
    });
    if (!data?.voucherData) throw new NotFoundException('凭证不存在');
    return data;
  }
  /**
   * 登记手工支出，可选择稍后付款或按发生日期同步登记付款。
   */
  async create(
    input: ManualExpenseDto,
    operatorId: string,
    file?: Express.Multer.File,
  ) {
    if (
      file &&
      (!file.mimetype.startsWith('image/') ||
        sniffFileContentType(file.buffer) !== file.mimetype)
    )
      throw new BadRequestException('请选择有效的 PNG、JPEG 或 WebP 图片');
    const voucherName = file ? '支出凭证.' + file.mimetype.split('/')[1] : null;
    if (input.paid !== false && !input.method)
      throw new BadRequestException('请选择实际付款方式');
    return this.dataSource.transaction(async (manager) => {
      const recordId = input.requestId
        ? await requestRecordId(manager, 'expenses', input.requestId)
        : undefined;
      if (recordId) {
        const existing = await manager.findOneBy(Expense, { id: recordId });
        if (existing) {
          const audit = await manager.findOneByOrFail(ExpenseAudit, {
            expenseId: recordId,
            action: 'CREATE',
          });
          this.assertReplay(audit, input, operatorId);
          if (
            existing.voucherName !== voucherName ||
            (file &&
              !(
                await manager.findOne(Expense, {
                  where: { id: recordId },
                  select: { voucherData: true },
                })
              )?.voucherData?.equals(file.buffer))
          )
            throw new ConflictException('同一请求编号不能更换凭证');
          return existing;
        }
      }
      const expense = await this.createUnpaid(input, operatorId, manager, {
        recordId,
      });
      if (file)
        await manager.update(Expense, expense.id, {
          voucherName,
          voucherData: file.buffer,
        });
      if (input.paid !== false)
        await this.expensePayments.recordExpensePayment(
          expense.id,
          operatorId,
          {
            amount: input.amount,
            method: input.method!,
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
        after: {
          ...(paid ?? expense),
          paymentMethod: input.paid === false ? null : input.method,
        },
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
      if (
        expense.utilityContractId &&
        (expense.paidAmount > 0 ||
          input.expenseType !== ManualExpenseType.UTILITY ||
          input.occurredDate.slice(0, 7) !== expense.utilityMonth)
      )
        throw new BadRequestException(
          '总表应付仅可在未付款时按原账期调整水电费用',
        );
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
      const keepContract =
        expense.masterLeaseId &&
        (await manager.getRepository(MasterLease).existsBy({
          id: expense.masterLeaseId,
          apartmentId: input.apartmentId,
        }));
      const after = {
        ...expense,
        ...this.values(input),
        // 历史关联用于合同结算；支出改归其他公寓时解除原关联。
        masterLeaseId: keepContract ? expense.masterLeaseId : null,
        apartmentId: keepContract ? null : input.apartmentId,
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
      return { ...after, apartmentId: input.apartmentId };
    });
  }

  history(expenseId: string) {
    return this.dataSource
      .getRepository(ExpenseAudit)
      .find({ where: { expenseId }, order: { createdAt: 'DESC' } });
  }

  /** 使用创建快照核对重试，后续调整或冲正不能改变第一次登记的含义。 */
  private assertReplay(
    audit: ExpenseAudit,
    input: ManualExpenseDto,
    operatorId: string,
  ) {
    const expected = {
      ...this.values(input),
      paymentMethod: input.paid === false ? null : input.method,
    };
    const matches = Object.entries(expected).every(([key, value]) => {
      const original = audit.after[key];
      return value instanceof Date
        ? String(original).slice(0, 10) === value.toISOString().slice(0, 10)
        : value === original;
    });
    if (audit.operatorId !== operatorId || !matches)
      throw new ConflictException('同一请求编号不能用于不同支出');
  }

  /** 手工支出按公寓归集。 */
  private async validate(manager: EntityManager, input: ManualExpenseDto) {
    if (!input.expenseCategory.trim())
      throw new BadRequestException('支出分类必填');
    // 公寓概览是只读视图，先在底表锁住档案和经营关系。
    await manager.query('SELECT id FROM apartments WHERE id=$1 FOR SHARE', [
      input.apartmentId,
    ]);
    await manager.query(
      'SELECT "apartmentId" FROM apartment_management WHERE "apartmentId"=$1 FOR SHARE',
      [input.apartmentId],
    );
    const apartment = await manager
      .getRepository(Apartment)
      .findOneBy({ id: input.apartmentId });
    if (!apartment) throw new BadRequestException('公寓不存在');
    if (apartment.status === ApartmentStatus.CLOSED) {
      const archived = await manager
        .getRepository(ManagementHandover)
        .createQueryBuilder('archive')
        .innerJoin(
          MasterLease,
          'contract',
          'contract.id = archive.masterLeaseId',
        )
        .where('contract.apartmentId = :apartmentId', {
          apartmentId: apartment.id,
        })
        .getExists();
      if (archived)
        throw new BadRequestException('公寓已交割，不能新增经营支出');
    }
  }

  private values(input: ManualExpenseDto) {
    return {
      source: ExpenseSource.MANUAL,
      apartmentId: input.apartmentId,
      payee: input.payee?.trim() || null,
      expenseCategory: input.expenseCategory.trim(),
      expenseType: this.isUtility(input)
        ? ManualExpenseType.UTILITY
        : (input.expenseType ?? null),
      occurredDate: new Date(input.occurredDate),
      billingDate: new Date(input.occurredDate),
      periodStart: new Date(input.occurredDate),
      dueDate: new Date(input.dueDate ?? input.occurredDate),
      totalAmount: input.amount,
      voucher: input.voucher ?? null,
      note: input.note ?? null,
    };
  }

  private isUtility(input: {
    expenseType?: string | null;
    expenseCategory: string | null;
  }) {
    return (
      input.expenseType === ManualExpenseType.UTILITY ||
      (!input.expenseType &&
        ['房东水电', '水电费', '水费', '电费'].includes(
          input.expenseCategory?.trim() ?? '',
        ))
    );
  }

  private item(expenseId: string, input: ManualExpenseDto) {
    const expenseCategory = input.expenseCategory.trim();
    return {
      expenseId,
      category: this.isUtility(input)
        ? ExpenseCategory.UTILITY
        : ExpenseCategory.OTHER,
      name: expenseCategory,
      amount: input.amount,
      periodStart: new Date(input.occurredDate),
      periodEnd: new Date(input.occurredDate),
    };
  }
}
