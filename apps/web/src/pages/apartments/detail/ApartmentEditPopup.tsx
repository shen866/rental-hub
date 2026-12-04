import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import { CheckOutline } from 'antd-mobile-icons';
import { Button, Toast } from 'antd-mobile';
import {
  useApartmentsControllerUpdate,
  type Apartment,
  type UpdateApartmentDto,
} from '@rental-hub/api-client';
import SheetForm from '../../../components/SheetForm';
import { getErrorMessage } from '../../../lib/format';

import ApartmentFields, { type ApartmentFormValues } from '../ApartmentFields';

/** 编辑公寓资料和新签租约默认费率，成功后刷新详情并关闭弹层。 */
export default function ApartmentEditPopup({
  apartment,
  visible,
  onClose,
  onSaved,
}: {
  apartment: Apartment;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutation = useApartmentsControllerUpdate({
    mutation: {
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '公寓资料已保存' });
        onSaved();
        onClose();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  /** 只提交已更改的资料，清空默认单价时发送 null。 */
  const submit = (values: ApartmentFormValues) => {
    if (mutation.isPending) return;
    const data: UpdateApartmentDto = {};
    if (values.name.trim() !== apartment.name) data.name = values.name.trim();
    if (values.address.trim() !== apartment.address)
      data.address = values.address.trim();
    for (const field of [
      'defaultWaterUnitPrice',
      'defaultPowerUnitPrice',
    ] as const) {
      const rate = values[field] ? Number(values[field]) : null;
      if (rate !== (apartment[field] ?? null)) data[field] = rate;
    }
    if (!Object.keys(data).length) return onClose();
    mutation.mutate({ id: apartment.id, data });
  };

  return (
    <ResponsivePopup
      formLayout
      label="编辑公寓基本信息"
      visible={visible}
      onClose={mutation.isPending ? undefined : onClose}
    >
      <SheetForm
        initialValues={{
          name: apartment.name,
          address: apartment.address,
          defaultWaterUnitPrice: apartment.defaultWaterUnitPrice?.toString(),
          defaultPowerUnitPrice: apartment.defaultPowerUnitPrice?.toString(),
        }}
        onFinish={submit}
        submitAction={
          <Button
            size="small"
            color="primary"
            type="submit"
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            <CheckOutline aria-hidden="true" />
            保存
          </Button>
        }
      >
        <ApartmentFields />
      </SheetForm>
    </ResponsivePopup>
  );
}
