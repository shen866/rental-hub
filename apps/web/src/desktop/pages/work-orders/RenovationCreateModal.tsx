import { App, DatePicker, Form, Input, Modal, Select } from 'antd';
import type { Dayjs } from 'dayjs';
import {
  useApartmentsControllerListOptions,
  useRoomsControllerListOptions,
  useRenovationsControllerCreate,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useErrorMessage } from '../../lib/http';

type Values = {
  title: string;
  apartmentId: string;
  roomIds: string[];
  dates: [Dayjs, Dayjs];
};

/** 创建独立装修工程，选择房间范围与包含首尾日期的施工期。 */
export default function RenovationCreateModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [form] = Form.useForm<Values>();
  const apartmentId = Form.useWatch('apartmentId', form);
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const showError = useErrorMessage();
  const apartments = useApartmentsControllerListOptions(
    { pageSize: 1000 },
    { query: { enabled: open } },
  );
  const rooms = useRoomsControllerListOptions(
    { apartmentId, pageSize: 1000 },
    { query: { enabled: open && Boolean(apartmentId) } },
  );
  const create = useRenovationsControllerCreate({
    mutation: {
      onSuccess: async () => {
        message.success('装修工程已创建');
        await queryClient.invalidateQueries();
        form.resetFields();
        onClose();
      },
      onError: showError,
    },
  });
  return (
    <Modal
      title="创建装修工程"
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={create.isPending}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(values: Values) =>
          create.mutate({
            data: {
              title: values.title,
              apartmentId: values.apartmentId,
              roomIds: values.roomIds,
              startDate: values.dates[0].format('YYYY-MM-DD'),
              endDate: values.dates[1].format('YYYY-MM-DD'),
            },
          })
        }
      >
        <Form.Item name="title" label="工程名称" rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="apartmentId" label="公寓" rules={[{ required: true }]}>
          <Select
            options={(apartments.data?.data.items ?? []).map((item) => ({
              label: item.name,
              value: item.id,
            }))}
            onChange={() => form.setFieldValue('roomIds', [])}
          />
        </Form.Item>
        <Form.Item name="roomIds" label="影响房间" rules={[{ required: true }]}>
          <Select
            mode="multiple"
            loading={rooms.isLoading}
            options={(rooms.data?.data.items ?? []).map((item) => ({
              label: item.roomNo,
              value: item.id,
            }))}
          />
        </Form.Item>
        <Form.Item
          name="dates"
          label="装修日期（含首尾两日）"
          rules={[{ required: true }]}
        >
          <DatePicker.RangePicker />
        </Form.Item>
      </Form>
    </Modal>
  );
}
