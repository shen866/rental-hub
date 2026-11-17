import { DatePicker, Form, Input, Modal, Select, Switch } from 'antd';
import type { Dayjs } from 'dayjs';
import { useState } from 'react';
import {
  useApartmentsControllerListOptions,
  useRoomsControllerListOptions,
  workOrderTypeOptions,
  type CreateWorkOrderDto,
} from '@rental-hub/api-client';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';

type Values = Omit<CreateWorkOrderDto, 'expectedCompletionAt'> & {
  expectedCompletionAt: Dayjs;
};

/** 登记统一工单的影响范围、出租限制和预期完成时间。 */
export default function WorkOrderCreateModal({
  initialType,
  pending,
  onClose,
  onSubmit,
}: {
  initialType: CreateWorkOrderDto['type'];
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CreateWorkOrderDto) => void;
}) {
  const [form] = Form.useForm<Values>();
  const apartmentId = Form.useWatch('apartmentId', form);
  const [keyword, setKeyword] = useState('');
  const apartments = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const rooms = useRoomsControllerListOptions(
    {
      apartmentId,
      pageSize: DICTIONARY_PAGE_SIZE,
      keyword: keyword.trim() || undefined,
    },
    { query: { enabled: !!apartmentId } },
  );

  return (
    <Modal
      title="登记工单"
      open
      onCancel={pending ? undefined : onClose}
      closable={!pending}
      mask={{ closable: !pending }}
      cancelButtonProps={{ disabled: pending }}
      onOk={() => form.submit()}
      okText="登记工单"
      confirmLoading={pending}
    >
      <Form
        form={form}
        layout="vertical"
        disabled={pending}
        preserve={false}
        initialValues={{ type: initialType, affectsRental: false }}
        onFinish={({ expectedCompletionAt, ...values }) => {
          if (pending) return;
          onSubmit({
            ...values,
            expectedCompletionAt: expectedCompletionAt.toISOString(),
          });
        }}
      >
        <Form.Item name="type" label="工单类型" rules={[{ required: true }]}>
          <Select options={workOrderTypeOptions} />
        </Form.Item>
        <Form.Item name="apartmentId" label="公寓" rules={[{ required: true }]}>
          <Select
            loading={apartments.isLoading}
            placeholder="选择公寓"
            showSearch={{ optionFilterProp: 'label' }}
            options={(apartments.data?.data.items ?? []).map(
              ({ id, name }) => ({ value: id, label: name }),
            )}
            onChange={() => {
              setKeyword('');
              form.setFieldValue('roomIds', []);
            }}
            notFoundContent={
              apartments.isError ? '公寓加载失败' : '没有匹配的公寓'
            }
          />
        </Form.Item>
        <Form.Item
          name="roomIds"
          label="影响范围（可多选房间）"
          rules={[{ required: true }]}
        >
          <Select
            mode="multiple"
            disabled={!apartmentId}
            placeholder={apartmentId ? '按房间号搜索' : '请先选择公寓'}
            loading={rooms.isFetching}
            showSearch={{ filterOption: false, onSearch: setKeyword }}
            options={(rooms.data?.data.items ?? []).map(({ id, roomNo }) => ({
              value: id,
              label: roomNo,
            }))}
            notFoundContent={rooms.isError ? '房间加载失败' : '没有匹配的房间'}
          />
        </Form.Item>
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
          <DatePicker showTime style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="description"
          label="具体事项"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input.TextArea
            rows={3}
            maxLength={1000}
            placeholder="描述需要解决的问题和完成要求"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
