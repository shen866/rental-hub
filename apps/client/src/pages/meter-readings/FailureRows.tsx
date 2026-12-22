import {
  billsControllerRetryFailure,
  type BillingAttempt,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { Notice, OperatingAction } from '../../components/business';
import { Card } from '../../components/ui';
import { Failure } from './Failure';

/** 失败目标仍按原租约重试。 */
export function FailureRows({
  id,
  rows,
}: {
  id: string;
  rows: BillingAttempt[];
}) {
  const { can } = useScope();
  return rows.length ? (
    rows.map((a) => (
      <Card as="div" key={a.id}>
        <Failure id={id} lease={a.targetId} />
        出账截至日 {a.throughDate} · {a.error}
        {can(id, 'bill:manage') && (
          <OperatingAction
            inline
            id={id}
            title="重试出账"
            run={(_, r) => billsControllerRetryFailure(a.id, r)}
          />
        )}
      </Card>
    ))
  ) : (
    <Notice message="暂无异常" />
  );
}
