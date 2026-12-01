import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import ActionButton from '../../components/ActionButton';
import { UserAddOutline } from 'antd-mobile-icons';
import { Form, Popup } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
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
            <ActionButton
              size="small"
              icon={<UserAddOutline />}
              color="primary"
              type="submit"
              loading={pending}
              disabled={pending}
            >
              创建并用于签约
            </ActionButton>
          }
        >
          <Form.Item name="name" label="姓名" rules={[{ required: true }]}>
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[
              { required: true },
              { pattern: /^1\d{10}$/, message: '请输入有效的手机号' },
            ]}
          >
            <Input inputMode="tel" maxLength={11} />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
