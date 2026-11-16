import { Button, Form, Popup, Toast } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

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
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">新建公寓</h2>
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
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
              disabled={mutation.isPending}
            >
              创建
            </Button>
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
