import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import { Flex, LoadingState } from '../../components/ui';
import Team from './Team';

/** 只为路由指定且拥有成员管理权限的公寓换取凭证。 */
export default function TeamPage() {
  const { apartmentId: id = '' } = useParams<'apartmentId'>();
  const { scope, refresh, can } = useScope();
  const allowed = !!id && can(id, 'user:manage');
  const target = useQuery({
    queryKey: [...scope.queryKey, id, 'team-session'],
    queryFn: () => scope.enter(id),
    enabled: allowed,
    staleTime: Infinity,
  });
  if (!allowed)
    return <Notice message="当前账号无权管理这栋公寓的成员与岗位。" />;
  if (target.error) return <Notice error={target.error} retry={refresh} />;
  if (!target.data) return <LoadingState>正在验证管理权限…</LoadingState>;
  return (
    <Flex
      direction="column"
      gap="card-gap"
      className="tw:mx-auto tw:w-full tw:max-w-4xl"
    >
      <Team
        key={id}
        target={target.data}
        owner={can(id, 'ownership:transfer')}
      />
    </Flex>
  );
}
