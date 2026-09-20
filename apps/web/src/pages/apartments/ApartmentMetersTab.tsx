import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
} from 'antd';
import { useState } from 'react';
import {
  useMetersControllerCreate,
  useMetersControllerList,
  useMetersControllerRemove,
} from '@rental-hub/api-client';
import type { Apartment, Meter } from '@rental-hub/api-client';
import { EnumStatusTag, ResizableTable } from '../../components';
import type { ResizableColumnType } from '../../components';
import { METER_TYPE } from '../../constants/enums';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { useErrorMessage } from '../../lib/http';

const SCOPE_LABEL: Record<string, string> = {
  ROOM: '房间',
  APARTMENT: '整栋',
};

interface MeterFormValues {
  scope: 'ROOM' | 'APARTMENT';
  type: 'WATER' | 'POWER';
  roomId?: string;
  code?: string;
  initialValue?: number;
}

interface ApartmentMetersTabProps {
  apartment: Apartment;
  /** 是否可新增表计（由公寓状态决定） */
  canEdit: boolean;
}

/** 公寓详情「表计」标签页：表计列表 + 新增/删除，自取表计数据 */
export default function ApartmentMetersTab({
  apartment,
  canEdit,
}: ApartmentMetersTabProps) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const rooms = apartment.rooms ?? [];

  const { page, pageSize, pagination } = usePagination();
  const {
    data: metersResp,
    isLoading: metersLoading,
    refetch: refetchMeters,
  } = useMetersControllerList(apartment.id, { page, pageSize });
  const meters = metersResp?.data?.items ?? [];
  const metersTotal = metersResp?.data?.total ?? 0;

  const [meterModalOpen, setMeterModalOpen] = useState(false);
  const [meterForm] = Form.useForm<MeterFormValues>();
  const meterScope = Form.useWatch('scope', meterForm);

  const createMeterMutation = useMetersControllerCreate({
    mutation: {
      onSuccess: () => {
        message.success('创建成功');
        setMeterModalOpen(false);
        meterForm.resetFields();
        void refetchMeters();
      },
      onError: showError,
    },
  });

  const removeMeterMutation = useMetersControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('删除成功');
        void refetchMeters();
      },
      onError: showError,
    },
  });

  const onSubmitMeter = (values: MeterFormValues) => {
    createMeterMutation.mutate({
      apartmentId: apartment.id,
      data: {
        scope: values.scope,
        type: values.type,
        roomId: values.scope === 'ROOM' ? values.roomId : undefined,
        code: values.code || undefined,
        initialValue: values.initialValue,
      },
    });
  };

  const meterColumns: ResizableColumnType<Meter>[] = [
    {
      title: '范围',
      dataIndex: 'scope',
      width: 90,
      minWidth: 80,
      render: (value: string) => SCOPE_LABEL[value] ?? value,
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 90,
      minWidth: 80,
      render: (value: string) => (
        <EnumStatusTag map={METER_TYPE} value={value} />
      ),
    },
    {
      title: '关联房间',
      key: 'room',
      width: 110,
      minWidth: 90,
      render: (_, record) => {
        if (record.scope !== 'ROOM') {
          return '-';
        }
        return (
          record.room?.roomNo ??
          rooms.find((room) => room.id === record.roomId)?.roomNo ??
          '-'
        );
      },
    },
    {
      title: '表号',
      dataIndex: 'code',
      width: 180,
      minWidth: 140,
      ellipsis: true,
    },
    {
      title: '初始读数',
      dataIndex: 'initialValue',
      width: 100,
      minWidth: 90,
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      minWidth: 100,
      fixed: 'right',
      render: (_, record) => (
        <Popconfirm
          title="确认删除该表计？"
          okText="删除"
          cancelText="取消"
          onConfirm={() =>
            removeMeterMutation.mutate({
              apartmentId: apartment.id,
              meterId: record.id,
            })
          }
        >
          <Button type="link" size="small" danger icon={<DeleteOutlined />}>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <>
      <div style={{ marginBottom: 16, textAlign: 'right' }}>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          disabled={!canEdit}
          onClick={() => setMeterModalOpen(true)}
        >
          新增表计
        </Button>
      </div>
      <ResizableTable<Meter>
        rowKey="id"
        loading={metersLoading}
        dataSource={meters}
        columns={meterColumns}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        pagination={{ ...pagination, total: metersTotal }}
      />

      <Modal
        title="新增表计"
        open={meterModalOpen}
        onCancel={() => setMeterModalOpen(false)}
        onOk={() => meterForm.submit()}
        confirmLoading={createMeterMutation.isPending}
        destroyOnHidden
        okText="创建"
        cancelText="取消"
      >
        <Form<MeterFormValues>
          form={meterForm}
          layout="vertical"
          preserve={false}
          onFinish={onSubmitMeter}
          initialValues={{ scope: 'ROOM', type: 'POWER' }}
        >
          <Form.Item name="scope" label="范围" rules={[{ required: true }]}>
            <Radio.Group
              options={[
                { label: '房间', value: 'ROOM' },
                { label: '整栋', value: 'APARTMENT' },
              ]}
              optionType="button"
            />
          </Form.Item>
          {meterScope === 'ROOM' && (
            <Form.Item
              name="roomId"
              label="关联房间"
              rules={[{ required: true, message: '请选择房间' }]}
            >
              <Select
                placeholder="请选择房间"
                options={rooms.map((room) => ({
                  label: room.roomNo,
                  value: room.id,
                }))}
              />
            </Form.Item>
          )}
          <Form.Item name="type" label="类型" rules={[{ required: true }]}>
            <Radio.Group
              options={[
                { label: '水表', value: 'WATER' },
                { label: '电表', value: 'POWER' },
              ]}
              optionType="button"
            />
          </Form.Item>
          <Form.Item name="code" label="表号">
            <Input placeholder="可选，缺省自动生成" />
          </Form.Item>
          <Form.Item name="initialValue" label="初始读数">
            <InputNumber
              min={0}
              precision={2}
              style={{ width: '100%' }}
              placeholder="可选，缺省 0"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
