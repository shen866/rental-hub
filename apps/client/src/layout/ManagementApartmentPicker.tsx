import {
  operatingScopeControllerResolve,
  useAccountAccessControllerChoices,
} from '@rental-hub/api-client';
import { useQuery } from '@tanstack/react-query';
import { Notice } from '../components/business';
import { Card, Drawer, ListRow, LoadingState } from '../components/ui';

/** 先按操作权限列出可管理的公寓，进入目标页面后再校验所选公寓。 */
export default function ManagementApartmentPicker({
  title,
  permission,
  onSelect,
  onClose,
  onBack,
}: {
  title: string;
  permission: 'user:manage' | 'settings:manage';
  onSelect: (id: string) => void;
  onClose: () => void;
  onBack?: () => void;
}) {
  const choices = useAccountAccessControllerChoices();
  const query = useQuery({
    queryKey: ['operating', 'management-picker', 'ALL', permission],
    queryFn: async ({ signal }) =>
      (
        await operatingScopeControllerResolve(
          { type: 'ALL', permission },
          { signal },
        )
      ).data.apartments,
    gcTime: 0,
  });
  const addresses = new Map(
    choices.data?.data.map((item) => [item.apartmentId, item.address]),
  );
  return (
    <Drawer title={title} onBack={onBack} onClose={onClose}>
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
        <Notice message="当前账号没有符合权限要求的公寓。" />
      ) : (
        <Card>
          {query.data.map(({ apartmentId, name }) => (
            <ListRow
              key={apartmentId}
              icon="Building"
              title={name}
              description={addresses.get(apartmentId) || apartmentId.slice(-6)}
              onClick={() => onSelect(apartmentId)}
            />
          ))}
        </Card>
      )}
    </Drawer>
  );
}
