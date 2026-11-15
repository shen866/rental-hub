import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerListOptions,
  useRoomsControllerListOptions,
  useRenovationsControllerCreate,
} from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage } from '../../lib/format';

/** 指定装修公寓、影响房间与日期，保存施工计划。 */
export default function RenovationCreatePopup({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const [apartmentId, setApartmentId] = useState('');
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: visible } },
  );
  const rooms = useRoomsControllerListOptions(
    { apartmentId, pageSize: 1000 },
    { query: { enabled: visible && Boolean(apartmentId) } },
  );
  const create = useRenovationsControllerCreate({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries();
        form.resetFields();
        setApartmentId('');
        onClose();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  return (
    <Popup
      visible={visible}
      onClose={onClose}
      onMaskClick={onClose}
      showCloseButton
      destroyOnClose
      bodyClassName="bottom-sheet-body"
    >
      <div className="form-popup">
        <h2 className="popup-title">创建装修工程</h2>
        <Form
          form={form}
          onFinish={(values: {
            title: string;
            apartmentId: string[];
            roomIds: string[];
            startDate: string;
            endDate: string;
          }) =>
            create.mutate({
              data: { ...values, apartmentId: values.apartmentId[0] },
            })
          }
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={create.isPending}
              disabled={create.isPending || rooms.isLoading}
            >
              保存工程
            </Button>
          }
        >
          <Form.Item name="title" label="工程名称" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="apartmentId"
            label="公寓"
            rules={[{ required: true }]}
          >
            <Selector
              className="mobile-selector"
              columns={1}
              options={(apartments.data?.data.items ?? []).map((item) => ({
                label: item.name,
                value: item.id,
              }))}
              onChange={(values) => {
                setApartmentId(values[0] ?? '');
                form.setFieldValue('roomIds', []);
              }}
            />
          </Form.Item>
          <Form.Item
            name="roomIds"
            label="影响房间（可多选）"
            rules={[{ required: true }]}
          >
            <Selector
              className="mobile-selector"
              multiple
              columns={3}
              options={(rooms.data?.data.items ?? []).map((item) => ({
                label: item.roomNo,
                value: item.id,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="startDate"
            label="装修开始日期"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
          <Form.Item
            name="endDate"
            label="装修结束日期（含当天）"
            rules={[{ required: true }]}
          >
            <DateField />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
