import ActionButton from '../../components/ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import { Form, Popup, Toast } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import {
  useApartmentsControllerUpdate,
  type Apartment,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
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
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>编辑公寓基本信息</h2>
        <Form
          initialValues={{
            name: apartment.name,
            address: apartment.address,
          }}
          onFinish={submit}
          footer={
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
              保存
            </ActionButton>
          }
        >
          <Form.Item
            name="name"
            label="公寓名称"
            rules={[
              { required: true, whitespace: true, message: '请输入公寓名称' },
            ]}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="address"
            label="地址"
            rules={[
              { required: true, whitespace: true, message: '请输入地址' },
            ]}
          >
            <Input maxLength={200} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
