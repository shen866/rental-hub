import { Alert, DatePicker, Form, Input, Modal, Select } from 'antd';
import type { Dayjs } from 'dayjs';
import { useState } from 'react';
import {
  useApartmentsControllerListOptions,
  useRoomsControllerListOptions,
  workOrderTypeOptions,
  type CreateWorkOrderDto,
} from '@rental-hub/api-client';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';

type Values = Pick<
  CreateWorkOrderDto,
  'type' | 'description' | 'apartmentId' | 'assignee'
> & {
  roomId?: string;
  roomIds?: string[];
  dates?: [Dayjs, Dayjs];
};

/** 先选工单类型，再填写单房间事项或多房间施工计划。 */
export default function WorkOrderCreateModal({
  initialType,
  canCreateRenovation,
  pending,
  onClose,
  onSubmit,
}: {
  initialType: CreateWorkOrderDto['type'];
  canCreateRenovation: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CreateWorkOrderDto) => void;
}) {
  const [form] = Form.useForm<Values>();
  const type = Form.useWatch('type', form) ?? initialType;
  const apartmentId = Form.useWatch('apartmentId', form);
  const renovation = type === 'RENOVATION';
  const [keyword, setKeyword] = useState('');
  const apartments = useApartmentsControllerListOptions(
    { pageSize: DICTIONARY_PAGE_SIZE },
    { query: { enabled: renovation } },
  );
  const rooms = useRoomsControllerListOptions(
    {
      apartmentId: renovation ? apartmentId : undefined,
      pageSize: DICTIONARY_PAGE_SIZE,
      keyword: keyword.trim() || undefined,
    },
    { query: { enabled: !renovation || !!apartmentId } },
  );
  const roomOptions = (rooms.data?.data.items ?? []).map(
    ({ id, apartmentName, roomNo }) => ({
      value: id,
      label: renovation ? roomNo : `${apartmentName} · ${roomNo}`,
    }),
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
        initialValues={{ type: initialType }}
        onFinish={(values) => {
          if (pending) return;
          const { type, description, assignee } = values;
          if (type === 'RENOVATION' && values.dates && values.roomIds) {
            onSubmit({
              type,
              description,
              assignee,
              apartmentId: values.apartmentId,
              roomIds: values.roomIds,
              startDate: values.dates[0].format('YYYY-MM-DD'),
              endDate: values.dates[1].format('YYYY-MM-DD'),
            });
          } else if (type !== 'RENOVATION' && values.roomId) {
            onSubmit({ type, description, assignee, roomIds: [values.roomId] });
          }
        }}
      >
        <Form.Item name="type" label="工单类型" rules={[{ required: true }]}>
          <Select
            options={workOrderTypeOptions.filter(
              ({ value }) => canCreateRenovation || value !== 'RENOVATION',
            )}
            onChange={() => setKeyword('')}
          />
        </Form.Item>
        {renovation && (
          <Form.Item
            name="apartmentId"
            label="施工公寓"
            rules={[{ required: true }]}
          >
            <Select
              loading={apartments.isLoading}
              placeholder="选择施工公寓"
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
        )}
        <Form.Item
          name={renovation ? 'roomIds' : 'roomId'}
          key={type}
          label={renovation ? '施工房间' : '房间'}
          rules={[{ required: true }]}
        >
          <Select
            mode={renovation ? 'multiple' : undefined}
            disabled={renovation && !apartmentId}
            placeholder={
              renovation && !apartmentId ? '请先选择施工公寓' : '按房间号搜索'
            }
            loading={rooms.isFetching}
            showSearch={{ filterOption: false, onSearch: setKeyword }}
            options={roomOptions}
            notFoundContent={rooms.isError ? '房间加载失败' : '没有匹配的房间'}
          />
        </Form.Item>
        <Form.Item
          name="description"
          label={renovation ? '装修事项' : '工单事项'}
          rules={[{ required: true, whitespace: true }]}
        >
          <Input.TextArea
            rows={3}
            maxLength={1000}
            placeholder={
              renovation ? '例如：3 楼卫生间翻新' : '例如：卫生间水龙头漏水'
            }
          />
        </Form.Item>
        <Form.Item
          name="assignee"
          label={renovation ? '施工负责人（选填）' : '执行人（选填）'}
          extra={renovation ? undefined : '填写后直接派单'}
        >
          <Input maxLength={100} />
        </Form.Item>
        {renovation && (
          <>
            <Form.Item
              name="dates"
              label="施工日期"
              rules={[{ required: true }]}
            >
              <DatePicker.RangePicker />
            </Form.Item>
            <Alert
              type="info"
              showIcon
              title="确认开工后，所选房间在施工日期内不可新签重叠租期。"
            />
          </>
        )}
      </Form>
    </Modal>
  );
}
