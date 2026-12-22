import { useScope } from '../../auth/useScope';
import { FailureGroup } from './FailureGroup';

/** 工作台展示当前组合内所有有权查看的失败记录。 */
export function FailureList() {
  const { scope, can } = useScope();
  return (
    <>
      {scope.apartments
        .filter((a) => can(a.apartmentId, 'bill:view'))
        .map((a) => (
          <FailureGroup key={a.membershipId} id={a.apartmentId} name={a.name} />
        ))}
    </>
  );
}
