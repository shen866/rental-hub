import { billsControllerStatements } from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice } from '../../components/business';
import { ListRow, Pager, LoadingState, Empty } from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import Collection from '../bills/Collection';

/** 保留整单收款和原请求的恢复机制。 */
export function LeaseCollection({
  id,
  apartmentId,
  apartmentName,
  tenantName,
  roomNo,
  done,
}: {
  id: string;
  apartmentId: string;
  apartmentName: string;
  tenantName: string;
  roomNo: string;
  done: () => void;
}) {
  const [page, set] = useState(1);
  const [selected, select] = useState('');
  const query = useRead(apartmentId, ['lease-statements', id, page], (r) =>
    billsControllerStatements(
      { leaseId: id, view: 'COLLECTIBLE', page, pageSize: 20 },
      r,
    ),
  );
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <LoadingState>正在读取待收账单…</LoadingState>;
  const { items, total } = query.data;
  if (!total) return <Empty>暂无待收账单</Empty>;
  const item =
    items.find((i) => i.id === selected) ??
    (total === 1 ? items[0] : undefined);
  if (item)
    return (
      <Collection
        done={done}
        row={{ ...item, apartmentId, apartmentName, tenantName, roomNo }}
      />
    );
  return (
    <>
      {items.map((i) => (
        <ListRow
          key={i.id}
          title={i.ref}
          description={i.dueDate}
          tail={'待收 ' + money(i.collectibleAmount)}
          onClick={() => select(i.id)}
        />
      ))}
      <Pager page={page} total={total} onPageChange={set} />
    </>
  );
}
