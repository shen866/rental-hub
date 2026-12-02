import { AddOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

type ApartmentFormValues = {
  name: string;
  address: string;
};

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
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="新建公寓" onClose={onClose}>
        <SheetForm
          onFinish={(values: ApartmentFormValues) =>
            mutation.mutate({
              data: {
                name: values.name.trim(),
                address: values.address.trim(),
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
          <Form.Item name="name" label="公寓名称" rules={[{ required: true }]}>
            <Input className={fieldStyles.fieldInput} maxLength={100} />
          </Form.Item>
          <Form.Item name="address" label="地址" rules={[{ required: true }]}>
            <Input className={fieldStyles.fieldInput} maxLength={200} />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
