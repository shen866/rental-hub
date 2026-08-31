import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Space,
  Statistic,
  Table,
  Typography,
  Upload,
} from 'antd';
import type { UploadFile } from 'antd/es/upload/interface';
import { useMemo, useState } from 'react';
import {
  useImportsControllerConfirm,
  useImportsControllerPreview,
} from '@rental-hub/api-client';
import { PageHeader } from '../../components';
import { useErrorMessage } from '../../lib/http';

type PreviewState = {
  batchId: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: Array<{ row: number; column?: string; message: string }>;
  preview: Record<string, unknown>[];
};

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');

/** 从错误响应中提取可读消息 */
async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (body.message) {
      return Array.isArray(body.message)
        ? body.message.join('；')
        : body.message;
    }
  } catch {
    // 非 JSON 错误体，回退到状态文本
  }
  return response.statusText || `HTTP ${response.status}`;
}

/** 下载二进制文件 */
async function downloadFile(url: string, filename: string): Promise<void> {
  const token = localStorage.getItem('token');
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const detail = await extractErrorMessage(response);
    throw new Error(`下载失败：${detail}`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // 延迟释放 object URL，避免浏览器尚未开始下载就被回收
  setTimeout(() => URL.revokeObjectURL(objectUrl), 100);
}

export default function ImportHistoryPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const previewMutation = useImportsControllerPreview({
    mutation: {
      onSuccess: (res) => {
        const data = res.data as PreviewState & {
          preview?: Record<string, unknown>[];
        };
        setPreview({
          batchId: data.batchId,
          totalRows: data.totalRows,
          validRows: data.validRows,
          invalidRows: data.invalidRows,
          errors: data.errors,
          preview: data.preview ?? [],
        });
        message.success('预览完成，请检查数据');
      },
      onError: showError,
    },
  });

  const confirmMutation = useImportsControllerConfirm({
    mutation: {
      onSuccess: (res) => {
        const data = res.data;
        message.success(
          `导入成功 ${data.successRows} 行，失败 ${data.failedRows} 行`,
        );
        setPreview(null);
        setFileList([]);
      },
      onError: showError,
    },
  });

  const downloadTemplateMutation = useMutation({
    mutationFn: async () => {
      // orval 生成的下载函数返回 JSON 包装，直接使用 fetch 下载 blob
      await downloadFile(
        `${API_BASE}/staff/imports/history/template`,
        'history-import-template.xlsx',
      );
    },
    onSuccess: () => message.success('模板下载成功'),
    onError: showError,
  });

  const downloadErrorsMutation = useMutation({
    mutationFn: async (batchId: string) => {
      await downloadFile(
        `${API_BASE}/staff/imports/history/errors/${batchId}`,
        `import-errors-${batchId}.xlsx`,
      );
    },
    onSuccess: () => message.success('失败明细下载成功'),
    onError: showError,
  });

  const previewColumns = useMemo(
    () => [
      { title: '公寓', dataIndex: '公寓名称', key: 'apartment' },
      { title: '房间', dataIndex: '房间号', key: 'room' },
      { title: '租客', dataIndex: '租客姓名', key: 'tenant' },
      { title: '年月', dataIndex: '账单年月', key: 'month' },
      { title: '租金', dataIndex: '租金', key: 'rent' },
      { title: '水费', dataIndex: '水费', key: 'water' },
      { title: '电费', dataIndex: '电费', key: 'power' },
      { title: '其他费用', dataIndex: '其他费用', key: 'fees' },
      { title: '应收合计', dataIndex: '应收合计', key: 'total' },
      { title: '实收', dataIndex: '实收金额', key: 'paid' },
    ],
    [],
  );

  const errorColumns = useMemo(
    () => [
      { title: '行号', dataIndex: 'row', key: 'row' },
      { title: '列名', dataIndex: 'column', key: 'column' },
      { title: '错误原因', dataIndex: 'message', key: 'message' },
    ],
    [],
  );

  const handleUpload = (file: File) => {
    previewMutation.mutate({ data: { file } });
    return false;
  };

  const handleConfirm = () => {
    if (!preview) return;
    confirmMutation.mutate({ data: { batchId: preview.batchId } });
  };

  return (
    <div>
      <PageHeader title="历史数据导入" />

      <Space direction="vertical" style={{ width: '100%' }} size="large">
        <Card>
          <Space>
            <Button
              icon={<DownloadOutlined />}
              loading={downloadTemplateMutation.isPending}
              onClick={() => downloadTemplateMutation.mutate()}
            >
              下载导入模板
            </Button>
            <Typography.Text type="secondary">
              请按模板格式填写后上传，支持 .xlsx
            </Typography.Text>
          </Space>
        </Card>

        <Card title="上传 Excel">
          <Upload
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            fileList={fileList}
            beforeUpload={handleUpload}
            onChange={({ fileList: list }) => setFileList(list)}
            maxCount={1}
          >
            <Button
              icon={<UploadOutlined />}
              loading={previewMutation.isPending}
            >
              选择文件并预览
            </Button>
          </Upload>
        </Card>

        {preview && (
          <Card title="预览结果">
            <Space size="large" style={{ marginBottom: 16 }}>
              <Statistic title="总行数" value={preview.totalRows} />
              <Statistic title="有效行" value={preview.validRows} />
              <Statistic title="错误行" value={preview.invalidRows} />
            </Space>

            {preview.invalidRows > 0 && (
              <Alert
                type="error"
                showIcon
                message={`发现 ${preview.invalidRows} 行错误，请修正后重新上传`}
                action={
                  <Button
                    size="small"
                    loading={downloadErrorsMutation.isPending}
                    onClick={() =>
                      downloadErrorsMutation.mutate(preview.batchId)
                    }
                  >
                    下载失败明细
                  </Button>
                }
                style={{ marginBottom: 16 }}
              />
            )}

            {preview.errors.length > 0 && (
              <Table
                size="small"
                rowKey={(row) => `${row.row}-${row.column ?? ''}`}
                columns={errorColumns}
                dataSource={preview.errors}
                pagination={false}
                style={{ marginBottom: 16 }}
              />
            )}

            <Typography.Title level={5}>数据预览（前 10 行）</Typography.Title>
            <Table
              size="small"
              rowKey={(row, index) => String(index)}
              columns={previewColumns}
              dataSource={preview.preview}
              pagination={false}
              scroll={{ x: 'max-content' }}
            />

            <Button
              type="primary"
              size="large"
              style={{ marginTop: 16 }}
              disabled={preview.invalidRows > 0 || preview.validRows === 0}
              loading={confirmMutation.isPending}
              onClick={handleConfirm}
            >
              确认导入
            </Button>
          </Card>
        )}
      </Space>
    </div>
  );
}
