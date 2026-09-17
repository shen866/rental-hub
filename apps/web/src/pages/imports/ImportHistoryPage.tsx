import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile } from 'antd/es/upload/interface';
import { DownloadOutlined, InboxOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  getImportsControllerListBatchesQueryKey,
  useImportsControllerCreateBatch,
  useImportsControllerListBatches,
  useImportsControllerRemoveBatch,
} from '@rental-hub/api-client';
import type { ImportBatch } from '@rental-hub/api-client';
import { EmptyState, PageCard, PageHeader } from '../../components';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');

/** 上传旧台账创建批次，待提交批次可继续办理或清除，提交迁入即启用经营。 */
export default function ImportHistoryPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [fileList, setFileList] = useState<UploadFile[]>([]);

  const importRules = [
    '押金视为全部收齐；',
    '结束日期早于今天的租约迁入后转为不定期租约，请勿导入已过期租约；',
    '租约编号留空表示新增，系统自动生成编号，也可导出后编辑再次迁入更新；',
    '水表/电表上期读数与单价都填写时按表接续计费，都留空表示包含在租金内；',
    '租客姓名或手机号可留空，将建立占位租客;',
  ];

  const createMutation = useImportsControllerCreateBatch({
    mutation: {
      onSuccess: async (response) => {
        await queryClient.invalidateQueries({
          queryKey: getImportsControllerListBatchesQueryKey(),
        });
        message.success('批次已创建，请核对后提交迁入');
        void navigate(`/imports/history/batches/${response.data.id}`);
      },
      onError: showError,
    },
  });
  const removeMutation = useImportsControllerRemoveBatch({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: getImportsControllerListBatchesQueryKey(),
        });
        message.success('批次已清除');
      },
      onError: showError,
    },
  });
  const templateMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        `${API_BASE}/staff/imports/history/template`,
        'lease-import-template.xlsx',
      ),
    onError: showError,
  });
  const exportMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        `${API_BASE}/staff/imports/history/export`,
        'system-data-export.xlsx',
      ),
    onError: showError,
  });

  /** 校验文件类型与大小后直接创建批次 */
  const chooseFile = (file: File) => {
    if (
      !file.name.toLowerCase().endsWith('.xlsx') ||
      file.size > 5 * 1024 * 1024
    ) {
      message.error('请选择不超过 5 MB 的 .xlsx 文件');
      return Upload.LIST_IGNORE;
    }
    createMutation.mutate({ data: { file } });
    return Upload.LIST_IGNORE;
  };

  return (
    <div>
      <PageHeader
        title="数据迁移"
        sub="按批次迁入旧台账租约；提交前可在线编辑，提交即启用经营。"
        actions={
          <Space wrap>
            <Button
              icon={<DownloadOutlined />}
              loading={templateMutation.isPending}
              onClick={() => templateMutation.mutate()}
            >
              下载模板
            </Button>
            <Button
              icon={<DownloadOutlined />}
              loading={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              导出系统数据
            </Button>
          </Space>
        }
      />
      <PageCard>
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            title="迁入规则"
            description={importRules.map((rule, index) => (
              <Typography.Paragraph style={{ marginBottom: 0 }}>
                {`${index + 1}、${rule}`}
              </Typography.Paragraph>
            ))}
          />
          <Upload.Dragger
            accept=".xlsx"
            fileList={fileList}
            maxCount={1}
            beforeUpload={chooseFile}
            onChange={({ fileList: list }) => setFileList(list)}
            onRemove={() => setFileList([])}
            disabled={createMutation.isPending}
          >
            <p>
              <InboxOutlined style={{ fontSize: 32 }} />
            </p>
            <Typography.Paragraph>
              拖入 Excel 文件，或点击选择
            </Typography.Paragraph>
            <Typography.Text type="secondary">
              使用模板填写租约资料，支持 .xlsx，最多 5 MB、1000 行
            </Typography.Text>
          </Upload.Dragger>
        </Space>
      </PageCard>
      <PageCard title="迁移批次">
        <BatchList
          onRemove={(batch) => removeMutation.mutate({ batchId: batch.id })}
          removing={removeMutation.isPending}
        />
      </PageCard>
    </div>
  );
}

/** 批次列表：待提交批次可继续办理或清除，已迁入批次可查看结果 */
function BatchList({
  onRemove,
  removing,
}: {
  onRemove: (batch: ImportBatch) => void;
  removing: boolean;
}) {
  const navigate = useNavigate();
  const { data, isLoading } = useImportsControllerListBatches({
    pageSize: 100,
  });
  const batches = data?.data?.items ?? [];
  const columns: ColumnsType<ImportBatch> = [
    {
      title: '文件名',
      key: 'fileName',
      render: (_, batch) => (
        <Link to={`/imports/history/batches/${batch.id}`}>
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
              void navigate(`/imports/history/batches/${batch.id}`)
            }
          >
            {batch.status === 'COMPLETED' ? '查看结果' : '继续办理'}
          </Button>
          {batch.status === 'PENDING' && (
            <Button
              size="small"
              danger
              disabled={removing}
              onClick={() => onRemove(batch)}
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
      loading={isLoading}
      pagination={false}
      locale={{ emptyText: <EmptyState text="还没有迁移批次" /> }}
    />
  );
}
