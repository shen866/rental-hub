import { Any, EntityManager, In, IsNull, Not } from 'typeorm';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';

export function operatingExpenses(
  manager: Pick<EntityManager, 'getRepository'>,
  ids: string[],
) {
  return manager.getRepository(Expense).find({
    where: [
      {
        status: Not(ExpenseStatus.VOID),
        source: In([ExpenseSource.CONTRACT, ExpenseSource.MANUAL]),
        masterLease: { apartmentId: Any(ids) },
      },
      {
        status: Not(ExpenseStatus.VOID),
        source: ExpenseSource.MANUAL,
        apartmentId: Any(ids),
      },
    ],
    relations: { items: true },
  });
}

export function expensesForExport(
  manager: EntityManager,
  ids: string[],
  apartments: string[],
) {
  return manager.find(Expense, {
    where: [
      {
        masterLeaseId: In(ids),
        status: In([ExpenseStatus.UNPAID, ExpenseStatus.PAID]),
      },
      {
        apartmentId: In(apartments),
        masterLeaseId: IsNull(),
        source: ExpenseSource.MANUAL,
        status: In([ExpenseStatus.UNPAID, ExpenseStatus.PAID]),
      },
    ],
    relations: { items: true },
    order: { id: 'ASC' },
  });
}
