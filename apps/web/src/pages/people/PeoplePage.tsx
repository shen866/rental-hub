import usePageState from '../../hooks/usePageState';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  InfiniteScroll,
  List,
  SearchBar,
  Tabs,
  Toast,
} from 'antd-mobile';
import { BusinessRedirect } from '../../lib/businessRoutes';
import {
  type Landlord,
  type TenantListItemDto,
  getLandlordsControllerListQueryKey,
  getTenantsControllerListQueryKey,
  landlordsControllerList,
  tenantsControllerList,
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
import { maskPhone, getErrorMessage } from '../../lib/format';
import usePeopleAccess from './usePeopleAccess';
import { hasPermission } from '../../lib/permissions';

import PersonContracts from './PersonContracts';

/** 查找租客与房东档案，并提供租客档案删除入口。 */
export default function PeoplePage() {
  const { user, apartment } = useAuth();
  const cache = useQueryClient();
  const { canViewTenants, canViewLandlords, title } = usePeopleAccess();
  const [requestedKind, setKind] = usePageState<'tenant' | 'landlord'>(
    'kind',
    'tenant',
  );
  const kind =
    canViewTenants && canViewLandlords
      ? requestedKind
      : canViewTenants
        ? 'tenant'
        : 'landlord';
  const [keyword, setKeyword] = usePageState('keyword', '');
  const [selected, setSelected] = useState<{
    kind: 'tenant' | 'landlord';
    person: Landlord | TenantListItemDto;
  } | null>(null);
  const [detail, detailTransition] = usePopupTarget(
    selected?.kind === kind ? selected : null,
  );
  const canDelete = hasPermission(user, 'data:purge');
  const params = { keyword: keyword.trim() || undefined, pageSize: 20 };
  const tenants = useCardList(
    tenantsControllerList,
    getTenantsControllerListQueryKey,
    params,
    {
      query: { enabled: canViewTenants && kind === 'tenant' },
    },
  );
  const landlords = useCardList(
    landlordsControllerList,
    getLandlordsControllerListQueryKey,
    params,
    {
      query: { enabled: canViewLandlords && kind === 'landlord' },
    },
  );
  const removeTenant = useTenantsControllerRemove({
    mutation: {
      onSuccess: async () => {
        setSelected(null);
        Toast.show({ icon: 'success', content: '档案已删除' });
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const list = kind === 'tenant' ? tenants : landlords;
  const records = (list.data?.data.items ?? []) as (
    Landlord | TenantListItemDto
  )[];
  const label = kind === 'tenant' ? '租客' : '房东';

  /** 经确认后永久删除所选租客档案及其关联经营记录。 */
  async function handleDeleteTenant(person: {
    id: string;
    name?: string | null;
  }) {
    if (!canDelete || removeTenant.isPending) return;
    if (
      await confirmDeletion(
        `永久删除租客「$<span className="inline-flex items-center gap-3"><span className="record-icon" aria-hidden="true">{person.name?.slice(0,1) || label.slice(0,1)}</span>{person.name || '待补录'}</span>」？`,
        (apartment
          ? '公寓「' + apartment.name + ' · ' + apartment.address + '」内，'
          : '') +
          '该租客的全部租约及续租换房后续合同、账单、收退款、押金和退房结算将一起删除，无法恢复。',
      )
    )
      removeTenant.mutate({ id: person.id });
  }

  if (!title) return <BusinessRedirect to="/more" replace />;

  return (
    <DetailPageLayout inShell title={title} back="/more">
      {canViewTenants && canViewLandlords && (
        <Tabs
          activeLineMode="fixed"
          className="content-tabs"
          aria-label="人员类型"
          activeKey={kind}
          onChange={(key) => {
            setKeyword('');
            setKind(key === 'tenant' ? 'tenant' : 'landlord');
          }}
        >
          <Tabs.Tab className="tab-item" key="tenant" title="租客" />
          <Tabs.Tab className="tab-item" key="landlord" title="房东" />
        </Tabs>
      )}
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
        emptyDescription={
          params.keyword ? `没有匹配的${label}档案` : `暂无${label}档案`
        }
        emptyHint={
          params.keyword
            ? undefined
            : kind === 'tenant'
              ? '签约时录入租客信息后，档案会显示在这里。'
              : '录入拿房合同时填写房东信息。'
        }
        onClear={params.keyword ? () => setKeyword('') : undefined}
        onRetry={() => void list.refetch()}
      >
        <List className="continuous-list continuous-list-native card-frame">
          {records.map((person) => (
            <List.Item
              key={person.id}
              className="continuous-list-row"
              extra={
                <span className="text-ui-secondary text-muted">
                  {maskPhone(person.phone) || '未填写手机号'}
                </span>
              }
              onClick={() => setSelected({ kind, person })}
            >
              {person.name || '待补录'}
            </List.Item>
          ))}
        </List>
      </AsyncContent>
      {records.length > 0 && (
        <InfiniteScroll
          key={list.listKey}
          hasMore={list.hasNextPage}
          loadMore={list.loadMore}
        />
      )}
      {detail && detail.kind === kind && (
        <RecordDetailOverlay
          {...detailTransition}
          label={detail.kind === 'tenant' ? '租客档案' : '房东档案'}
          onClose={() => setSelected(null)}
        >
          <div className="grid min-w-0 gap-3">
            <Card className="card-frame" title={<h2>基本资料</h2>}>
              <DescriptionList
                items={[
                  { label: '姓名', value: detail.person.name || '待补录' },
                  {
                    label: '手机号',
                    value: maskPhone(detail.person.phone) || '未填写',
                  },
                ]}
              />
            </Card>
            <PersonContracts kind={detail.kind} personId={detail.person.id} />
            {canDelete && detail.kind === 'tenant' && (
              <Button
                size="middle"
                color="danger"
                fill="solid"
                block
                loading={removeTenant.isPending}
                disabled={removeTenant.isPending}
                onClick={() => void handleDeleteTenant(detail.person)}
              >
                删除租客
              </Button>
            )}
          </div>
        </RecordDetailOverlay>
      )}
    </DetailPageLayout>
  );
}
