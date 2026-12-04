import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { AddOutline } from 'antd-mobile-icons';
import { Button, Toast } from 'antd-mobile';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';

import ApartmentFields, { type ApartmentFormValues } from './ApartmentFields';

/** 创建待评估公寓。 */
export default function ApartmentCreatePopup({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutation = useApartmentsControllerCreate({
    mutation: {
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '公寓已创建' });
        onSaved();
        onClose();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  return (
    <ResponsivePopup
      formLayout
      label="新建公寓"
      visible={visible}
      onClose={mutation.isPending ? undefined : onClose}
    >
      <SheetForm
        onFinish={(values: ApartmentFormValues) =>
          mutation.mutate({
            data: {
              name: values.name.trim(),
              address: values.address.trim(),
              defaultWaterUnitPrice: values.defaultWaterUnitPrice
                ? Number(values.defaultWaterUnitPrice)
                : undefined,
              defaultPowerUnitPrice: values.defaultPowerUnitPrice
                ? Number(values.defaultPowerUnitPrice)
                : undefined,
            },
          })
        }
        submitAction={
          <Button
            size="small"
            color="primary"
            type="submit"
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            <AddOutline aria-hidden="true" />
            创建
          </Button>
        }
      >
        <ApartmentFields />
      </SheetForm>
    </ResponsivePopup>
  );
}
