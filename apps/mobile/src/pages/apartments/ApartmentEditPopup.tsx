import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import {
  useApartmentsControllerUpdate,
  type Apartment,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

interface ApartmentFormValues {
  name: string;
  address: string;
  floors?: string;
  pricingMode: [Apartment['pricingMode']];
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
        floors: values.floors ? Number(values.floors) : undefined,
        pricingMode: values.pricingMode[0],
      },
    });
  };

  return (
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">编辑公寓基本信息</h2>
        <Form
          initialValues={{
            name: apartment.name,
            address: apartment.address,
            floors: apartment.floors?.toString(),
            pricingMode: [apartment.pricingMode],
          }}
          onFinish={submit}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={mutation.isPending}
            >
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
          <Form.Item name="floors" label="楼层数">
            <Input type="number" inputMode="numeric" min={1} />
          </Form.Item>
          <Form.Item name="pricingMode" label="定价方式">
            <Selector
              className="mobile-selector"
              options={[
                { label: '水电差价', value: 'UTILITY_MARGIN' },
                { label: '管理费模式', value: 'MANAGEMENT_FEE' },
              ]}
            />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
