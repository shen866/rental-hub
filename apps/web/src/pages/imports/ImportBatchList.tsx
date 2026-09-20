import { App, Button, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import type { ImportBatch } from '@rental-hub/api-client';
import { EmptyState } from '../../components';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { useStickyTable } from '../../hooks/useStickyScroll';
import type { ImportKindConfig } from './import-kind';

/** 批次列表：待提交批次可继续办理或清除，已迁入批次可查看结果 */
export default function ImportBatchList({
  config,
}: {
  config: ImportKindConfig;
}) {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = config.hooks.useListBatches({
    pageSize: 100,
  });
  const removeMutation = config.hooks.useRemoveBatch({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: config.hooks.getListBatchesQueryKey(),
        });
        message.success('批次已清除');
      },
      onError: showError,
    },
  });
  const batches = data?.data?.items ?? [];
  const columns: ColumnsType<ImportBatch> = [
    {
      title: '文件名',
      key: 'fileName',
      render: (_, batch) => (
        <Link to={`${config.listRoute}/batches/${batch.id}`}>
          {batch.fileName}
        </Link>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (_, batch) =>
        batch.status === 'COMPLETED' ? (
          <Tag color="green">已迁入</Tag>
        ) : (
          <Tag color="gold">待提交</Tag>
        ),
    },
    { title: '行数', dataIndex: 'totalRows', width: 90 },
    {
      title: '未通过行',
      dataIndex: 'failedRows',
      width: 100,
      render: (value: number) =>
        value > 0 ? (
          <Typography.Text type="danger">{value}</Typography.Text>
        ) : (
          '0'
        ),
    },
    {
      title: '创建时间',
      key: 'createdAt',
      width: 130,
      render: (_, batch) => formatDate(batch.createdAt),
    },
    {
      title: '操作',
      width: 190,
      render: (_, batch) => (
        <Space>
          <Button
            size="small"
            onClick={() =>
              void navigate(`${config.listRoute}/batches/${batch.id}`)
            }
          >
            {batch.status === 'COMPLETED' ? '查看结果' : '继续办理'}
          </Button>
          {batch.status === 'PENDING' && (
            <Button
              size="small"
              danger
              disabled={removeMutation.isPending}
              onClick={() => removeMutation.mutate({ batchId: batch.id })}
            >
              清除
            </Button>
          )}
        </Space>
      ),
    },
  ];
  return (
    <Table
      rowKey="id"
      size="middle"
      columns={columns}
      dataSource={batches}
      sticky={tableSticky}
      loading={isLoading}
      pagination={false}
      locale={{ emptyText: <EmptyState text="还没有迁移批次" /> }}
    />
  );
}
