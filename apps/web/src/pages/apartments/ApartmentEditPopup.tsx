import { CheckOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import {
  useApartmentsControllerUpdate,
  type Apartment,
  type UpdateApartmentDto,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

interface ApartmentFormValues {
  name: string;
  address: string;
  defaultWaterUnitPrice?: string;
  defaultPowerUnitPrice?: string;
}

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
    <Popup
      visible={visible}
      onMaskClick={mutation.isPending ? undefined : onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="编辑公寓基本信息" onClose={onClose}>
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
          <Form.Header>新签租约默认单价</Form.Header>
          {(
            [
              ['defaultWaterUnitPrice', '水费单价', '元/吨'],
              ['defaultPowerUnitPrice', '电费单价', '元/度'],
            ] as const
          ).map(([name, label, unit]) => (
            <Form.Item
              key={name}
              name={name}
              label={label}
              extra={unit}
              rules={[
                {
                  pattern:
                    /^(?:[1-9]\d{0,7}(?:\.\d{1,2})?|0\.(?:[1-9]\d?|0[1-9]))$/,
                  message: '请输入大于零且最多两位小数的单价',
                },
              ]}
            >
              <Input
                className={fieldStyles.fieldInput}
                type="number"
                inputMode="decimal"
                step={0.01}
                min={0.01}
                placeholder="未设置"
              />
            </Form.Item>
          ))}
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
