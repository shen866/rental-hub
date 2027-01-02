import { ledgerControllerEvidence } from '@rental-hub/api-client';
import { Card, LoadingState } from '@rental-hub/ui';
import { useRead } from '../../auth/useRead';
import { Notice } from '../../components/business';
import { SharedCopy } from '../expenses/SharedCopy';
export function Evidence({
  id,
  item,
  kind,
}: {
  id: string;
  item: string;
  kind: string;
}) {
  const query = useRead(id, ['evidence', kind, item], (r) =>
    ledgerControllerEvidence(kind, item, r),
  );
  if (query.error) return <Notice error={query.error} />;
  if (!query.data || query.isFetching)
    return <LoadingState>正在核对依据…</LoadingState>;
  return (
    <>
      <Card stack>
        <h3>{query.data.label}</h3>
        {query.data.lines.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </Card>
      {kind === 'expense' &&
        (query.data.copyAllowed ? (
          <SharedCopy id={id} item={item} />
        ) : (
          <small>未授权查看凭证副本</small>
        ))}
    </>
  );
}
