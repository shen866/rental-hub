import { PlusOutlined } from '@ant-design/icons';
import { useId, useState } from 'react';
import { App, Button, Form, Input, Modal, Popconfirm, Space } from 'antd';
import {
  useLandlordsControllerList,
  useLandlordsControllerCreate,
  useLandlordsControllerUpdate,
  useLandlordsControllerRemove,
} from '@rental-hub/api-client';
import type {
  Landlord,
  CreateLandlordDto,
  UpdateLandlordDto,
} from '@rental-hub/api-client';
import {
  EmptyState,
  PageCard,
  PageHeader,
  ResizableTable,
} from '../../components';
import type { ResizableColumnType } from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { useErrorMessage } from '../../lib/http';

type LandlordFormValues = {
  name: string;
  phone: string;
  idNumber?: string;
  bankName?: string;
  bankAccount?: string;
  note?: string;
};

export default function LandlordListPage() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [keyword, setKeyword] = useState('');
  const searchId = useId();
  const { page, pageSize, setPage, pagination } = usePagination();
  const { data, isLoading, refetch } = useLandlordsControllerList({
    keyword: keyword || undefined,
    page,
    pageSize,
  });
  const landlords = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Landlord | null>(null);
  const [form] = Form.useForm<LandlordFormValues>();

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
  };

  const createMutation = useLandlordsControllerCreate({
    mutation: {
      onSuccess: () => {
        message.success('房东创建成功');
        closeModal();
        void refetch();
      },
      onError: showError,
    },
  });

  const updateMutation = useLandlordsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('房东更新成功');
        closeModal();
        void refetch();
      },
      onError: showError,
    },
  });

  const removeMutation = useLandlordsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('房东已删除');
        void refetch();
      },
      onError: showError,
    },
  });

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (record: Landlord) => {
    setEditing(record);
    setModalOpen(true);
    form.setFieldsValue({
      name: record.name,
      phone: record.phone,
      idNumber: record.idNumber ?? undefined,
      bankName: record.bankName ?? undefined,
      bankAccount: record.bankAccount ?? undefined,
      note: record.note ?? undefined,
    });
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      const dto: UpdateLandlordDto = { ...values };
      updateMutation.mutate({ id: editing.id, data: dto });
    } else {
      const dto: CreateLandlordDto = { ...values };
      createMutation.mutate({ data: dto });
    }
  };

  const columns: ResizableColumnType<Landlord>[] = [
    {
      title: '姓名',
      dataIndex: 'name',
      key: 'name',
      width: 110,
      minWidth: 90,
    },
    {
      title: '电话',
      dataIndex: 'phone',
      key: 'phone',
      width: 130,
      minWidth: 120,
    },
    {
      title: '身份证号',
      dataIndex: 'idNumber',
      key: 'idNumber',
      width: 180,
      minWidth: 160,
      ellipsis: true,
      render: (v: string | null | undefined) => v ?? '-',
    },
    {
      title: '开户行',
      dataIndex: 'bankName',
      key: 'bankName',
      width: 160,
      minWidth: 120,
      ellipsis: true,
      render: (v: string | null | undefined) => v ?? '-',
    },
    {
      title: '银行账号',
      dataIndex: 'bankAccount',
      key: 'bankAccount',
      width: 180,
      minWidth: 160,
      ellipsis: true,
      render: (v: string | null | undefined) => v ?? '-',
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      width: 180,
      minWidth: 120,
      ellipsis: true,
      render: (v: string | null | undefined) => v ?? '-',
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      minWidth: 120,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          <Button type="link" size="small" onClick={() => openEdit(record)}>
            编辑
          </Button>
          <Popconfirm
            title="确认删除该房东？"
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
        title="房东管理"
        sub="维护房东档案（姓名、联系方式、收款账户），用于拿房合同与付款打款。"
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
              onClear={() => {
                setKeyword('');
                setPage(1);
              }}
            />
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新建房东
            </Button>
          </>
        }
      />
      <PageCard>
        <ResizableTable<Landlord>
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={landlords}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: keyword ? (
              <EmptyState text="没有匹配的房东，换个关键词试试" />
            ) : (
              <EmptyState
                icon="🏘️"
                text="还没有房东，二房东模式下先录入房东"
                action={
                  <Button type="primary" onClick={openCreate}>
                    新建房东
                  </Button>
                }
              />
            ),
          }}
          pagination={{ ...pagination, total }}
        />
      </PageCard>

      <Modal
        title={editing ? '编辑房东' : '新建房东'}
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
            <Input placeholder="请输入房东姓名或公司名" />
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
          <Form.Item name="bankName" label="开户行">
            <Input placeholder="选填" />
          </Form.Item>
          <Form.Item name="bankAccount" label="银行账号">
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
