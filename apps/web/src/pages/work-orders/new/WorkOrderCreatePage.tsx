import { AddOutline, CalendarOutline } from 'antd-mobile-icons';
import { TextArea, Toast, Switch, DatePicker } from 'antd-mobile';
import { useRef, useState } from 'react';
import {
  useWorkOrderMutations,
  workOrderTypeLabels,
  workOrderTypeOptions,
  type CreateWorkOrderDto,
  type RoomOptionDto,
} from '@rental-hub/api-client';
import dayjs from 'dayjs';
import Selector from '../../../components/Selector';
import Form from '../../../components/Form';
import DetailPageLayout from '../../../components/DetailPageLayout/DetailPageLayout';
import { useSearchParams } from 'react-router-dom';
import { workOrderCreate } from '../../../lib/navigation';
import { getErrorMessage } from '../../../lib/format';
import { hasPermission } from '../../../lib/permissions';
import { useAuth } from '../../../auth/AuthContext';
import usePageBack from '../../../hooks/usePageBack';
import ApartmentPicker from '../../apartments/ApartmentPicker';
import WorkOrderRoomField from './WorkOrderRoomField';

type Values = Omit<CreateWorkOrderDto, 'type' | 'expectedCompletionAt'> & {
  type: CreateWorkOrderDto['type'][];
  expectedCompletionAt: Date;
};

/** 登记统一工单，并按类型和房间生成可编辑的默认事项。 */
export default function WorkOrderCreatePage() {
  const { user, apartment } = useAuth();
  const [params] = useSearchParams();
  const goBack = usePageBack();
  const [form] = Form.useForm<Values>();
  const [selectingTime, setSelectingTime] = useState(false);
  const [selectedRooms, setSelectedRooms] = useState<RoomOptionDto[]>([]);
  const generatedDescription = useRef('');
  const [initialType] = useState(
    () =>
      workOrderTypeOptions.find(({ value }) => value === params.get('type'))
        ?.value ?? 'REPAIR',
  );
  const [initialApartmentId] = useState(
    () => apartment?.apartmentId ?? params.get('apartmentId') ?? undefined,
  );
  const canCreate = workOrderCreate.every((permission) =>
    hasPermission(user, permission),
  );
  const mutations = useWorkOrderMutations({
    onSuccess: (message) => {
      Toast.show({ icon: 'success', content: message });
      goBack('/work-orders');
    },
    onError: (error) =>
      Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
  });
  const pending = mutations.create.isPending;
  const types = Form.useWatch<Values['type']>('type', form);
  const selectedType = types?.[0] ?? initialType;
  const apartmentId =
    Form.useWatch<string>('apartmentId', form) ?? initialApartmentId;
  /** 只替换空白或仍由系统生成的事项，保留用户手动编辑的内容。 */
  const updateDefaultDescription = (
    type: CreateWorkOrderDto['type'],
    rooms: RoomOptionDto[],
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
    <DetailPageLayout desktopDrawer title="创建工单" back="/work-orders">
      {canCreate ? (
        <Form
          className="card-frame bg-surface py-3"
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
            mutations.create.mutate({
              data: {
                type,
                ...values,
                apartmentId: apartment?.apartmentId ?? values.apartmentId,
                expectedCompletionAt: expectedCompletionAt.toISOString(),
              },
            });
          }}
          footer={
            <Form.Submit
              size="middle"
              block

              color="primary"
              loading={pending}
              disabled={pending}
            >
              <AddOutline aria-hidden="true" />
              创建工单
            </Form.Submit>
          }
        >
          <Form.Section title="工单范围">
            <Form.Item
              name="type"
              label="工单类型"
              rules={[{ required: true }]}
            >
              <Selector
                className="field-selector"
                columns={3}
                options={workOrderTypeOptions}
                onChange={(next) => {
                  form.setFieldValue('type', next);
                  const type = next[0];
                  if (type) updateDefaultDescription(type, selectedRooms);
                }}
              />
            </Form.Item>
            {apartment ? (
              <Form.Item label="办理地点">
                {[apartment.name, apartment.address]
                  .filter(Boolean)
                  .join(' · ')}
              </Form.Item>
            ) : (
              <Form.Item
                name="apartmentId"
                label="公寓"
                rules={[{ required: true }]}
              >
                <ApartmentPicker
                  onChange={() => {
                    form.setFieldValue('roomIds', []);
                    setSelectedRooms([]);
                    updateDefaultDescription(selectedType, []);
                  }}
                />
              </Form.Item>
            )}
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
          </Form.Section>
          <Form.Section title="办理要求">
            <Form.Item
              name="expectedCompletionAt"
              trigger="onConfirm"
              label="预期完成时间"
              rules={[{ required: true }]}
            >
              <DatePicker
                precision="minute"
                className="[:root_&]:h-[min(300px,calc(75dvh_-_env(safe-area-inset-bottom,0px)))]"
                visible={selectingTime}
                onClose={() => setSelectingTime(false)}
              >
                {(date) => (
                  <button
                    type="button"
                    className="field-trigger"
                    aria-haspopup="dialog"
                    aria-expanded={selectingTime}
                    aria-label={
                      date
                        ? `选择时间，当前 ${dayjs(date).format('YYYY-MM-DD HH:mm')}`
                        : '请选择时间'
                    }
                    onClick={() => setSelectingTime(true)}
                  >
                    <span className="overflow-hidden whitespace-nowrap text-ellipsis">
                      {date
                        ? dayjs(date).format('YYYY-MM-DD HH:mm')
                        : '请选择时间'}
                    </span>
                    <CalendarOutline aria-hidden="true" />
                  </button>
                )}
              </DatePicker>
            </Form.Item>
            <Form.Item
              name="description"
              label="具体事项"
              description="选择房间后自动填写，可修改。"
              rules={[{ required: true, whitespace: true }]}
            >
              <TextArea
                className="field-textarea"
                rows={3}
                maxLength={1000}
                showCount
                placeholder="描述需要解决的问题和完成要求"
              />
            </Form.Item>
          </Form.Section>
        </Form>
      ) : (
        <p>当前账号没有创建工单的权限。</p>
      )}
    </DetailPageLayout>
  );
}
