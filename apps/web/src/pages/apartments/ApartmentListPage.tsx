import { PlusOutlined } from '@ant-design/icons';
import { App, Button, Form, Input, InputNumber, Modal } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerCreate,
  useApartmentsControllerList,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import type { Apartment, MasterLease } from '@rental-hub/api-client';
import {
  EmptyState,
  EnumStatusTag,
  PageCard,
  PageHeader,
  ResizableTable,
} from '../../components';
import type { ResizableColumnType } from '../../components';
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

  const closeModal = () => {
    setModalOpen(false);
    form.resetFields();
  };

  const openCreate = () => {
    form.resetFields();
    setModalOpen(true);
  };

  const onSubmit = (values: ApartmentForm) => {
    createMutation.mutate({ data: values });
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
  ];

  return (
    <>
      <PageHeader
        title="公寓管理"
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
        title="新建公寓"
        open={modalOpen}
        onCancel={closeModal}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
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
