import { CheckOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import {
  useApartmentsControllerUpdate,
  type Apartment,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

interface ApartmentFormValues {
  name: string;
  address: string;
}

/** 编辑评估中公寓的基础资料，成功后刷新详情并关闭弹层。 */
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

  const submit = (values: ApartmentFormValues) => {
    mutation.mutate({
      id: apartment.id,
      data: {
        name: values.name.trim(),
        address: values.address.trim(),
      },
    });
  };

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="编辑公寓基本信息" onClose={onClose}>
        <SheetForm
          initialValues={{
            name: apartment.name,
            address: apartment.address,
          }}
          onFinish={submit}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              <CheckOutline aria-hidden="true" />
              保存
            </Button>
          }
        >
          <Form.Item
            name="name"
            label="公寓名称"
            rules={[
              { required: true, whitespace: true, message: '请输入公寓名称' },
            ]}
          >
            <Input className={fieldStyles.fieldInput} maxLength={100} />
          </Form.Item>
          <Form.Item
            name="address"
            label="地址"
            rules={[
              { required: true, whitespace: true, message: '请输入地址' },
            ]}
          >
            <Input className={fieldStyles.fieldInput} maxLength={200} />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
