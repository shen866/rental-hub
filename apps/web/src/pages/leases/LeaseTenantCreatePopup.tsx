import { UserAddOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Popup } from 'antd-mobile';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 在签约流程内录入并选中新租客。 */
export default function LeaseTenantCreatePopup({
  visible,
  pending,
  onClose,
  onCreate,
}: {
  visible: boolean;
  pending: boolean;
  onClose: () => void;
  onCreate: (values: { name: string; phone: string }) => void;
}) {
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title="新增租客" onClose={onClose}>
        <SheetForm
          onFinish={onCreate}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={pending}
              disabled={pending}
            >
              <UserAddOutline aria-hidden="true" />
              创建并用于签约
            </Button>
          }
        >
          <Form.Item name="name" label="姓名" rules={[{ required: true }]}>
            <Input className={fieldStyles.fieldInput} maxLength={50} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[
              { required: true },
              { pattern: /^1\d{10}$/, message: '请输入有效的手机号' },
            ]}
          >
            <Input
              className={fieldStyles.fieldInput}
              inputMode="tel"
              maxLength={11}
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
