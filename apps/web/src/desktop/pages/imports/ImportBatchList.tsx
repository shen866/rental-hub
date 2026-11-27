import { App, Button, Space, Tag, Typography } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { statusTone, type ImportBatch } from '@rental-hub/api-client';
import {
  EmptyState,
  ResizableTable,
  type ResizableColumnType,
} from '../../components';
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
  const columns: ResizableColumnType<ImportBatch>[] = [
    {
      title: '文件名',
      key: 'fileName',
      width: 220,
      minWidth: 160,
      ellipsis: true,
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
      minWidth: 90,
      render: (_, batch) => (
        <Tag color={statusTone(batch.status)}>
          {
            { COMPLETED: '已迁入', PENDING: '待提交', FAILED: '迁入失败' }[
              batch.status
            ]
          }
        </Tag>
      ),
    },
    { title: '行数', dataIndex: 'totalRows', width: 90, minWidth: 80 },
    {
      title: '未通过行',
      dataIndex: 'failedRows',
      width: 100,
      minWidth: 90,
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
      width: 120,
      minWidth: 100,
      render: (_, batch) => formatDate(batch.createdAt),
    },
    {
      title: '操作',
      width: 190,
      minWidth: 160,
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
    <ResizableTable
      rowKey="id"
      size="middle"
      columns={columns}
      dataSource={batches}
      sticky={tableSticky}
      loading={isLoading}
      pagination={false}
      scroll={{ x: 'max-content' }}
      locale={{ emptyText: <EmptyState text="还没有迁移批次" /> }}
    />
  );
}
