import {
  billsControllerStatements,
  type StatementRowDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { Notice } from '../../components/business';
import {
  Button,
  DrawerFooter,
  ListRow,
  Pager,
  LoadingState,
  Empty,
} from '@rental-hub/ui';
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
  const [selected, select] = useState<Omit<StatementRowDto, 'status'>[]>([]);
  const [confirm, proceed] = useState(false);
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
  const rows = items.map((item) => ({
    ...item,
    apartmentId,
    apartmentName,
    tenantName,
    roomNo,
  }));
  if (confirm || total === 1)
    return (
      <Collection
        done={done}
        row={selected[0] ?? rows[0]}
        priorities={total === 1 && !confirm ? undefined : selected}
      />
    );
  return (
    <>
      <p>按点选顺序优先收款，再点取消。不选则按账期分摊。</p>
      {rows.map((i) => {
        const index = selected.findIndex((item) => item.id === i.id);
        return (
          <ListRow
            key={i.id}
            title={(index < 0 ? '' : '第' + (index + 1) + '项 · ') + i.ref}
            description={i.dueDate}
            tail={'待收 ' + money(i.collectibleAmount)}
            onClick={() =>
              select(
                index < 0
                  ? [...selected, i]
                  : selected.filter((item) => item.id !== i.id),
              )
            }
          />
        );
      })}
      <DrawerFooter>
        <Button onClick={() => proceed(true)}>
          {selected.length
            ? '优先收取所选 ' + selected.length + ' 单'
            : '按账期收款'}
        </Button>
      </DrawerFooter>
      <Pager page={page} total={total} onPageChange={set} />
    </>
  );
}
