import { Button, Form, Popup } from 'antd-mobile';
import {
  workOrderTypeOptions,
  type CreateWorkOrderDto,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { Input, Selector, TextArea } from '../../components/FieldControls';
import popupStyles from '../../styles/popup.module.css';
import layoutStyles from '../../styles/layout.module.css';
import WorkOrderApartmentPicker from './WorkOrderApartmentPicker';
import WorkOrderRoomField from './WorkOrderRoomField';

type Values = Omit<CreateWorkOrderDto, 'type'> & {
  type: CreateWorkOrderDto['type'][];
};

/** 在同一表单按类型收集房间、执行人和施工日期。 */
export default function WorkOrderCreatePopup({
  initialType,
  initialApartmentId,
  canCreateRenovation,
  pending,
  onClose,
  onSubmit,
}: {
  initialType: CreateWorkOrderDto['type'];
  initialApartmentId?: string;
  canCreateRenovation: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CreateWorkOrderDto) => void;
}) {
  const [form] = Form.useForm<Values>();
  const types = Form.useWatch<Values['type']>('type', form);
  const renovation = (types?.[0] ?? initialType) === 'RENOVATION';
  const apartmentId =
    Form.useWatch<string>('apartmentId', form) ?? initialApartmentId;
  const startDate = Form.useWatch<string>('startDate', form);
  const close = () => {
    if (!pending) onClose();
  };

  return (
    <Popup
      visible
      onClose={close}
      onMaskClick={close}
      showCloseButton={!pending}
      bodyClassName={popupStyles.bottomSheetBody}
    >
      <div
        className={popupStyles.formPopup}
        role="dialog"
        aria-modal="true"
        aria-label="登记工单"
      >
        <h2 className={popupStyles.popupTitle}>登记工单</h2>
        <Form
          form={form}
          initialValues={{
            type: [initialType],
            apartmentId: initialApartmentId,
          }}
          onFinish={({
            type: [type],
            roomIds,
            description,
            assignee,
            apartmentId,
            startDate,
            endDate,
          }: Values) => {
            if (pending || !type) return;
            onSubmit({
              type,
              roomIds,
              description,
              assignee,
              ...(type === 'RENOVATION'
                ? { apartmentId, startDate, endDate }
                : {}),
            });
          }}
          footer={
            <Button
              type="submit"
              color="primary"
              block
              loading={pending}
              disabled={pending}
            >
              登记工单
            </Button>
          }
        >
          <Form.Item name="type" label="工单类型" rules={[{ required: true }]}>
            <Selector
              columns={3}
              options={workOrderTypeOptions.filter(
                ({ value }) => canCreateRenovation || value !== 'RENOVATION',
              )}
              onChange={() => form.setFieldValue('roomIds', [])}
            />
          </Form.Item>
          {renovation && (
            <Form.Item
              name="apartmentId"
              label="施工公寓"
              rules={[{ required: true }]}
            >
              <WorkOrderApartmentPicker
                onChange={() => form.setFieldValue('roomIds', [])}
              />
            </Form.Item>
          )}
          {(!renovation || apartmentId) && (
            <Form.Item
              name="roomIds"
              label={renovation ? '施工房间（可多选）' : '房间'}
              rules={[{ required: true }]}
            >
              <WorkOrderRoomField
                key={renovation ? apartmentId : 'single'}
                apartmentId={renovation ? apartmentId : undefined}
              />
            </Form.Item>
          )}
          <Form.Item
            name="description"
            label={renovation ? '装修事项' : '工单事项'}
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea
              rows={3}
              maxLength={1000}
              placeholder={
                renovation ? '例如：3 楼卫生间翻新' : '例如：卫生间水龙头漏水'
              }
            />
          </Form.Item>
          <Form.Item
            name="assignee"
            label={
              renovation
                ? '施工负责人（选填）'
                : '执行人（选填，填写后直接派单）'
            }
          >
            <Input maxLength={100} />
          </Form.Item>
          {renovation && (
            <>
              <Form.Item
                name="startDate"
                label="施工开始日期"
                rules={[{ required: true }]}
              >
                <DateField />
              </Form.Item>
              <Form.Item
                name="endDate"
                label="施工结束日期（含当天）"
                rules={[{ required: true }]}
              >
                <DateField minDate={startDate} />
              </Form.Item>
              <p className={layoutStyles.emptyHint}>
                确认开工后，所选房间在施工日期内不可新签重叠租期。
              </p>
            </>
          )}
        </Form>
      </div>
    </Popup>
  );
}
