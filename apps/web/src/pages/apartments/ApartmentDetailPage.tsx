import {
  DeleteOutlined,
  EditOutlined,
  MinusCircleOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import {
  App,
  Button,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  useApartmentsControllerBatchCreateRooms,
  useApartmentsControllerDeliver,
  useApartmentsControllerGetById,
  useApartmentsControllerUpdateOperationStatus,
  useMasterLeasesControllerList,
  useMetersControllerCreate,
  useMetersControllerList,
  useMetersControllerRemove,
  useRoomsControllerRemove,
  useRoomsControllerUpdate,
} from '@rental-hub/api-client';
import type {
  BatchRoomItemDto,
  Meter,
  Room,
  UpdateRoomDto,
} from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag } from '../../components';
import {
  APARTMENT_OPERATION_STATUS,
  APARTMENT_STATUS,
  enumOptions,
  LEASE_STATUS,
  METER_TYPE,
  ROOM_FURNISHING,
  ROOM_LAYOUT,
  ROOM_STATUS,
} from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

const SCOPE_LABEL: Record<string, string> = {
  ROOM: '房间',
  APARTMENT: '整栋',
};

interface RoomForm {
  roomNo: string;
  layout: string;
  area?: number;
  floor?: number;
  furnishings?: string[];
  targetRent?: number;
  status?: string;
}

interface BatchRoomsForm {
  rooms: BatchRoomItemDto[];
}

interface MeterForm {
  scope: 'ROOM' | 'APARTMENT';
  type: 'WATER' | 'POWER';
  roomId?: string;
  code?: string;
  multiplier?: number;
  initialValue?: number;
}

export default function ApartmentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const {
    data: apartmentResp,
    isLoading,
    refetch,
  } = useApartmentsControllerGetById(id);
  const apartment =
    apartmentResp?.status === 200 ? apartmentResp.data : undefined;
  const rooms = apartment?.rooms ?? [];

  const {
    data: metersResp,
    isLoading: metersLoading,
    refetch: refetchMeters,
  } = useMetersControllerList(id);
  const meters = metersResp?.data ?? [];

  const { data: masterLeaseData } = useMasterLeasesControllerList({
    apartmentId: id,
    pageSize: 1000,
  });
  const currentMasterLease = (() => {
    const leases = masterLeaseData?.data?.items ?? [];
    return (
      leases.find((lease) => lease.status === 'ACTIVE') ??
      leases.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ??
      null
    );
  })();

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchForm] = Form.useForm<BatchRoomsForm>();

  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [roomForm] = Form.useForm<RoomForm>();

  const [meterModalOpen, setMeterModalOpen] = useState(false);
  const [meterForm] = Form.useForm<MeterForm>();
  const meterScope = Form.useWatch('scope', meterForm);

  const batchCreateMutation = useApartmentsControllerBatchCreateRooms({
    mutation: {
      onSuccess: (resp) => {
        const created = resp.status === 201 ? resp.data.length : 0;
        message.success(`批量创建成功，新增 ${created} 间`);
        setBatchOpen(false);
        batchForm.resetFields();
        void refetch();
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
        void refetch();
      },
      onError: showError,
    },
  });

  const removeRoomMutation = useRoomsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('删除成功');
        void refetch();
      },
      onError: showError,
    },
  });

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

  const deliverMutation = useApartmentsControllerDeliver({
    mutation: {
      onSuccess: () => {
        message.success('交付确认成功');
        void refetch();
      },
      onError: showError,
    },
  });

  const operationStatusMutation = useApartmentsControllerUpdateOperationStatus({
    mutation: {
      onSuccess: () => {
        message.success('经营状态更新成功');
        void refetch();
      },
      onError: showError,
    },
  });

  const canEditRooms = apartment
    ? ['DRAFT', 'PENDING_DELIVERY', 'DELIVERY_OVERDUE', 'DELIVERED'].includes(
        apartment.status,
      )
    : false;
  const canDeliver =
    apartment?.status === 'PENDING_DELIVERY' ||
    apartment?.status === 'DELIVERY_OVERDUE';
  const canToggleRenovating = apartment?.status === 'DELIVERED';
  const isRenovating = apartment?.operationStatus === 'RENOVATING';

  const openEditRoom = (record: Room) => {
    setEditingRoom(record);
    roomForm.setFieldsValue({
      roomNo: record.roomNo,
      layout: record.layout,
      area: record.area ?? undefined,
      floor: record.floor ?? undefined,
      furnishings: record.furnishings ?? [],
      targetRent: record.targetRent ?? undefined,
      status: record.status,
    });
    setRoomModalOpen(true);
  };

  const onSubmitRoom = (values: RoomForm) => {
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
      status: values.status as UpdateRoomDto['status'],
    };
    updateRoomMutation.mutate({ id: editingRoom.id, data });
  };

  const onSubmitBatch = (values: BatchRoomsForm) => {
    batchCreateMutation.mutate({ id, data: { rooms: values.rooms } });
  };

  const onSubmitMeter = (values: MeterForm) => {
    createMeterMutation.mutate({
      apartmentId: id,
      data: {
        scope: values.scope,
        type: values.type,
        roomId: values.scope === 'ROOM' ? values.roomId : undefined,
        code: values.code || undefined,
        multiplier: values.multiplier,
        initialValue: values.initialValue,
      },
    });
  };

  const roomColumns: ColumnsType<Room> = [
    { title: '房号', dataIndex: 'roomNo', width: 100 },
    { title: '户型', dataIndex: 'layout', width: 120 },
    {
      title: '面积(㎡)',
      dataIndex: 'area',
      width: 100,
      render: (value: number | null | undefined) => value ?? '-',
    },
    {
      title: '楼层',
      dataIndex: 'floor',
      width: 80,
      render: (value: number | null | undefined) => value ?? '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value: string) => (
        <EnumStatusTag map={ROOM_STATUS} value={value} />
      ),
    },
    {
      title: '目标租金',
      dataIndex: 'targetRent',
      width: 110,
      render: (value: number | null | undefined) => formatAmount(value),
    },
    {
      title: '配置',
      dataIndex: 'furnishings',
      render: (value: string[] | null | undefined) =>
        value?.length ? value.join('、') : '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            disabled={!canEditRooms}
            onClick={() => openEditRoom(record)}
          >
            编辑
          </Button>
          <Popconfirm
            title="确认删除该房间？"
            okText="删除"
            cancelText="取消"
            disabled={!canEditRooms}
            onConfirm={() => removeRoomMutation.mutate({ id: record.id })}
          >
            <Button
              type="link"
              size="small"
              danger
              disabled={!canEditRooms}
              icon={<DeleteOutlined />}
            >
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const meterColumns: ColumnsType<Meter> = [
    {
      title: '范围',
      dataIndex: 'scope',
      width: 90,
      render: (value: string) => SCOPE_LABEL[value] ?? value,
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 90,
      render: (value: string) => (
        <EnumStatusTag map={METER_TYPE} value={value} />
      ),
    },
    {
      title: '关联房间',
      key: 'room',
      width: 110,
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
    { title: '表号', dataIndex: 'code' },
    { title: '倍率', dataIndex: 'multiplier', width: 80 },
    { title: '初始读数', dataIndex: 'initialValue', width: 100 },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      render: (_, record) => (
        <Popconfirm
          title="确认删除该表计？"
          okText="删除"
          cancelText="取消"
          onConfirm={() =>
            removeMeterMutation.mutate({ apartmentId: id, meterId: record.id })
          }
        >
          <Button type="link" size="small" danger icon={<DeleteOutlined />}>
            删除
          </Button>
        </Popconfirm>
      ),
    },
  ];

  if (isLoading && !apartment) {
    return <Spin style={{ display: 'block', margin: '120px auto' }} />;
  }
  if (!apartment) {
    return (
      <div className="ux-card" style={{ padding: 40, textAlign: 'center' }}>
        公寓不存在或已被删除
      </div>
    );
  }

  return (
    <div>
      <DetailHeader
        avatarText={apartment.name?.[0] ?? '寓'}
        title={apartment.name}
        sub={
          <>
            {apartment.address ?? '暂无地址'} · 共 {apartment.floors ?? '-'} 层
            · {rooms.length} 间房（空置{' '}
            {rooms.filter((room) => room.status === 'VACANT').length} 间）
          </>
        }
        tags={
          <>
            <EnumStatusTag map={APARTMENT_STATUS} value={apartment.status} />
            <EnumStatusTag
              map={APARTMENT_OPERATION_STATUS}
              value={apartment.operationStatus}
            />
          </>
        }
        actions={
          <Space>
            {canDeliver && (
              <Button
                type="primary"
                size="small"
                loading={deliverMutation.isPending}
                onClick={() => deliverMutation.mutate({ id })}
              >
                确认交付
              </Button>
            )}
            {canToggleRenovating && (
              <Button
                size="small"
                loading={operationStatusMutation.isPending}
                onClick={() =>
                  operationStatusMutation.mutate({
                    id,
                    data: {
                      operationStatus: isRenovating ? 'NORMAL' : 'RENOVATING',
                    },
                  })
                }
              >
                {isRenovating ? '恢复经营' : '标记装修中'}
              </Button>
            )}
          </Space>
        }
        onBack={() => void navigate(-1)}
      />

      <Tabs
        items={[
          {
            key: 'overview',
            label: '概览',
            children: (
              <Descriptions column={3}>
                <Descriptions.Item label="名称">
                  {apartment.name ?? '-'}
                </Descriptions.Item>
                <Descriptions.Item label="地址">
                  {apartment.address ?? '-'}
                </Descriptions.Item>
                <Descriptions.Item label="楼层数">
                  {apartment.floors ?? '-'}
                </Descriptions.Item>
                <Descriptions.Item label="房间数">
                  {rooms.length}
                </Descriptions.Item>
                <Descriptions.Item label="空置数">
                  {rooms.filter((room) => room.status === 'VACANT').length}
                </Descriptions.Item>
                <Descriptions.Item label="当前拿房合同">
                  {currentMasterLease ? (
                    <Space size={4}>
                      <Link to={`/master-leases/${currentMasterLease.id}`}>
                        {currentMasterLease.landlord?.name ?? '-'}
                      </Link>
                      <EnumStatusTag
                        map={LEASE_STATUS}
                        value={currentMasterLease.status}
                      />
                    </Space>
                  ) : (
                    <Link to="/master-leases">未签约，去签约</Link>
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="创建时间">
                  {formatDate(apartment.createdAt)}
                </Descriptions.Item>
              </Descriptions>
            ),
          },
          {
            key: 'rooms',
            label: '房间',
            children: (
              <>
                <div style={{ marginBottom: 16, textAlign: 'right' }}>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    disabled={!canEditRooms}
                    onClick={() => setBatchOpen(true)}
                  >
                    批量建房
                  </Button>
                </div>
                <Table<Room>
                  rowKey="id"
                  dataSource={rooms}
                  columns={roomColumns}
                  pagination={{ pageSize: 20 }}
                />
              </>
            ),
          },
          {
            key: 'meters',
            label: '表计',
            children: (
              <>
                <div style={{ marginBottom: 16, textAlign: 'right' }}>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    disabled={!canEditRooms}
                    onClick={() => setMeterModalOpen(true)}
                  >
                    新增表计
                  </Button>
                </div>
                <Table<Meter>
                  rowKey="id"
                  loading={metersLoading}
                  dataSource={meters}
                  columns={meterColumns}
                  pagination={{ pageSize: 20 }}
                />
              </>
            ),
          },
        ]}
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
        <Form<BatchRoomsForm>
          form={batchForm}
          onFinish={onSubmitBatch}
          preserve={false}
          initialValues={{ rooms: [{}] }}
        >
          <Form.List name="rooms">
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <Space
                    key={field.key}
                    align="baseline"
                    wrap
                    style={{ display: 'flex', marginBottom: 8 }}
                  >
                    <Form.Item
                      name={[field.name, 'roomNo']}
                      rules={[{ required: true, message: '请输入房号' }]}
                    >
                      <Input placeholder="请输入房号" style={{ width: 110 }} />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'layout']}
                      rules={[{ required: true, message: '请选择户型' }]}
                    >
                      <Select
                        placeholder="请选择户型"
                        style={{ width: 130 }}
                        options={enumOptions(ROOM_LAYOUT)}
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, 'area']}>
                      <InputNumber
                        min={0}
                        precision={2}
                        placeholder="请输入面积"
                        style={{ width: 110 }}
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, 'floor']}>
                      <InputNumber
                        precision={0}
                        placeholder="请输入楼层"
                        style={{ width: 90 }}
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, 'targetRent']}>
                      <InputNumber
                        min={0}
                        precision={2}
                        placeholder="请输入目标租金"
                        style={{ width: 120 }}
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, 'furnishings']}>
                      <Select
                        mode="multiple"
                        placeholder="请选择配置"
                        style={{ width: 180 }}
                        options={enumOptions(ROOM_FURNISHING)}
                        maxTagCount="responsive"
                      />
                    </Form.Item>
                    <MinusCircleOutlined onClick={() => remove(field.name)} />
                  </Space>
                ))}
                <Button
                  type="dashed"
                  block
                  icon={<PlusOutlined />}
                  onClick={() => add()}
                >
                  添加一行
                </Button>
              </>
            )}
          </Form.List>
        </Form>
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
        <Form<RoomForm>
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
          <Form.Item
            name="layout"
            label="户型"
            rules={[{ required: true, message: '请选择户型' }]}
          >
            <Select placeholder="请选择户型" options={enumOptions(ROOM_LAYOUT)} />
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
          <Form.Item name="status" label="状态">
            <Select options={enumOptions(ROOM_STATUS)} />
          </Form.Item>
        </Form>
      </Modal>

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
        <Form<MeterForm>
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
          <Form.Item name="multiplier" label="倍率">
            <InputNumber
              min={0}
              style={{ width: '100%' }}
              placeholder="可选，缺省 1"
            />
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
    </div>
  );
}
