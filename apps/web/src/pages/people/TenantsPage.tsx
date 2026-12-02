import { AddOutline, RightOutline } from 'antd-mobile-icons';
import {
  SearchBar,
  Card,
  Button,
  InfiniteScroll,
  Tag,
  Dialog,
  Switch,
  Toast,
} from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useTenantsControllerCreate,
  tenantsControllerList,
  getTenantsControllerListQueryKey,
  useTenantsControllerRemove,
  useTenantsControllerUpdate,
  type TenantListItemDto,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import { mobileStatusColor } from '../../lib/status-color';
import useCardList from '../../hooks/useCardList';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent';
import { formatDate, getErrorMessage } from '../../lib/format';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import PersonFormPopup, { type PersonFields } from './PersonFormPopup';
import cardStyles from '../../styles/card.module.css';
import fieldStyles from '../../styles/fields.module.css';
import statusStyles from '../../styles/status-tag.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import recordStyles from '../../styles/record.module.css';

/** 查询租客档案并办理资料补录。 */
export default function TenantsPage() {
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const queryClient = useQueryClient();

  const [keyword, setKeyword] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const [editing, setEditing] = useState<TenantListItemDto | null>(null);
  const [visible, setVisible] = useState(false);

  const canView = hasPermission(user, 'lease:view');
  const tenants = useCardList(
    tenantsControllerList,
    getTenantsControllerListQueryKey,
    {
      keyword: keyword || undefined,
      pageSize: 20,
      profileStatus: onlyPending ? 'PENDING' : undefined,
    },
    { query: { enabled: canView } },
  );

  const invalidate = async () => {
    await queryClient.invalidateQueries();
    setVisible(false);
    setEditing(null);
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };

  const createTenant = useTenantsControllerCreate({
    mutation: { onSuccess: invalidate, onError },
  });
  const updateTenant = useTenantsControllerUpdate({
    mutation: { onSuccess: invalidate, onError },
  });
  const removeTenant = useTenantsControllerRemove({
    mutation: { onSuccess: invalidate, onError },
  });

  const title = '租客';
  const canManage = hasPermission(user, 'lease:manage');
  const items = tenants.data?.data.items ?? [];
  const total = tenants.data?.data.total ?? 0;
  const loading = tenants.isLoading;
  const refetch = tenants.refetch;
  const error = tenants.isFetchNextPageError ? null : tenants.error;

  /** 根据编辑目标提交新建或更新。 */
  const save = async (fields: PersonFields) => {
    const data = {
      name: fields.name,
      phone: fields.phone,
      idNumber: fields.idNumber,
      emergencyContact: fields.emergencyContact,
      note: fields.note,
    };
    if (editing) {
      await updateTenant.mutateAsync({ id: editing.id, data });
    } else {
      await createTenant.mutateAsync({ data });
    }
  };

  const remove = async (id: string) => {
    if (!(await Dialog.confirm({ content: `确认删除该${title}档案？` })))
      return;
    await removeTenant.mutateAsync({ id });
  };

  const openEdit = (person: TenantListItemDto) => {
    setEditing(person);
    setVisible(true);
  };

  const openCreate = () => {
    setEditing(null);
    setVisible(true);
  };

  if (!canView && !canManage) {
    return (
      <div className={layoutStyles.page}>
        <ModuleHeader module="rental" />
        <Card
          className={cardStyles.card}
          headerClassName={cardStyles.sectionHeading}
          title={<h2>{`${title}档案`}</h2>}
        >
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看{title}档案的权限。
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      <div className={layoutStyles.listContent}>
        {canView && (
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={`${fieldStyles.fieldSearch} ${layoutStyles.listSearch}`}
              placeholder={`搜索${title}姓名或手机号`}
              value={keyword}
              onChange={setKeyword}
            />
            <div className={layoutStyles.inlineActions}>
              <span>仅看待补录</span>
              <Switch checked={onlyPending} onChange={setOnlyPending} />
            </div>

            <span className={metricStyles.metricLabel}>共 {total} 位</span>
          </div>
        )}
        <section
          className={`${recordStyles.recordList} ${cardListStyles.list}`}
        >
          {canManage && (
            <div className={cardListStyles.create}>
              <Button
                size={desktop ? 'small' : 'middle'}
                shape={desktop ? 'default' : 'rounded'}
                color="primary"
                onClick={openCreate}
              >
                <AddOutline aria-hidden="true" /> {`新增${title}`}
              </Button>
            </div>
          )}
          {canView && (
            <AsyncContent
              loading={loading}
              error={error}
              empty={!items.length}
              onRetry={() => void refetch()}
            >
              {items.map((person) => (
                <ActionCard
                  key={person.id}
                  aria-label={`查看${title} ${person.name || '未填写姓名'}`}
                  aria-haspopup="dialog"
                  onOpen={() => openEdit(person)}
                >
                  <div className={recordStyles.recordRowMain}>
                    <div>
                      <div className={recordStyles.recordRowTitle}>
                        {person.name || '未填写姓名'}
                      </div>
                      <p className={recordStyles.recordRowDescription}>
                        {person.phone}
                        {person.profileStatus === 'PENDING' && (
                          <Tag
                            className={statusStyles.statusTag}
                            color={mobileStatusColor('PENDING')}
                            fill="outline"
                          >
                            待补录
                          </Tag>
                        )}
                      </p>
                      <p className={recordStyles.recordRowDescription}>
                        当前房间：
                        {person.currentRooms
                          .map((room) => `${room.apartmentName} ${room.roomNo}`)
                          .join('、') || '暂无在租房间'}
                      </p>
                      <p className={recordStyles.recordRowDescription}>
                        建档时间：{formatDate(person.createdAt)}
                      </p>
                    </div>
                    <RightOutline aria-hidden="true" />
                  </div>
                </ActionCard>
              ))}
            </AsyncContent>
          )}
        </section>
        {canView && !!tenants.data?.data.items.length && (
          <InfiniteScroll
            key={tenants.listKey}
            hasMore={tenants.hasNextPage}
            loadMore={tenants.loadMore}
          />
        )}
      </div>
      <PersonFormPopup
        kind="tenants"
        canManage={canManage}
        person={editing}
        visible={visible}
        pending={
          createTenant.isPending ||
          updateTenant.isPending ||
          removeTenant.isPending
        }
        onClose={() => setVisible(false)}
        onRemove={
          editing
            ? () => void remove(editing.id).catch(() => undefined)
            : undefined
        }
        onSubmit={save}
      />
    </div>
  );
}
