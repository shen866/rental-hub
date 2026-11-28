import { decodeMultipartFileName } from '../../../common/utils/file-name.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import { UtilityStatementDto } from '../dto/utility-statement.dto';
import { UtilityStatement } from '../entities/utility-statement.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import { businessToday } from '../../../common/utils/date.util';

@Injectable()
export class UtilityStatementsService {
  constructor(private readonly db: DataSource) {}

  /** 账单原件、用量和应付金额同时入账，付款沿用应付核销。 */
  record(
    id: string,
    input: UtilityStatementDto,
    file: Express.Multer.File,
    operatorId: string,
  ) {
    if (!file?.size) throw new BadRequestException('请选择账单文件');
    const period = new Date(input.month + '-01T00:00:00Z');
    const today = new Date(businessToday() + 'T00:00:00Z');
    return this.db.transaction(async (manager) => {
      const lease = await manager.findOne(MasterLease, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease) throw new NotFoundException('拿房合同不存在');
      if (lease.isTerminating || lease.status === MasterLeaseStatus.TERMINATED)
        throw new BadRequestException('合同已进入退出流程');
      const previous = await manager
        .getRepository(UtilityStatement)
        .createQueryBuilder('statement')
        .innerJoinAndSelect('statement.expense', 'expense')
        .where(
          'expense.masterLeaseId = :id AND expense.periodStart = :period',
          { id, period },
        )
        .andWhere('expense.status <> :void', { void: ExpenseStatus.VOID })
        .andWhere('statement.kind = :kind AND statement.data = :data', {
          kind: input.kind,
          data: file.buffer,
        })
        .getOne();
      if (previous) {
        if (
          previous.usage !== input.usage ||
          previous.expense.totalAmount !== input.amount
        )
          throw new ConflictException('此账单原件已登记，金额或用量不同');
        return previous.expense;
      }
      const expense = await manager.save(Expense, {
        masterLeaseId: id,
        apartmentId: lease.apartmentId,
        source: ExpenseSource.CONTRACT,
        billKind: ExpenseBillKind.UTILITY,
        periodStart: period,
        billingDate: today,
        dueDate: today,
        totalAmount: input.amount,
        status: input.amount === 0 ? ExpenseStatus.PAID : ExpenseStatus.UNPAID,
        recordedById: operatorId,
      });
      await manager.save(ExpenseItem, {
        expenseId: expense.id,
        category: ExpenseCategory.UTILITY,
        name: input.kind === 'WATER' ? '水费' : '电费',
        amount: input.amount,
        periodStart: period,
        periodEnd: new Date(
          Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0),
        ),
      });
      await manager.insert(UtilityStatement, {
        expenseId: expense.id,
        kind: input.kind,
        usage: input.usage,
        filename: decodeMultipartFileName(file.originalname),
        data: file.buffer,
      });
      return expense;
    });
  }

  list(id: string) {
    return this.db.getRepository(UtilityStatement).find({
      where: { expense: { masterLeaseId: id } },
      relations: { expense: true },
      order: { expense: { periodStart: 'DESC', createdAt: 'DESC' } },
    });
  }

  async file(expenseId: string) {
    const statement = await this.db.getRepository(UtilityStatement).findOne({
      where: { expenseId },
      select: { filename: true, data: true },
    });
    if (!statement) throw new NotFoundException('账单不存在');
    return {
      filename: statement.filename,
      base64: statement.data.toString('base64'),
    };
  }
}
