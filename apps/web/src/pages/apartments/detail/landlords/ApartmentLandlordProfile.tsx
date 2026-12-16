import { useQueryClient } from '@tanstack/react-query';
import { Toast } from 'antd-mobile';
import {
  type Landlord,
  useLandlordsControllerUpdate,
} from '@rental-hub/api-client';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import { maskPhone, formatDate, getErrorMessage } from '../../../../lib/format';

import PersonFormPopup, {
  type PersonFields,
} from '../../../people/PersonFormPopup';

/** 展示当前拿房合同关联的房东资料，管理人员可编辑档案。 */
export default function ApartmentLandlordProfile({
  person,
  canManage,
  editing,
  onClose,
}: {
  person: Landlord;
  canManage: boolean;
  editing: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const onSuccess = async () => {
    onClose();
    await queryClient.invalidateQueries();
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const update = useLandlordsControllerUpdate({
    mutation: { onSuccess, onError },
  });
  const pending = update.isPending;

  async function save(fields: PersonFields) {
    if (!pending) await update.mutateAsync({ id: person.id, data: fields });
  }

  return (
    <>
      <DescriptionList
        desktopColumns={3}
        className="tabular-nums"
        items={[
          { label: '房东姓名', value: person.name },
          { label: '联系电话', value: maskPhone(person.phone) || '未填写' },
          { label: '证件号码', value: person.idNumber || '未填写' },
          { label: '开户行', value: person.bankName || '未填写' },
          { label: '收款账号', value: person.bankAccount || '未填写' },
          { label: '建档时间', value: formatDate(person.createdAt) },
          { label: '备注', fullWidth: true, value: person.note || '未填写' },
        ]}
      />

      {canManage && (
        <PersonFormPopup
          kind="landlords"
          canManage
          person={person}
          visible={editing}
          pending={pending}
          onClose={onClose}
          onSubmit={save}
        />
      )}
    </>
  );
}
