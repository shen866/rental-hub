import { CheckOutline } from 'antd-mobile-icons';
import { Input, TextArea, Button, Form, Popup } from 'antd-mobile';
import type { CreateBookingDto } from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 录入预订联系人和意向信息。 */
export default function BookingFormPopup({
  pending,
  onClose,
  onSubmit,
}: {
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CreateBookingDto) => void;
}) {
  return (
    <Popup
      visible
      onMaskClick={pending ? undefined : onClose}
      onClose={pending ? undefined : onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
    >
      <SheetFormLayout title="新增预订" onClose={pending ? undefined : onClose}>
        <SheetForm
          onFinish={onSubmit}
          submitAction={
            <Button
              size="small"
              color="primary"
              type="submit"
              loading={pending}
              disabled={pending}
            >
              <CheckOutline aria-hidden="true" />
              保存
            </Button>
          }
        >
          <Form.Item
            name="contactName"
            label="联系人"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className={fieldStyles.fieldInput} maxLength={100} />
          </Form.Item>
          <Form.Item name="phone" label="联系电话">
            <Input
              className={fieldStyles.fieldInput}
              type="tel"
              maxLength={40}
            />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <TextArea
              className={fieldStyles.fieldTextarea}
              rows={3}
              maxLength={500}
              placeholder="可填写意向公寓、房型或入住时间"
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
