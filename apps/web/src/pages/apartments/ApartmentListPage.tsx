import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Tooltip,
} from 'antd';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerCreate,
  useApartmentsControllerDeliver,
  useApartmentsControllerList,
  useApartmentsControllerRemove,
  useApartmentsControllerUpdate,
  useApartmentsControllerUpdateOperationStatus,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import type { Apartment, MasterLease } from '@rental-hub/api-client';
import {
  ActionMenu,
  ConfirmButton,
  EmptyState,
  EnumStatusTag,
  PageCard,
  PageHeader,
  ResizableTable,
} from '../../components';
import type { ActionMenuItem, ResizableColumnType } from '../../components';
import {
  APARTMENT_OPERATION_STATUS,
  APARTMENT_STATUS,
} from '../../constants/enums';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface ApartmentForm {
  name: string;
  address: string;
  floors?: number;
}

export default function ApartmentListPage() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const { page, pageSize, pagination } = usePagination();
  const { data, isLoading, refetch } = useApartmentsControllerList({
    page,
    pageSize,
  });
  const apartments = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const refreshApartments = () => {
    void refetch();
    void queryClient.invalidateQueries({
      queryKey: ['/api/v1/staff/apartments'],
    });
  };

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
        refreshApartments();
      },
      onError: showError,
    },
  });

  const updateMutation = useApartmentsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('保存成功');
        closeModal();
        refreshApartments();
      },
      onError: showError,
    },
  });

  const removeMutation = useApartmentsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('删除成功');
        refreshApartments();
      },
      onError: showError,
    },
  });

  const deliverMutation = useApartmentsControllerDeliver({
    mutation: {
      onSuccess: () => {
        message.success('操作成功');
        refreshApartments();
      },
      onError: showError,
    },
  });

  const operationStatusMutation = useApartmentsControllerUpdateOperationStatus({
    mutation: {
      onSuccess: () => {
        message.success('操作成功');
        refreshApartments();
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

  /** 渲染「交付」操作：仅待交付/交付逾期的公寓可确认交付 */
  const renderDeliverAction = (record: Apartment) => {
    const canDeliver =
      record.status === 'PENDING_DELIVERY' ||
      record.status === 'DELIVERY_OVERDUE';
    if (!canDeliver) {
      return null;
    }
    return (
      <Tooltip title="房东把房子交给你之后点这里">
        <ConfirmButton
          variant="link"
          title="确认房东已交房？"
          description="确认后公寓进入已交付状态，可以开始出租"
          onConfirm={() => deliverMutation.mutate({ id: record.id })}
        >
          交付
        </ConfirmButton>
      </Tooltip>
    );
  };

  /** 渲染「装修/恢复」操作：仅已交付的公寓可切换装修状态 */
  const renderRenovationAction = (record: Apartment) => {
    if (record.status !== 'DELIVERED') {
      return null;
    }
    const isRenovating = record.operationStatus === 'RENOVATING';
    return (
      <Tooltip
        title={isRenovating ? '装修完成，恢复出租' : '房子装修期间暂停出租'}
      >
        <ConfirmButton
          variant="link"
          title={isRenovating ? '恢复经营？' : '标记为装修中？'}
          description={
            isRenovating
              ? '装修完成，公寓恢复出租'
              : '装修期间该公寓暂停出租，装修完点「恢复」即可'
          }
          onConfirm={() =>
            operationStatusMutation.mutate({
              id: record.id,
              data: {
                operationStatus: isRenovating ? 'NORMAL' : 'RENOVATING',
              },
            })
          }
        >
          {isRenovating ? '恢复' : '装修'}
        </ConfirmButton>
      </Tooltip>
    );
  };

  /** 构建操作列「更多」菜单项：拿房合同跳转 + 删除（Modal 二次确认） */
  const buildActionMenuItems = (record: Apartment): ActionMenuItem[] => {
    const lease = currentMasterLeaseMap.get(record.id);
    return [
      {
        key: 'master-lease',
        label: '拿房合同',
        onClick: () => {
          if (lease) {
            void navigate(`/master-leases/${lease.id}`);
          } else {
            void navigate('/master-leases');
          }
        },
      },
      {
        key: 'delete',
        label: '删除',
        danger: true,
        confirm: {
          title: '确认删除该公寓？',
          description: '删除后不可恢复',
          okText: '删除',
        },
        onClick: () => removeMutation.mutate({ id: record.id }),
      },
    ];
  };

  const columns: ResizableColumnType<Apartment>[] = [
    {
      title: '名称',
      dataIndex: 'name',
      width: 140,
      minWidth: 120,
      render: (name: string, record) => (
        <Link to={`/apartments/${record.id}`}>{name}</Link>
      ),
    },
    {
      title: '地址',
      dataIndex: 'address',
      width: 200,
      minWidth: 140,
      ellipsis: true,
    },
    {
      title: '楼层数',
      dataIndex: 'floors',
      width: 100,
      minWidth: 90,
      render: (floors: number | null | undefined) => floors ?? '-',
    },
    {
      title: '房间数',
      key: 'roomCount',
      width: 100,
      minWidth: 90,
      render: (_, record) => record.rooms?.length ?? 0,
    },
    {
      title: '空置数',
      key: 'vacantCount',
      width: 100,
      minWidth: 90,
      render: (_, record) =>
        record.rooms?.filter((room) => room.status === 'VACANT').length ?? 0,
    },
    {
      title: '合同状态',
      dataIndex: 'status',
      width: 120,
      minWidth: 90,
      render: (value: string) => (
        <EnumStatusTag map={APARTMENT_STATUS} value={value} />
      ),
    },
    {
      title: '经营状态',
      dataIndex: 'operationStatus',
      width: 100,
      minWidth: 90,
      render: (value: string) => (
        <EnumStatusTag map={APARTMENT_OPERATION_STATUS} value={value} />
      ),
    },
    {
      title: '房东',
      key: 'landlord',
      width: 120,
      minWidth: 90,
      render: (_, record) => {
        const lease = currentMasterLeaseMap.get(record.id);
        return lease?.landlord?.name ?? '未签约';
      },
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      width: 120,
      minWidth: 100,
      render: (value: string) => formatDate(value),
    },
    {
      title: '操作',
      key: 'actions',
      width: 200,
      minWidth: 140,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          {renderDeliverAction(record)}
          {renderRenovationAction(record)}
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEdit(record)}
          >
            编辑
          </Button>
          <ActionMenu items={buildActionMenuItems(record)} />
        </Space>
      ),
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
        <ResizableTable<Apartment>
          rowKey="id"
          loading={isLoading}
          dataSource={apartments}
          columns={columns}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: (
              <EmptyState
                icon="🏠"
                text="还没有公寓，点击按钮创建第一个吧"
                action={
                  <Button type="primary" onClick={openCreate}>
                    新建公寓
                  </Button>
                }
              />
            ),
          }}
          pagination={{ ...pagination, total }}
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
