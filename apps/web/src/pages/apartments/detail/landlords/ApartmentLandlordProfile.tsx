import { Button, Dialog, List, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useLandlordsControllerGetById,
  useLandlordsControllerRemove,
  useLandlordsControllerUpdate,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { formatDate, getErrorMessage } from '../../../../lib/format';
import { hasPermission } from '../../../../lib/permissions';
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
  const pending = update.isPending || remove.isPending;

  async function save(fields: PersonFields) {
    if (person && !pending)
      await update.mutateAsync({ id: person.id, data: fields });
  }

  async function confirmRemove() {
    if (!person || pending) return;
    if (
      await Dialog.confirm({
        content: `确认删除房东「${person.name}」的档案？删除后，所有关联公寓都将无法查看这份档案。`,
      })
    )
      remove.mutate({ id: person.id });
  }

  return (
    <section aria-label="房东档案">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        empty={!person}
        emptyDescription="该公寓暂无现任房东档案。"
        onRetry={() => void query.refetch()}
      >
        {person && (
          <div className="flex flex-col gap-3">
            <List className="[:root_&]:[--border-top:none]">
              <List.Item extra={person.name}>房东姓名</List.Item>
              <List.Item extra={person.phone || '未填写'}>联系电话</List.Item>
              <List.Item extra={person.idNumber || '未填写'}>
                证件号码
              </List.Item>
              <List.Item extra={person.bankName || '未填写'}>开户行</List.Item>
              <List.Item extra={person.bankAccount || '未填写'}>
                收款账号
              </List.Item>
              <List.Item extra={formatDate(person.createdAt)}>
                建档时间
              </List.Item>
              <List.Item description={person.note || '未填写'}>备注</List.Item>
            </List>
            {canManage && (
              <div
                className="[--field-trigger-text-margin-inline-end:auto] [--metric-label-margin-inline-end:auto] flex
                items-center justify-end gap-2 min-h-11"
              >
                <Button
                  size="small"
                  color="primary"
                  disabled={pending}
                  onClick={() => setEditing(true)}
                >
                  编辑档案
                </Button>
                <Button
                  size="small"
                  color="danger"
                  fill="outline"
                  loading={remove.isPending}
                  disabled={pending}
                  onClick={() => void confirmRemove()}
                >
                  删除档案
                </Button>
                <PersonFormPopup
                  kind="landlords"
                  canManage={canManage}
                  person={person}
                  visible={editing}
                  pending={pending}
                  onClose={() => setEditing(false)}
                  onSubmit={save}
                />
              </div>
            )}
          </div>
        )}
      </AsyncContent>
    </section>
  );
}
