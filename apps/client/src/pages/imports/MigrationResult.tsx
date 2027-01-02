import type { BatchReviewDto } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { Link } from 'react-router-dom';
import { Card } from '@rental-hub/ui';
import { getSheetRows } from './rows';

/** 回读实际落地的合同和租约编号，不从预览推断写入结果。 */
export function MigrationResult({
  batch,
  id,
}: {
  batch: BatchReviewDto;
  id: string;
}) {
  const { can } = useScope();
  const leases = getSheetRows(batch.result, 'leases'),
    contracts = getSheetRows(batch.result, 'apartments');
  return (
    <Card stack>
      <h3>迁入结果</h3>
      {contracts.map(
        (c) =>
          typeof c.masterLeaseId === 'string' && (
            <Link
              key={c.masterLeaseId}
              to={'/contracts?apt=' + id + '&item=' + c.masterLeaseId}
            >
              第 {c.rowNumber} 行 · 拿房合同 ›
            </Link>
          ),
      )}
      {leases.map(
        (l) =>
          typeof l.leaseId === 'string' &&
          typeof l.leaseRef === 'string' && (
            <Link
              key={l.leaseId}
              to={'/leases?apt=' + id + '&lease=' + l.leaseId}
            >
              第 {l.rowNumber} 行 · {l.leaseRef} ·{' '}
              {l.action === 'CREATED'
                ? '新建'
                : l.action === 'UPDATED'
                  ? '更新'
                  : '未变'}{' '}
              ›
            </Link>
          ),
      )}
      {can(id, 'apartment:view') && (
        <Link to={'/apartments?apt=' + id}>核对拿房合同与接管状态 ›</Link>
      )}
      <Link to={'/rooms?apt=' + id}>核对房态 ›</Link>
      <Link to={'/bills?apt=' + id + '&view=ALL'}>核对历史账单 ›</Link>
    </Card>
  );
}
