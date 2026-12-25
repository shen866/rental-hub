import { billsControllerFailures } from '@rental-hub/api-client';
import { Notice } from '../../components/business';
import { useRead } from '../../auth/useRead';
import { FailureRows } from './FailureRows';

/** 每栋独立查询，避免一栋失败遮蔽其他异常。 */
export function FailureGroup({ id, name }: { id: string; name: string }) {
  const failures = useRead(id, ['billFailures'], billsControllerFailures);
  return (
    <>
      <h3>{name}</h3>
      {failures.data ? (
        <FailureRows id={id} rows={failures.data} />
      ) : (
        <Notice
          error={failures.error}
          message={failures.error ? undefined : '正在读取出账异常…'}
        />
      )}
    </>
  );
}
