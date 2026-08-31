import {
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Table,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerCreate,
  useApartmentsControllerList,
  useApartmentsControllerRemove,
  useApartmentsControllerUpdate,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import type { Apartment, MasterLease } from '@rental-hub/api-client';
import { EnumStatusTag, PageCard, PageHeader } from '../../components';
import {
  APARTMENT_OPERATION_STATUS,
  APARTMENT_STATUS,
} from '../../constants/enums';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface ApartmentForm {
  name: string;
  address: string;
  floors?: number;
}

export default function ApartmentListPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const { data, isLoading, refetch } = useApartmentsControllerList();
  const apartments = data?.data ?? [];

  const { data: masterLeaseData } = useMasterLeasesControllerList({
    pageSize: 1000,
  });
  const currentMasterLeaseMap = (() => {
    const map = new Map<string, MasterLease>();
    for (const lease of masterLeaseData?.data?.items ?? []) {
      const existing = map.get(lease.apartmentId);
      if (!existing) {
        map.set(lease.apartmentId, lease);
        continue;
      }
      // 优先保留生效中的合同；否则保留创建时间更近的
      if (
        lease.status === 'ACTIVE' ||
        (existing.status !== 'ACTIVE' && lease.createdAt > existing.createdAt)
      ) {
        map.set(lease.apartmentId, lease);
      }
    }
    return map;
  })();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Apartment | null>(null);
  const [form] = Form.useForm<ApartmentForm>();

  const createMutation = useApartmentsControllerCreate({
    mutation: {
      onSuccess: () => {
        message.success('创建成功');
        closeModal();
        void refetch();
      },
      onError: showError,
    },
  });

  const updateMutation = useApartmentsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('保存成功');
        closeModal();
        void refetch();
      },
      onError: showError,
    },
  });

  const removeMutation = useApartmentsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('删除成功');
        void refetch();
      },
      onError: showError,
    },
  });

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    form.resetFields();
  };

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = (record: Apartment) => {
    setEditing(record);
    form.setFieldsValue({
      name: record.name,
      address: record.address,
      floors: record.floors ?? undefined,
    });
    setModalOpen(true);
  };

  const onSubmit = (values: ApartmentForm) => {
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: values });
    } else {
      createMutation.mutate({ data: values });
    }
  };

  const columns: ColumnsType<Apartment> = [
    {
      title: '名称',
      dataIndex: 'name',
      render: (name: string, record) => (
        <Link to={`/apartments/${record.id}`}>{name}</Link>
      ),
    },
    { title: '地址', dataIndex: 'address' },
    {
      title: '楼层数',
      dataIndex: 'floors',
      width: 100,
      render: (floors: number | null | undefined) => floors ?? '-',
    },
    {
      title: '房间数',
      key: 'roomCount',
      width: 100,
      render: (_, record) => record.rooms?.length ?? 0,
    },
    {
      title: '空置数',
      key: 'vacantCount',
      width: 100,
      render: (_, record) =>
        record.rooms?.filter((room) => room.status === 'VACANT').length ?? 0,
    },
    {
      title: '合同状态',
      dataIndex: 'status',
      width: 120,
      render: (value: string) => (
        <EnumStatusTag map={APARTMENT_STATUS} value={value} />
      ),
    },
    {
      title: '经营状态',
      dataIndex: 'operationStatus',
      width: 100,
      render: (value: string) => (
        <EnumStatusTag map={APARTMENT_OPERATION_STATUS} value={value} />
      ),
    },
    {
      title: '房东',
      key: 'landlord',
      width: 120,
      render: (_, record) => {
        const lease = currentMasterLeaseMap.get(record.id);
        return lease?.landlord?.name ?? '未签约';
      },
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      width: 120,
      render: (value: string) => formatDate(value),
    },
    {
      title: '操作',
      key: 'actions',
      width: 200,
      render: (_, record) => {
        const lease = currentMasterLeaseMap.get(record.id);
        return (
          <Space>
            <Button
              type="link"
              size="small"
              icon={<FileTextOutlined />}
              onClick={() => {
                if (lease) {
                  void navigate(`/master-leases/${lease.id}`);
                } else {
                  void navigate('/master-leases');
                }
              }}
            >
              拿房合同
            </Button>
            <Button
              type="link"
              size="small"
              icon={<EditOutlined />}
              onClick={() => openEdit(record)}
            >
              编辑
            </Button>
            <Popconfirm
              title="确认删除该公寓？"
              description="删除后不可恢复"
              okText="删除"
              cancelText="取消"
              onConfirm={() => removeMutation.mutate({ id: record.id })}
            >
              <Button type="link" size="small" danger icon={<DeleteOutlined />}>
                删除
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="公寓管理"
        sub="管理整租公寓（拿房）与分租房间（出租），维护楼层与地址信息。"
        actions={
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建公寓
          </Button>
        }
      />
      <PageCard>
        <Table<Apartment>
          rowKey="id"
          loading={isLoading}
          dataSource={apartments}
          columns={columns}
          pagination={{ pageSize: 20, showTotal: (t) => `共 ${t} 条` }}
        />
      </PageCard>
      <Modal
        title={editing ? '编辑公寓' : '新建公寓'}
        open={modalOpen}
        onCancel={closeModal}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        destroyOnHidden
        okText="保存"
        cancelText="取消"
      >
        <Form<ApartmentForm> form={form} layout="vertical" onFinish={onSubmit}>
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, message: '请输入公寓名称' }]}
          >
            <Input placeholder="请输入公寓名称" />
          </Form.Item>
          <Form.Item
            name="address"
            label="地址"
            rules={[{ required: true, message: '请输入地址' }]}
          >
            <Input placeholder="请输入公寓地址" />
          </Form.Item>
          <Form.Item name="floors" label="楼层数">
            <InputNumber
              min={1}
              precision={0}
              style={{ width: '100%' }}
              placeholder="可选"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
