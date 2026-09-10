import { useMemo } from 'react';
import { App, Button, Card, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useQueryClient } from '@tanstack/react-query';
import {
  getImportsControllerListQueryKey,
  ImportBatchStatus,
  useImportsControllerList,
  useImportsControllerRefresh,
} from '@rental-hub/api-client';
import type {
  ImportBatch,
  ImportHistoryPreviewResultDto,
} from '@rental-hub/api-client';
import { EmptyState, PageCard } from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { formatDate, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

const MODE_LABELS: Record<string, string> = {
  INITIAL: '首次迁入',
  SUPPLEMENT: '历史补录',
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  PENDING: { label: '草稿待提交', color: 'gold' },
  COMPLETED: { label: '资料已保存', color: 'blue' },
  FAILED: { label: '失败', color: 'red' },
};

/** 批次记录：查看历史导入任务，草稿批次可恢复预览继续办理。 */
export function ImportBatchTable({
  onContinue,
  onOpen,
}: {
  onOpen: (batch: ImportBatch) => void;
  onContinue: (
    batch: ImportBatch,
    preview: ImportHistoryPreviewResultDto,
  ) => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const { page, pageSize, pagination } = usePagination();
  const { data, isLoading } = useImportsControllerList({ page, pageSize });
  const batches = useMemo(() => data?.data?.items ?? [], [data]);
  const total = data?.data?.total ?? 0;

  const refreshMutation = useImportsControllerRefresh({
    mutation: {
      onSuccess: (res, { batchId }) => {
        const batch = batches.find((b) => b.id === batchId);
        if (!batch) return;
        message.success('已恢复草稿并重新校验');
        void queryClient.invalidateQueries({
          queryKey: getImportsControllerListQueryKey(),
        });
        onContinue(batch, res.data);
      },
      onError: showError,
    },
  });

  const columns: ColumnsType<ImportBatch> = [
    {
      title: '创建时间',
      key: 'createdAt',
      width: 150,
      render: (_, record) => formatDateTime(record.createdAt),
    },
    {
      title: '来源台账',
      key: 'sourceName',
      render: (_, record) => record.options?.sourceName ?? '-',
    },
    {
      title: '模式',
      key: 'mode',
      width: 90,
      render: (_, record) =>
        record.options ? (MODE_LABELS[record.options.mode] ?? '-') : '-',
    },
    {
      title: '接管日',
      key: 'takeoverDate',
      width: 110,
      align: 'right',
      render: (_, record) => formatDate(record.options?.takeoverDate),
    },
    {
      title: '状态',
      key: 'status',
      width: 110,
      align: 'center',
      render: (_, record) => {
        const meta = STATUS_META[record.status];
        return meta ? (
          <Tag color={meta.color}>{meta.label}</Tag>
        ) : (
          record.status
        );
      },
    },
    {
      title: '行数（成功 / 总数）',
      key: 'rows',
      width: 130,
      align: 'right',
      render: (_, record) => `${record.successRows} / ${record.totalRows}`,
    },
    {
      title: '操作',
      key: 'actions',
      width: 110,
      align: 'right',
      render: (_, record) =>
        record.status === ImportBatchStatus.PENDING ? (
          record.options ? (
            <Button
              size="small"
              loading={refreshMutation.isPending}
              onClick={() => refreshMutation.mutate({ batchId: record.id })}
            >
              继续办理
            </Button>
          ) : (
            <Tooltip title="旧批次缺少任务信息，无法恢复">
              <Button size="small" disabled>
                继续办理
              </Button>
            </Tooltip>
          )
        ) : (
          <Button size="small" onClick={() => onOpen(record)}>
            查看 / 继续处理
          </Button>
        ),
    },
  ];

  return (
    <PageCard title="批次记录">
      <Card size="small">
        <Table<ImportBatch>
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={batches}
          loading={isLoading}
          locale={{ emptyText: <EmptyState text="暂无导入批次" /> }}
          pagination={{ ...pagination, total }}
        />
      </Card>
    </PageCard>
  );
}
