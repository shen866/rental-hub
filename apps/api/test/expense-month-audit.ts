import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const expenseMonthAuditSql = readFileSync(
  join(__dirname, '../scripts/check-expense-months.sql'),
  'utf8',
);
