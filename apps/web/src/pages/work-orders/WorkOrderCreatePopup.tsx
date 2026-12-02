import { AddOutline, CalendarOutline } from 'antd-mobile-icons';
import {
  Selector,
  TextArea,
  Button,
  Form,
  Popup,
  Switch,
  DatePicker,
} from 'antd-mobile';
import { useRef, useState } from 'react';
import {
  workOrderTypeLabels,
  workOrderTypeOptions,
  type CreateWorkOrderDto,
} from '@rental-hub/api-client';
import dayjs from 'dayjs';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import WorkOrderApartmentPicker from './WorkOrderApartmentPicker';
import WorkOrderRoomField, {
  type WorkOrderRoomOption,
} from './WorkOrderRoomField';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

type Values = Omit<CreateWorkOrderDto, 'type' | 'expectedCompletionAt'> & {
  type: CreateWorkOrderDto['type'][];
  expectedCompletionAt: Date;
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
  const [selectingTime, setSelectingTime] = useState(false);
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
          onFinish={({
            type: [type],
            expectedCompletionAt,
            ...values
          }: Values) => {
            if (pending || !type) return;
            onSubmit({
              type,
              ...values,
              expectedCompletionAt: expectedCompletionAt.toISOString(),
            });
          }}
          submitAction={
            <Button
              size="small"
              type="submit"
              color="primary"
              loading={pending}
              disabled={pending}
            >
              <AddOutline aria-hidden="true" />
              登记工单
            </Button>
          }
        >
          <Form.Item name="type" label="工单类型" rules={[{ required: true }]}>
            <Selector
              className={fieldStyles.fieldSelector}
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
            trigger="onConfirm"
            label="预期完成时间"
            rules={[{ required: true }]}
          >
            <DatePicker
              precision="minute"
              className={fieldStyles.wheelPicker}
              visible={selectingTime}
              onClose={() => setSelectingTime(false)}
            >
              {(date) => (
                <Button
                  className={
                    date
                      ? fieldStyles.fieldTrigger
                      : `${fieldStyles.fieldTrigger} ${fieldStyles.isPlaceholder}`
                  }
                  aria-haspopup="dialog"
                  aria-expanded={selectingTime}
                  aria-label={
                    date
                      ? `选择时间，当前 ${dayjs(date).format('YYYY-MM-DD HH:mm')}`
                      : '请选择时间'
                  }
                  onClick={() => setSelectingTime(true)}
                >
                  <span className={fieldStyles.fieldTriggerContent}>
                    <span className={fieldStyles.fieldTriggerValue}>
                      {date
                        ? dayjs(date).format('YYYY-MM-DD HH:mm')
                        : '请选择时间'}
                    </span>
                    <CalendarOutline aria-hidden="true" />
                  </span>
                </Button>
              )}
            </DatePicker>
          </Form.Item>
          <Form.Item
            name="description"
            label="具体事项"
            extra="已根据工单类型和房间生成默认文本，可按需修改。"
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea
              className={fieldStyles.fieldTextarea}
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
