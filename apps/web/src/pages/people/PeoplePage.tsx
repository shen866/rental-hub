import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  InfiniteScroll,
  List,
  SearchBar,
  Tabs,
  Toast,
} from 'antd-mobile';
import { Navigate } from 'react-router-dom';
import {
  type Landlord,
  type TenantListItemDto,
  getLandlordsControllerListQueryKey,
  getTenantsControllerListQueryKey,
  landlordsControllerList,
  tenantsControllerList,
  useLandlordsControllerRemove,
  useTenantsControllerRemove,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DescriptionList from '../../components/DescriptionList/DescriptionList';
import RecordDetailOverlay from '../../components/RecordDetailOverlay';
import usePopupTarget from '../../hooks/usePopupTarget';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import { confirmDeletion } from '../../lib/confirm-deletion';
import { getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import { peopleDeletionCopy } from './people-deletion-copy';

/** 可查找和删除仍有关联合同或仅存档案的租客与房东。 */
export default function PeoplePage() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [kind, setKind] = useState<'tenant' | 'landlord'>('tenant');
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<Landlord | TenantListItemDto | null>(
    null,
  );
  const [person, detailTransition] = usePopupTarget(selected);
  const canDelete = hasPermission(user, 'data:purge');
  const params = { keyword: keyword.trim() || undefined, pageSize: 20 };
  const tenants = useCardList(
    tenantsControllerList,
    getTenantsControllerListQueryKey,
    params,
    {
      query: { enabled: canDelete && kind === 'tenant' },
    },
  );
  const landlords = useCardList(
    landlordsControllerList,
    getLandlordsControllerListQueryKey,
    params,
    {
      query: { enabled: canDelete && kind === 'landlord' },
    },
  );
  const mutation = {
    onSuccess: async () => {
      setSelected(null);
      Toast.show({ icon: 'success', content: '档案已删除' });
      await cache.invalidateQueries();
    },
    onError: (error: unknown) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  };
  const removeTenant = useTenantsControllerRemove({ mutation });
  const removeLandlord = useLandlordsControllerRemove({ mutation });
  const list = kind === 'tenant' ? tenants : landlords;
  const remove = kind === 'tenant' ? removeTenant : removeLandlord;
  const records = (list.data?.data.items ?? []) as (
    Landlord | TenantListItemDto
  )[];
  const pending = removeTenant.isPending || removeLandlord.isPending;
  const { label, description } = peopleDeletionCopy[kind];

  async function handleDelete(person: { id: string; name?: string | null }) {
    if (pending) return;
    if (
      await confirmDeletion(
        `永久删除${label}「${person.name || '待补录'}」？`,
        description,
      )
    )
      remove.mutate({ id: person.id });
  }

  if (!canDelete) return <Navigate to="/more" replace />;

  return (
    <DetailPageLayout title="租客与房东档案" back="/more">
      <Tabs
        activeKey={kind}
        onChange={(key) => setKind(key === 'tenant' ? 'tenant' : 'landlord')}
      >
        <Tabs.Tab key="tenant" title="租客" />
        <Tabs.Tab key="landlord" title="房东" />
      </Tabs>
      <SearchBar
        value={keyword}
        onChange={setKeyword}
        placeholder="搜索姓名或手机号"
        className="field-search"
      />
      <AsyncContent
        loading={list.isLoading}
        error={list.isFetchNextPageError ? null : list.error}
        empty={!records.length}
        emptyDescription={`暂无符合条件的${label}档案`}
        onRetry={() => void list.refetch()}
      >
        <List className="card-frame">
          {records.map((person) => (
            <List.Item
              key={person.id}
              description={person.phone || '未填写手机号'}
              onClick={() => setSelected(person)}
            >
              {person.name || '待补录'}
            </List.Item>
          ))}
        </List>
      </AsyncContent>
      <InfiniteScroll
        key={list.listKey}
        hasMore={list.hasNextPage}
        loadMore={list.loadMore}
      />
      {person && (
        <RecordDetailOverlay
          {...detailTransition}
          label={`${label}档案`}
          onClose={() => setSelected(null)}
        >
          <DescriptionList
            items={[
              { label: '姓名', value: person.name || '待补录' },
              { label: '手机号', value: person.phone || '未填写' },
            ]}
          />
          <Button
            size="middle"
            color="danger"
            fill="solid"
            block
            className="mt-4"
            loading={pending}
            disabled={pending}
            onClick={() => void handleDelete(person)}
          >
            删除{label}
          </Button>
        </RecordDetailOverlay>
      )}
    </DetailPageLayout>
  );
}
