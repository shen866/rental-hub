import {
  operatingScopeControllerResolve,
  useAccountAccessControllerChoices,
} from '@rental-hub/api-client';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Notice } from '../../components/business';
import { Card, Drawer, ListRow, LoadingState } from '../../components/ui';

/** 只列出账号可管理成员的公寓，选择后由成员页再次校验目标公寓权限。 */
export default function TeamPicker({
  onClose,
  onBack,
}: {
  onClose: () => void;
  onBack?: () => void;
}) {
  const navigate = useNavigate();
  const choices = useAccountAccessControllerChoices();
  const query = useQuery({
    queryKey: ['operating', 'team-picker', 'ALL', 'user:manage'],
    queryFn: async ({ signal }) =>
      (
        await operatingScopeControllerResolve(
          { type: 'ALL', permission: 'user:manage' },
          { signal },
        )
      ).data.apartments,
    gcTime: 0,
  });
  const addresses = new Map(
    choices.data?.data.map((item) => [item.apartmentId, item.address]),
  );
  function select(id: string) {
    onClose();
    void navigate('/apartments/' + id + '/team', {
      state: { fromTeamPicker: true },
    });
  }
  return (
    <Drawer title="成员与岗位" onBack={onBack} onClose={onClose}>
      <h3>选择公寓</h3>
      {query.error ? (
        <Notice
          error={query.error}
          busy={query.isFetching}
          retry={() => void query.refetch()}
        />
      ) : !query.data ? (
        <LoadingState>正在查询可管理的公寓…</LoadingState>
      ) : !query.data.length ? (
        <Notice message="当前账号没有可管理成员的公寓。" />
      ) : (
        <Card>
          {query.data.map(({ apartmentId, name }) => (
            <ListRow
              key={apartmentId}
              icon="Team"
              title={name}
              description={addresses.get(apartmentId) || apartmentId.slice(-6)}
              onClick={() => select(apartmentId)}
            />
          ))}
        </Card>
      )}
    </Drawer>
  );
}
