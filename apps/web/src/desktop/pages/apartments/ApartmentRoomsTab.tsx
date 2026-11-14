import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
} from 'antd';
import { useState } from 'react';
import {
  useApartmentsControllerBatchCreateRooms,
  useRoomsControllerRemove,
  useRoomsControllerUpdate,
} from '@rental-hub/api-client';
import type { Apartment, Room, UpdateRoomDto } from '@rental-hub/api-client';
import { EnumStatusTag, ResizableTable } from '../../components';
import type { ResizableColumnType } from '../../components';
import {
  enumOptions,
  ROOM_FURNISHING,
  ROOM_LAYOUT,
  ROOM_STATUS,
} from '../../constants/enums';
import { formatAmount } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { useStickyTable } from '../../hooks/useStickyScroll';
import BatchRoomsForm from './BatchRoomsForm';
import type { BatchRoomsFormValues } from './BatchRoomsForm';

interface RoomFormValues {
  roomNo: string;
  layout: string;
  area?: number;
  floor?: number;
  furnishings?: string[];
  targetRent?: number;
}

interface ApartmentRoomsTabProps {
  apartment: Apartment;
  /** 是否可编辑房间（由公寓状态决定） */
  canEdit: boolean;
  /** 房间数据变更后回调，用于刷新公寓详情 */
  onChanged: () => void;
}

/** 公寓详情「房间」标签页：房间表格 + 编辑/删除 + 批量建房 */
export default function ApartmentRoomsTab({
  apartment,
  canEdit,
  onChanged,
}: ApartmentRoomsTabProps) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const rooms = apartment.rooms ?? [];

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchForm] = Form.useForm<BatchRoomsFormValues>();

  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [roomForm] = Form.useForm<RoomFormValues>();

  const batchCreateMutation = useApartmentsControllerBatchCreateRooms({
    mutation: {
      onSuccess: (resp) => {
        const created = resp.status === 201 ? resp.data.length : 0;
        message.success(`批量创建成功，新增 ${created} 间`);
        setBatchOpen(false);
        batchForm.resetFields();
        onChanged();
      },
      onError: showError,
    },
  });

  const updateRoomMutation = useRoomsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('保存成功');
        setRoomModalOpen(false);
        setEditingRoom(null);
        roomForm.resetFields();
        onChanged();
      },
      onError: showError,
    },
  });

  const updateAvailabilityMutation = useRoomsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('房间状态已更新');
        onChanged();
      },
      onError: showError,
    },
  });

  const removeRoomMutation = useRoomsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('删除成功');
        onChanged();
      },
      onError: showError,
    },
  });

  const openEditRoom = (record: Room) => {
    setEditingRoom(record);
    roomForm.setFieldsValue({
      roomNo: record.roomNo,
      layout: record.layout,
      area: record.area ?? undefined,
      floor: record.floor ?? undefined,
      furnishings: record.furnishings ?? [],
      targetRent: record.targetRent ?? undefined,
    });
    setRoomModalOpen(true);
  };

  const onSubmitRoom = (values: RoomFormValues) => {
    if (!editingRoom) {
      return;
    }
    const data: UpdateRoomDto = {
      roomNo: values.roomNo,
      layout: values.layout,
      area: values.area,
      floor: values.floor,
      furnishings: values.furnishings,
      targetRent: values.targetRent,
    };
    updateRoomMutation.mutate({ id: editingRoom.id, data });
  };

  const onSubmitBatch = (values: BatchRoomsFormValues) => {
    batchCreateMutation.mutate({
      id: apartment.id,
      data: { rooms: values.rooms },
    });
  };

  const roomColumns: ResizableColumnType<Room>[] = [
    { title: '房号', dataIndex: 'roomNo', width: 90, minWidth: 80 },
    { title: '户型', dataIndex: 'layout', width: 110, minWidth: 90 },
    {
      title: '面积(㎡)',
      dataIndex: 'area',
      width: 90,
      minWidth: 80,
      render: (value: number | null | undefined) => value ?? '-',
    },
    {
      title: '楼层',
      dataIndex: 'floor',
      width: 80,
      minWidth: 70,
      render: (value: number | null | undefined) => value ?? '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      minWidth: 80,
      render: (value: string) => (
        <EnumStatusTag map={ROOM_STATUS} value={value} />
      ),
    },
    {
      title: '目标租金',
      dataIndex: 'targetRent',
      width: 110,
      minWidth: 100,
      render: (value: number | null | undefined) => formatAmount(value),
    },
    {
      title: '配置',
      dataIndex: 'furnishings',
      width: 180,
      minWidth: 120,
      ellipsis: true,
      render: (value: string[] | null | undefined) =>
        value?.length ? value.join('、') : '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: 220,
      minWidth: 200,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          {(record.status === 'PREPARING' ||
            record.status === 'RENOVATING') && (
            <Button
              type="link"
              size="small"
              disabled={!canEdit}
              loading={
                updateAvailabilityMutation.isPending &&
                updateAvailabilityMutation.variables?.id === record.id
              }
              onClick={() =>
                updateAvailabilityMutation.mutate({
                  id: record.id,
                  data: { status: 'VACANT' },
                })
              }
            >
              {record.status === 'RENOVATING' ? '装修完成' : '完成退租整备'}
            </Button>
          )}
          {record.status === 'VACANT' && (
            <Popconfirm
              title="将该房间标记为装修中？"
              description="装修完成前，房间不能签约出租。"
              okText="确认"
              cancelText="取消"
              onConfirm={() =>
                updateAvailabilityMutation.mutate({
                  id: record.id,
                  data: { status: 'RENOVATING' },
                })
              }
            >
              <Button type="link" size="small" disabled={!canEdit}>
                设为装修中
              </Button>
            </Popconfirm>
          )}
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            disabled={!canEdit}
            onClick={() => openEditRoom(record)}
          >
            编辑
          </Button>
          <Popconfirm
            title="确认删除该房间？"
            okText="删除"
            cancelText="取消"
            disabled={!canEdit}
            onConfirm={() => removeRoomMutation.mutate({ id: record.id })}
          >
            <Button
              type="link"
              size="small"
              danger
              disabled={!canEdit}
              icon={<DeleteOutlined />}
            >
              删除
            </Button>
          </Popconfirm>
        </Space>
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
          onClick={() => setBatchOpen(true)}
        >
          批量建房
        </Button>
      </div>
      <ResizableTable<Room>
        rowKey="id"
        dataSource={rooms}
        columns={roomColumns}
        sticky={tableSticky}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="批量建房"
        open={batchOpen}
        onCancel={() => setBatchOpen(false)}
        onOk={() => batchForm.submit()}
        confirmLoading={batchCreateMutation.isPending}
        destroyOnHidden
        width={900}
        okText="创建"
        cancelText="取消"
      >
        <BatchRoomsForm form={batchForm} onFinish={onSubmitBatch} />
      </Modal>

      <Modal
        title="编辑房间"
        open={roomModalOpen}
        onCancel={() => {
          setRoomModalOpen(false);
          setEditingRoom(null);
        }}
        onOk={() => roomForm.submit()}
        confirmLoading={updateRoomMutation.isPending}
        destroyOnHidden
        okText="保存"
        cancelText="取消"
      >
        <Form<RoomFormValues>
          form={roomForm}
          layout="vertical"
          preserve={false}
          onFinish={onSubmitRoom}
        >
          <Form.Item
            name="roomNo"
            label="房号"
            rules={[{ required: true, message: '请输入房号' }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="layout" label="户型（可选）">
            <Select
              placeholder="请选择户型"
              options={enumOptions(ROOM_LAYOUT)}
            />
          </Form.Item>
          <Space style={{ display: 'flex' }} size={16}>
            <Form.Item name="area" label="面积(㎡)">
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="floor" label="楼层">
              <InputNumber precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <Form.Item name="targetRent" label="目标租金(元)">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="furnishings" label="配置">
            <Select
              mode="multiple"
              placeholder="请选择房间配置"
              options={enumOptions(ROOM_FURNISHING)}
              maxTagCount="responsive"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
