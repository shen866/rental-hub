import { PlusOutlined } from '@ant-design/icons';
import { useId, useState } from 'react';
import { App, Button, Input, Popconfirm, Space, Switch, Tag } from 'antd';
import { useSearchParams } from 'react-router-dom';
import {
  useTenantsControllerList,
  useTenantsControllerRemove,
} from '@rental-hub/api-client';
import type { Tenant, TenantListItemDto } from '@rental-hub/api-client';
import { TenantFormModal } from '../../components/TenantFormModal';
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

/** 租客档案维护及历史迁入后的信息补录。 */
export default function TenantListPage() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [searchParams, setSearchParams] = useSearchParams();
  const onlyPlaceholder = searchParams.get('isPlaceholder') === 'true';
  const [keyword, setKeyword] = useState('');
  const searchId = useId();
  const { page, pageSize, setPage, pagination } = usePagination();
  const { data, isLoading, refetch } = useTenantsControllerList({
    keyword: keyword || undefined,
    page,
    pageSize,
    isPlaceholder: onlyPlaceholder ? true : undefined,
  });
  const tenants = data?.data?.items ?? [];
  const total = data?.data?.total ?? 0;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Tenant | null>(null);

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
  };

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
  };

  const columns: ResizableColumnType<TenantListItemDto>[] = [
    {
      title: '姓名',
      dataIndex: 'name',
      key: 'name',
      width: 110,
      minWidth: 90,
      render: (name: string, record: Tenant) => (
        <Space>
          {name}
          {record.isPlaceholder && <Tag color="warning">待补录</Tag>}
        </Space>
      ),
    },
    {
      title: '当前居住房间',
      key: 'currentRooms',
      width: 180,
      minWidth: 140,
      render: (_, record) =>
        record.currentRooms?.length
          ? record.currentRooms
              .map((room) =>
                [room.apartmentName, room.roomNo].filter(Boolean).join(' - '),
              )
              .join('、')
          : '未在住',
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
            {record.isPlaceholder ? '补录信息' : '编辑'}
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
            <Space>
              <Switch
                aria-label="仅看待补录"
                checked={onlyPlaceholder}
                onChange={(checked) => {
                  setSearchParams((params) => {
                    if (checked) params.set('isPlaceholder', 'true');
                    else params.delete('isPlaceholder');
                    return params;
                  });
                  setPage(1);
                }}
              />
              仅看待补录
            </Space>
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
              新建租客
            </Button>
          </>
        }
      />
      <PageCard>
        <ResizableTable<TenantListItemDto>
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={tenants}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText: onlyPlaceholder ? (
              <EmptyState text="没有待补录的租客" />
            ) : keyword ? (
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
          pagination={{ ...pagination, total }}
        />
      </PageCard>

      {modalOpen && (
        <TenantFormModal
          tenant={editing}
          onClose={closeModal}
          onSaved={() => {
            void refetch();
          }}
        />
      )}
    </>
  );
}
