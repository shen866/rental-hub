import { useQuery } from '@tanstack/react-query';
import {
  billsControllerStatements,
  getBillsControllerStatementsQueryKey,
  type BillStatementDto,
  type BillsControllerStatementsParams,
} from '@rental-hub/api-client';

/** 读取筛选范围内所有账单，以完整待收额和账单列表办理业务。 */
async function loadStatements(
  filters: BillsControllerStatementsParams,
  signal: AbortSignal,
) {
  const bills = new Map<string, BillStatementDto>();
  const pageSize = 100;
  for (let page = 1; ; page++) {
    const { data } = await billsControllerStatements(
      { ...filters, page, pageSize },
      { signal },
    );
    for (const bill of data.items) bills.set(bill.id, bill);
    if (!data.items.length || page * pageSize >= data.total) break;
  }
  return [...bills.values()];
}

/** 按租约或月份缓存完整的账单列表。 */
export default function useBillStatements(
  filters: BillsControllerStatementsParams,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...getBillsControllerStatementsQueryKey(filters), 'all-pages'],
    queryFn: ({ signal }) => loadStatements(filters, signal),
    enabled,
  });
}
