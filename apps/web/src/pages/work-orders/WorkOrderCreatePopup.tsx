import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import ActionButton from '../../components/ActionButton';
import { AddOutline } from 'antd-mobile-icons';
import { Form, Popup, Switch } from 'antd-mobile';
import { useRef, useState } from 'react';
import {
  workOrderTypeLabels,
  workOrderTypeOptions,
  type CreateWorkOrderDto,
} from '@rental-hub/api-client';
import DateTimeField from '../../components/DateTimeField';
import { Selector, TextArea } from '../../components/FieldControls';
import popupStyles from '../../styles/popup.module.css';
import WorkOrderApartmentPicker from './WorkOrderApartmentPicker';
import WorkOrderRoomField, {
  type WorkOrderRoomOption,
} from './WorkOrderRoomField';

type Values = Omit<CreateWorkOrderDto, 'type'> & {
  type: CreateWorkOrderDto['type'][];
};

/** 登记统一工单，并按类型和房间生成可编辑的默认事项。 */
export default function WorkOrderCreatePopup({
  initialType,
  initialApartmentId,
  pending,
  onClose,
  onSubmit,
}: {
  initialType: CreateWorkOrderDto['type'];
  initialApartmentId?: string;
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CreateWorkOrderDto) => void;
}) {
  const [form] = Form.useForm<Values>();
  const [selectedRooms, setSelectedRooms] = useState<WorkOrderRoomOption[]>([]);
  const generatedDescription = useRef('');
  const types = Form.useWatch<Values['type']>('type', form);
  const selectedType = types?.[0] ?? initialType;
  const apartmentId =
    Form.useWatch<string>('apartmentId', form) ?? initialApartmentId;
  const close = () => {
    if (!pending) onClose();
  };

  /** 只替换空白或仍由系统生成的事项，保留用户手动编辑的内容。 */
  const updateDefaultDescription = (
    type: CreateWorkOrderDto['type'],
    rooms: WorkOrderRoomOption[],
  ) => {
    const description = rooms.length
      ? `${workOrderTypeLabels[type]}：${rooms.map(({ roomNo }) => roomNo).join('、')}`
      : '';
    const current = form.getFieldValue('description') as string | undefined;
    if (!current || current === generatedDescription.current)
      form.setFieldValue('description', description);
    generatedDescription.current = description;
  };

  return (
    <Popup
      visible
      onClose={close}
      onMaskClick={close}
      bodyClassName={popupStyles.bottomSheetBody}
    >
      <SheetFormLayout
        title="登记工单"
        onClose={!pending ? close : undefined}
        role="dialog"
        aria-modal="true"
        aria-label="登记工单"
      >
        <SheetForm
          form={form}
          initialValues={{
            type: [initialType],
            apartmentId: initialApartmentId,
            affectsRental: false,
          }}
          onFinish={({ type: [type], ...values }: Values) => {
            if (pending || !type) return;
            onSubmit({ type, ...values });
          }}
          submitAction={
            <ActionButton
              size="small"
              icon={<AddOutline />}
              type="submit"
              color="primary"
              loading={pending}
              disabled={pending}
            >
              登记工单
            </ActionButton>
          }
        >
          <Form.Item name="type" label="工单类型" rules={[{ required: true }]}>
            <Selector
              columns={3}
              options={workOrderTypeOptions}
              onChange={(next) => {
                form.setFieldValue('type', next);
                const type = next[0];
                if (type) updateDefaultDescription(type, selectedRooms);
              }}
            />
          </Form.Item>
          <Form.Item
            name="apartmentId"
            label="公寓"
            rules={[{ required: true }]}
          >
            <WorkOrderApartmentPicker
              onChange={() => {
                form.setFieldValue('roomIds', []);
                setSelectedRooms([]);
                updateDefaultDescription(selectedType, []);
              }}
            />
          </Form.Item>
          {apartmentId && (
            <Form.Item
              name="roomIds"
              label="影响范围（可多选房间）"
              rules={[{ required: true }]}
            >
              <WorkOrderRoomField
                key={apartmentId}
                apartmentId={apartmentId}
                onChange={(roomIds, rooms) => {
                  form.setFieldValue('roomIds', roomIds);
                  setSelectedRooms(rooms);
                  updateDefaultDescription(selectedType, rooms);
                }}
              />
            </Form.Item>
          )}
          <Form.Item
            name="affectsRental"
            label="是否影响出租"
            valuePropName="checked"
            extra="开启后，所选房间在工单完成前不可新签租约。"
          >
            <Switch />
          </Form.Item>
          <Form.Item
            name="expectedCompletionAt"
            label="预期完成时间"
            rules={[{ required: true }]}
          >
            <DateTimeField />
          </Form.Item>
          <Form.Item
            name="description"
            label="具体事项"
            extra="已根据工单类型和房间生成默认文本，可按需修改。"
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea
              rows={3}
              maxLength={1000}
              placeholder="描述需要解决的问题和完成要求"
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
