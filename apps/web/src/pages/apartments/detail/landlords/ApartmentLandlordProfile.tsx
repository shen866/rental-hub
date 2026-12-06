import { confirmDeletion } from '../../../../lib/confirm-deletion';
import { Button, Card, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLandlordsControllerGetById,
  useLandlordsControllerRemove,
  useLandlordsControllerUpdate,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import { formatDate, getErrorMessage } from '../../../../lib/format';
import { hasPermission } from '../../../../lib/permissions';
import { peopleDeletionCopy } from '../../../people/people-deletion-copy';
import PersonFormPopup, {
  type PersonFields,
} from '../../../people/PersonFormPopup';

/** 展示当前拿房合同关联的房东资料，管理人员可编辑或删除档案。 */
export default function ApartmentLandlordProfile({
  landlordId,
}: {
  landlordId?: string;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const query = useLandlordsControllerGetById(landlordId ?? '', {
    query: { enabled: Boolean(landlordId) },
  });
  const onSuccess = async () => {
    setEditing(false);
    await queryClient.invalidateQueries();
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const update = useLandlordsControllerUpdate({
    mutation: { onSuccess, onError },
  });
  const remove = useLandlordsControllerRemove({
    mutation: { onSuccess, onError },
  });
  const person = query.data?.status === 200 ? query.data.data : undefined;
  const canManage = hasPermission(user, 'landlord:manage');
  const canDelete = hasPermission(user, 'data:purge');
  const pending = update.isPending || remove.isPending;

  async function save(fields: PersonFields) {
    if (person && !pending)
      await update.mutateAsync({ id: person.id, data: fields });
  }

  async function confirmRemove() {
    if (!person || pending) return;
    if (
      await confirmDeletion(
        `永久删除房东「${person.name}」？`,
        peopleDeletionCopy.landlord.description,
      )
    )
      remove.mutate({ id: person.id });
  }

  const deleteButton = canDelete && (
    <Button
      size={canManage ? 'small' : 'middle'}
      color="danger"
      fill="solid"
      block={!canManage}
      loading={remove.isPending}
      disabled={pending}
      onClick={() => void confirmRemove()}
    >
      删除房东
    </Button>
  );

  return (
    <section aria-label="房东档案" className="flex flex-col gap-3">
      <div className="section-heading [--section-heading-margin-bottom:0px]">
        <h2>房东档案</h2>
      </div>
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!person}
        emptyDescription="该公寓暂无现任房东档案。"
        onRetry={() => void query.refetch()}
      >
        {person && (
          <Card className="card-frame" bodyClassName="flex flex-col gap-3">
            <DescriptionList
              layout="rows"
              items={[
                { label: '房东姓名', value: person.name },
                { label: '联系电话', value: person.phone || '未填写' },
                { label: '证件号码', value: person.idNumber || '未填写' },
                { label: '开户行', value: person.bankName || '未填写' },
                { label: '收款账号', value: person.bankAccount || '未填写' },
                { label: '建档时间', value: formatDate(person.createdAt) },
                { label: '备注', value: person.note || '未填写' },
              ]}
            />
            {canManage && (
              <div className="card-actions">
                <Button
                  size="small"
                  color="primary"
                  disabled={pending}
                  onClick={() => setEditing(true)}
                >
                  编辑档案
                </Button>
                {deleteButton}
              </div>
            )}
            {!canManage && deleteButton}
            {canManage && (
              <PersonFormPopup
                kind="landlords"
                canManage={canManage}
                person={person}
                visible={editing}
                pending={pending}
                onClose={() => setEditing(false)}
                onSubmit={save}
              />
            )}
          </Card>
        )}
      </AsyncContent>
    </section>
  );
}
