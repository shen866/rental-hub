import ActionButton from '../../components/ActionButton';
import { AddOutline } from 'antd-mobile-icons';
import { Form, Popup, Toast } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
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
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>新建公寓</h2>
        <Form
          onFinish={(values: ApartmentFormValues) =>
            mutation.mutate({
              data: {
                name: values.name.trim(),
                address: values.address.trim(),
              },
            })
          }
          footer={
            <ActionButton
              icon={<AddOutline />}
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              创建
            </ActionButton>
          }
        >
          <Form.Item name="name" label="公寓名称" rules={[{ required: true }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item name="address" label="地址" rules={[{ required: true }]}>
            <Input maxLength={200} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
