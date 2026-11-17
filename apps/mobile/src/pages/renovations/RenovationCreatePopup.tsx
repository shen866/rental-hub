import { Button, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRoomsControllerListOptions,
  useRenovationsControllerCreate,
  type CreateRenovationDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';
import popupStyles from '../../styles/popup.module.css';
import layoutStyles from '../../styles/layout.module.css';
import RenovationApartmentPicker from './RenovationApartmentPicker';

/** 在当前公寓内选择影响房间和日期，保存施工计划。 */
export default function RenovationCreatePopup({
  initialApartmentId,
  onClose,
}: {
  initialApartmentId: string;
  onClose: () => void;
}) {
  const [apartmentId, setApartmentId] = useState(initialApartmentId);
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const rooms = useRoomsControllerListOptions(
    { apartmentId, pageSize: 1000 },
    { query: { enabled: !!apartmentId } },
  );
  const create = useRenovationsControllerCreate({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries();
        onClose();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const roomOptions = (rooms.data?.data.items ?? []).map((room) => ({
    label: room.roomNo,
    value: room.id,
  }));
  const close = () => {
    if (!create.isPending) onClose();
  };
  return (
    <Popup
      visible
      onClose={close}
      onMaskClick={close}
      showCloseButton={!create.isPending}
      destroyOnClose
      bodyClassName={`${popupStyles.bottomSheetBody}`}
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>创建装修或维护工程</h2>
        <div className={layoutStyles.listContent}>
          <RenovationApartmentPicker
            value={apartmentId}
            onChange={(id) => {
              if (id === apartmentId) return;
              form.setFieldValue('roomIds', []);
              setApartmentId(id);
            }}
          />
          {apartmentId && (
            <AsyncContent
              loading={rooms.isLoading}
              error={rooms.data ? null : rooms.error}
              empty={!roomOptions.length}
              emptyDescription="请先在当前公寓添加房间。"
              onRetry={() => void rooms.refetch()}
            >
              <Form
                form={form}
                onFinish={(
                  values: Omit<CreateRenovationDto, 'apartmentId'>,
                ) => {
                  if (!create.isPending)
                    create.mutate({ data: { ...values, apartmentId } });
                }}
                footer={
                  <Button
                    block
                    color="primary"
                    type="submit"
                    loading={create.isPending}
                    disabled={create.isPending}
                  >
                    保存工程
                  </Button>
                }
              >
                <Form.Item
                  name="title"
                  label="工程名称"
                  rules={[{ required: true }]}
                >
                  <Input />
                </Form.Item>
                <Form.Item
                  name="roomIds"
                  label="影响房间（可多选）"
                  rules={[{ required: true }]}
                >
                  <Selector multiple columns={3} options={roomOptions} />
                </Form.Item>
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
                  <DateField />
                </Form.Item>
              </Form>
            </AsyncContent>
          )}
        </div>
      </div>
    </Popup>
  );
}
