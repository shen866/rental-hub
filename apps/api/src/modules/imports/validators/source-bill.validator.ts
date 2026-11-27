import type { EntityManager } from 'typeorm';
import type { ImportRowError } from '../types/history-row.type';
import type { OpeningBillImportRow } from '../types/operation-import-row.type';

/** 对照来源单据和已完成批次核对标识，整批提交时在迁移事务锁内再次校验。 */
export async function checkSourceBillIds(
  manager: EntityManager,
  rows: OpeningBillImportRow[],
): Promise<ImportRowError[]> {
  const ids = rows.flatMap((row) =>
    row.sourceBillId ? [row.sourceBillId] : [],
  );
  if (!ids.length) return [];
  const existing = await manager.query<{ id: string }[]>(
    `
    SELECT 'bill-' || id AS id FROM bills WHERE 'bill-' || id = ANY($1)
    UNION SELECT 'expense-' || id FROM expenses WHERE 'expense-' || id = ANY($1)
    UNION SELECT item->>'sourceBillId' FROM import_batches
      CROSS JOIN LATERAL jsonb_array_elements(rows->'openingBills') item
      WHERE status = 'COMPLETED' AND item->>'sourceBillId' = ANY($1)
  `,
    [ids],
  );
  const seen = new Set(existing.map((row) => row.id));
  const errors: ImportRowError[] = [];
  for (const row of rows) {
    if (!row.sourceBillId) continue;
    if (seen.has(row.sourceBillId))
      errors.push({
        rowNumber: row.rowNumber,
        sheet: 'openingBills',
        field: 'sourceBillId',
        message: '来源账单已存在或在本批次重复',
      });
    seen.add(row.sourceBillId);
  }
  return errors;
}
