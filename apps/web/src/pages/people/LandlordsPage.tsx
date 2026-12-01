import { Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLandlordsControllerCreate,
  landlordsControllerList,
  getLandlordsControllerListQueryKey,
  useLandlordsControllerRemove,
  useLandlordsControllerUpdate,
  type Landlord,
} from '@rental-hub/api-client';
import FloatingCreateButton from '../../components/FloatingCreateButton';
import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { SearchBar } from '../../components/FieldControls';
import ModuleHeader from '../../components/ModuleHeader';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LandlordCard from './LandlordCard';
import PersonFormPopup, { type PersonFields } from './PersonFormPopup';
import styles from './LandlordCard.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';

/** 维护房东档案并展示合同关联信息。 */
export default function LandlordsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [keyword, setKeyword] = useState('');
  const [editing, setEditing] = useState<Landlord | null>(null);
  const [visible, setVisible] = useState(false);

  const canView = hasPermission(user, 'landlord:view');
  const landlords = useCardList(
    landlordsControllerList,
    getLandlordsControllerListQueryKey,
    { keyword: keyword || undefined, pageSize: 20 },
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

  const createLandlord = useLandlordsControllerCreate({
    mutation: { onSuccess: invalidate, onError },
  });
  const updateLandlord = useLandlordsControllerUpdate({
    mutation: { onSuccess: invalidate, onError },
  });
  const removeLandlord = useLandlordsControllerRemove({
    mutation: { onSuccess: invalidate, onError },
  });
  const title = '房东';
  const canManage = hasPermission(user, 'landlord:manage');
  const items = landlords.data?.data.items ?? [];
  const total = landlords.data?.data.total ?? 0;
  const loading = landlords.isLoading;
  const refetch = landlords.refetch;
  const error = landlords.isFetchNextPageError ? null : landlords.error;

  /** 根据编辑目标提交新建或更新。 */
  const save = async (fields: PersonFields) => {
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
  };

  const remove = async (id: string) => {
    if (!(await Dialog.confirm({ content: `确认删除该${title}档案？` })))
      return;
    await removeLandlord.mutateAsync({ id });
  };

  const openEdit = (person: Landlord) => {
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
        <ModuleHeader module="property" />
        <Section title={`${title}档案`}>
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看{title}档案的权限。
          </p>
        </Section>
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="property" />
      <div className={layoutStyles.listContent}>
        {canView && (
          <div className={layoutStyles.listFilters}>
            <SearchBar
              className={layoutStyles.listSearch}
              placeholder={`搜索${title}姓名或手机号`}
              value={keyword}
              onChange={setKeyword}
            />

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
            <div className={styles.list}>
              {items.map((person) => (
                <LandlordCard
                  key={person.id}
                  person={person}
                  onOpen={() => openEdit(person)}
                />
              ))}
            </div>
          </AsyncContent>
        )}
        {canView && <CardListLoader query={landlords} />}
      </div>
      {canManage && (
        <FloatingCreateButton onClick={openCreate}>
          {`新增${title}`}
        </FloatingCreateButton>
      )}
      <PersonFormPopup
        kind="landlords"
        canManage={canManage}
        person={editing}
        visible={visible}
        pending={
          createLandlord.isPending ||
          updateLandlord.isPending ||
          removeLandlord.isPending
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
