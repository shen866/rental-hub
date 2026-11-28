import StatusTag from '../components/StatusTag';
import LandlordCard from './LandlordCard';
import styles from './LandlordCard.module.css';
import FloatingCreateButton from '../components/FloatingCreateButton';
import { RightOutline } from 'antd-mobile-icons';
import PersonFormPopup, { type PersonFields } from './PersonFormPopup';
import useCardList from '../hooks/useCardList';
import CardListLoader from '../components/CardListLoader';
import { Dialog, Switch, Toast } from 'antd-mobile';
import { SearchBar } from '../components/FieldControls';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLandlordsControllerCreate,
  landlordsControllerList,
  getLandlordsControllerListQueryKey,
  useLandlordsControllerRemove,
  useLandlordsControllerUpdate,
  useTenantsControllerCreate,
  tenantsControllerList,
  getTenantsControllerListQueryKey,
  useTenantsControllerRemove,
  useTenantsControllerUpdate,
  type Landlord,
  type TenantListItemDto,
} from '@rental-hub/api-client';
import ModuleHeader from '../components/ModuleHeader';
import AsyncContent from '../components/AsyncContent';
import Section from '../components/Section';
import { formatDate, getErrorMessage } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import layoutStyles from '../styles/layout.module.css';
import metricStyles from '../styles/metric.module.css';
import recordStyles from '../styles/record.module.css';

/** 房东和租客档案的移动端列表与维护入口。 */
export default function PeopleDirectoryPage({
  kind,
}: {
  kind: 'landlords' | 'tenants';
}) {
  const isLandlord = kind === 'landlords';
  const title = isLandlord ? '房东' : '租客';
  const { user } = useAuth();
  const canView = hasPermission(
    user,
    isLandlord ? 'landlord:view' : 'lease:view',
  );
  const canManage = hasPermission(
    user,
    isLandlord ? 'landlord:manage' : 'lease:manage',
  );
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const [editing, setEditing] = useState<(Landlord | TenantListItemDto) | null>(
    null,
  );
  const [visible, setVisible] = useState(false);
  const landlords = useCardList(
    landlordsControllerList,
    getLandlordsControllerListQueryKey,
    { keyword: keyword || undefined, pageSize: 20 },
    { query: { enabled: isLandlord && canView } },
  );
  const tenants = useCardList(
    tenantsControllerList,
    getTenantsControllerListQueryKey,
    {
      keyword: keyword || undefined,
      pageSize: 20,
      profileStatus: onlyPending ? 'PENDING' : undefined,
    },
    { query: { enabled: !isLandlord && canView } },
  );
  const invalidate = async () => {
    await queryClient.invalidateQueries();
    setVisible(false);
    setEditing(null);
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const createLandlord = useLandlordsControllerCreate({
    mutation: { onSuccess: invalidate, onError },
  });
  const updateLandlord = useLandlordsControllerUpdate({
    mutation: { onSuccess: invalidate, onError },
  });
  const removeLandlord = useLandlordsControllerRemove({
    mutation: { onSuccess: invalidate, onError },
  });
  const createTenant = useTenantsControllerCreate({
    mutation: { onSuccess: invalidate, onError },
  });
  const updateTenant = useTenantsControllerUpdate({
    mutation: { onSuccess: invalidate, onError },
  });
  const removeTenant = useTenantsControllerRemove({
    mutation: { onSuccess: invalidate, onError },
  });
  const active = isLandlord ? landlords : tenants;
  const result = active.data?.data;
  const items = (result?.items ?? []) as (Landlord | TenantListItemDto)[];
  const total = result?.total ?? 0;
  const loading = isLandlord ? landlords.isLoading : tenants.isLoading;
  const error = active.isFetchNextPageError ? null : active.error;
  const refetch = isLandlord ? landlords.refetch : tenants.refetch;

  if (!canView && !canManage) {
    return (
      <div className={layoutStyles.page}>
        <ModuleHeader module={isLandlord ? 'property' : 'rental'} />
        <Section title={`${title}档案`}>
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看{title}档案的权限。
          </p>
        </Section>
      </div>
    );
  }

  const save = async (fields: PersonFields) => {
    if (isLandlord) {
      const data = {
        name: fields.name,
        phone: fields.phone,
        idNumber: fields.idNumber,
        bankAccount: fields.bankAccount,
        bankName: fields.bankName,
        note: fields.note,
      };
      if (editing) {
        await updateLandlord.mutateAsync({ id: editing.id, data });
      } else {
        await createLandlord.mutateAsync({ data });
      }
      return;
    }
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
    if (isLandlord) await removeLandlord.mutateAsync({ id });
    else await removeTenant.mutateAsync({ id });
  };

  const openEdit = (person: Landlord | TenantListItemDto) => {
    setEditing(person);
    setVisible(true);
  };

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module={isLandlord ? 'property' : 'rental'} />
      <div className={layoutStyles.listContent}>
        {canView && (
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={layoutStyles.listSearch}
              placeholder={`搜索${title}姓名或手机号`}
              value={keyword}
              onChange={(value) => {
                setKeyword(value);
              }}
            />
            {!isLandlord && (
              <div className={layoutStyles.inlineActions}>
                <span>仅看待补录</span>
                <Switch
                  checked={onlyPending}
                  onChange={(checked) => {
                    setOnlyPending(checked);
                  }}
                />
              </div>
            )}
            <span className={metricStyles.metricLabel}>共 {total} 位</span>
          </div>
        )}
        {canView && (
          <AsyncContent
            loading={loading}
            error={error}
            empty={!items.length}
            onRetry={() => void refetch()}
          >
            <div className={isLandlord ? styles.list : recordStyles.recordList}>
              {isLandlord
                ? landlords.data?.data.items.map((person) => (
                    <LandlordCard
                      key={person.id}
                      person={person}
                      onOpen={() => openEdit(person)}
                    />
                  ))
                : tenants.data?.data.items.map((person) => (
                    <button
                      type="button"
                      className={recordStyles.recordRow}
                      key={person.id}
                      aria-label={`查看${title} ${person.name || '未填写姓名'}`}
                      aria-haspopup="dialog"
                      onClick={() => openEdit(person)}
                    >
                      <div className={recordStyles.recordRowMain}>
                        <div>
                          <div className={recordStyles.recordRowTitle}>
                            {person.name || '未填写姓名'}
                          </div>
                          <p className={recordStyles.recordRowDescription}>
                            {person.phone}
                            {person.profileStatus === 'PENDING' && (
                              <StatusTag status="PENDING" label="待补录" />
                            )}
                          </p>
                          <p className={recordStyles.recordRowDescription}>
                            当前房间：
                            {person.currentRooms
                              .map(
                                (room) =>
                                  `${room.apartmentName} ${room.roomNo}`,
                              )
                              .join('、') || '暂无在租房间'}
                          </p>
                          <p className={recordStyles.recordRowDescription}>
                            建档时间：{formatDate(person.createdAt)}
                          </p>
                        </div>
                        <RightOutline aria-hidden="true" />
                      </div>
                    </button>
                  ))}
            </div>
          </AsyncContent>
        )}
        {canView && <CardListLoader query={active} />}
      </div>
      {canManage && (
        <FloatingCreateButton
          onClick={() => {
            setEditing(null);
            setVisible(true);
          }}
        >
          {`新增${title}`}
        </FloatingCreateButton>
      )}
      <PersonFormPopup
        kind={kind}
        canManage={canManage}
        person={editing}
        visible={visible}
        pending={
          createLandlord.isPending ||
          updateLandlord.isPending ||
          removeLandlord.isPending ||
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
