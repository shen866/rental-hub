import { PlusOutlined } from '@ant-design/icons';
import { useId, useState } from 'react';
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  useTenantsControllerList,
  useTenantsControllerCreate,
  useTenantsControllerUpdate,
  useTenantsControllerRemove,
} from '@rental-hub/api-client';
import type {
  Tenant,
  CreateTenantDto,
  UpdateTenantDto,
} from '@rental-hub/api-client';
import { EmptyState, PageCard, PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';

type TenantFormValues = {
  name: string;
  phone: string;
  idNumber?: string;
  note?: string;
};

export default function TenantListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const searchId = useId();
  const pageSize = 20;
  const { data, isLoading, refetch } = useTenantsControllerList({
    keyword: keyword || undefined,
    page,
    pageSize,
  });
  const tenants = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Tenant | null>(null);
  const [form] = Form.useForm<TenantFormValues>();

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
  };

  const createMutation = useTenantsControllerCreate({
    mutation: {
      onSuccess: () => {
        message.success('租客创建成功');
        closeModal();
        void refetch();
      },
      onError: showError,
    },
  });

  const updateMutation = useTenantsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('租客更新成功');
        closeModal();
        void refetch();
      },
      onError: showError,
    },
  });

  const removeMutation = useTenantsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('租客已删除');
        void refetch();
      },
      onError: showError,
    },
  });

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (record: Tenant) => {
    setEditing(record);
    setModalOpen(true);
    form.setFieldsValue({
      name: record.name,
      phone: record.phone,
      idNumber: record.idNumber ?? undefined,
      note: record.note ?? undefined,
    });
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      const dto: UpdateTenantDto = { ...values };
      updateMutation.mutate({ id: editing.id, data: dto });
    } else {
      const dto: CreateTenantDto = { ...values };
      createMutation.mutate({ data: dto });
    }
  };

  const columns: ColumnsType<Tenant> = [
    {
      title: '姓名',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record: Tenant) => (
        <Space>
          {name}
          {record.isPlaceholder && <Tag color="orange">待补录</Tag>}
        </Space>
      ),
    },
    { title: '电话', dataIndex: 'phone', key: 'phone', width: 130 },
    {
      title: '身份证号',
      dataIndex: 'idNumber',
      key: 'idNumber',
      width: 180,
      ellipsis: true,
      render: (v: string | null | undefined) => v ?? '-',
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      ellipsis: true,
      render: (v: string | null | undefined) => v ?? '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          <Button type="link" size="small" onClick={() => openEdit(record)}>
            编辑
          </Button>
          <Popconfirm
            title="确认删除该租客？"
            okText="删除"
            cancelText="取消"
            onConfirm={() => removeMutation.mutate({ id: record.id })}
          >
            <Button type="link" size="small" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="租客管理"
        sub="维护租客档案，签约时可直接从已有档案中选择，无需重复录入。"
        actions={
          <>
            <Input.Search
              id={searchId}
              placeholder="请输入姓名或手机号"
              allowClear
              style={{ width: 240 }}
              onSearch={(value) => {
                setKeyword(value.trim());
                setPage(1);
              }}
            />
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新建租客
            </Button>
          </>
        }
      />
      <PageCard>
        <Table<Tenant>
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={tenants}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: keyword ? (
              <EmptyState text="没有匹配的租客，换个关键词试试" />
            ) : (
              <EmptyState
                icon="🙋"
                text="还没有租客，录入租客信息后会显示在这里"
                action={
                  <Button type="primary" onClick={openCreate}>
                    新建租客
                  </Button>
                }
              />
            ),
          }}
          pagination={{
            current: page,
            pageSize,
            total,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p) => setPage(p),
          }}
        />
      </PageCard>

      <Modal
        title={editing ? '编辑租客' : '新建租客'}
        open={modalOpen}
        onOk={() => void handleSubmit()}
        onCancel={closeModal}
        okText="保存"
        cancelText="取消"
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item
            name="name"
            label="姓名"
            rules={[{ required: true, message: '请输入姓名' }]}
          >
            <Input placeholder="请输入租客姓名" />
          </Form.Item>
          <Form.Item
            name="phone"
            label="电话"
            rules={[
              { required: true, message: '请输入电话' },
              { pattern: /^1\d{10}$/, message: '请输入 11 位手机号' },
            ]}
          >
            <Input placeholder="请输入手机号" maxLength={11} />
          </Form.Item>
          <Form.Item name="idNumber" label="身份证号">
            <Input placeholder="选填" />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
