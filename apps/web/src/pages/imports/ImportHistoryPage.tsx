import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { useMutation } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Space,
  Switch,
  Table,
  Tabs,
  Typography,
  Upload,
} from 'antd';
import type { UploadFile } from 'antd/es/upload/interface';
import { useNavigate } from 'react-router-dom';
import { useMemo, useState } from 'react';
import {
  useImportsControllerConfirm,
  useImportsControllerPreview,
  type ImportHistoryPreviewResultDto,
} from '@rental-hub/api-client';
import { PageHeader, StatCard } from '../../components';
import { useErrorMessage } from '../../lib/http';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');

/** 预览统计口径（与后端 preview stats 键一致） */
const PREVIEW_STATS = [
  { key: 'rooms', title: '房间' },
  { key: 'tenants', title: '租客' },
  { key: 'leases', title: '租约' },
  { key: 'deposits', title: '押金' },
  { key: 'meterReadings', title: '抄表记录' },
  { key: 'estimatedBills', title: '估算账单' },
];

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

/** 单个 Sheet 的预览表：列由首行的中文键动态生成 */
function PreviewSheetTable({ rows }: { rows: Record<string, unknown>[] }) {
  const columns = useMemo(() => {
    const first = rows[0];
    if (!first) return [];
    return Object.keys(first).map((title) => ({
      title,
      dataIndex: title,
      key: title,
    }));
  }, [rows]);

  return (
    <Table
      size="small"
      rowKey={(_, index) => String(index)}
      columns={columns}
      dataSource={rows}
      pagination={false}
      scroll={{ x: 'max-content' }}
    />
  );
}

export default function ImportHistoryPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();

  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [preview, setPreview] = useState<ImportHistoryPreviewResultDto | null>(
    null,
  );
  const [uploadKey, setUploadKey] = useState(0);
  const [generateBills, setGenerateBills] = useState(true);

  const previewMutation = useImportsControllerPreview({
    mutation: {
      onSuccess: (res) => {
        setPreview(res.data);
        setFileList([]);
        setUploadKey((k) => k + 1);
        message.success('预览完成，请检查数据');
      },
      onError: (err) => {
        showError(err);
        setFileList([]);
        setUploadKey((k) => k + 1);
      },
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
        setGenerateBills(true);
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
    onSuccess: () => {
      message.success('模板下载成功');
    },
    onError: showError,
  });

  const downloadErrorsMutation = useMutation({
    mutationFn: async (batchId: string) => {
      await downloadFile(
        `${API_BASE}/staff/imports/history/errors/${batchId}`,
        `import-errors-${batchId}.xlsx`,
      );
    },
    onSuccess: () => {
      message.success('失败明细下载成功');
    },
    onError: showError,
  });

  const errorColumns = useMemo(
    () => [
      { title: '位置', dataIndex: 'row', key: 'row', width: 80 },
      { title: '列名', dataIndex: 'column', key: 'column', width: 140 },
      {
        title: '错误原因',
        dataIndex: 'message',
        key: 'message',
        ellipsis: true,
      },
    ],
    [],
  );

  const handleUpload = (file: File) => {
    setPreview(null);
    confirmMutation.reset();
    previewMutation.mutate({ data: { file } });
    return false;
  };

  const handleConfirm = () => {
    if (!preview) return;
    confirmMutation.mutate({
      data: { batchId: preview.batchId, generateBills },
    });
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
              模板包含「租约台账」与「抄表记录」两个
              Sheet，请按模板格式填写后上传，支持 .xlsx
            </Typography.Text>
          </Space>
        </Card>

        <Alert
          type="info"
          showIcon
          title="租客信息可在导入后补录"
          description="未填写租客姓名和手机号时，系统会创建待补录档案。请在租客管理中补全真实信息。"
          action={
            <Button
              onClick={() => {
                void navigate('/tenants?isPlaceholder=true');
              }}
            >
              补录租客信息
            </Button>
          }
        />
        {confirmMutation.isSuccess && (
          <Alert
            type="success"
            showIcon
            title="历史数据导入完成"
            description="如导入时未填写租客信息，请继续补录租客档案。"
            action={
              <Button
                type="primary"
                onClick={() => {
                  void navigate('/tenants?isPlaceholder=true');
                }}
              >
                去补录
              </Button>
            }
          />
        )}
        <Card title="上传 Excel">
          <Upload
            key={uploadKey}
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
            <div className="ux-kpi-grid" style={{ marginBottom: 16 }}>
              {PREVIEW_STATS.map(({ key, title }) => (
                <StatCard
                  key={key}
                  title={title}
                  value={preview.stats[key] ?? 0}
                />
              ))}
            </div>
            <Typography.Text
              type="secondary"
              style={{ display: 'block', marginBottom: 16 }}
            >
              共 {preview.totalRows} 行（租约 + 抄表），有效 {preview.validRows}{' '}
              行，错误 {preview.invalidRows} 行
            </Typography.Text>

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

            <Typography.Title level={5}>
              数据预览（各前 10 行）
            </Typography.Title>
            <Tabs
              items={[
                {
                  key: 'leases',
                  label: '租约台账',
                  children: (
                    <PreviewSheetTable
                      rows={preview.previewRows?.leases ?? []}
                    />
                  ),
                },
                {
                  key: 'readings',
                  label: '抄表记录',
                  children: (
                    <PreviewSheetTable
                      rows={preview.previewRows?.readings ?? []}
                    />
                  ),
                },
              ]}
            />

            <Space
              direction="vertical"
              style={{ width: '100%', marginTop: 16 }}
            >
              <Switch
                checked={generateBills}
                onChange={setGenerateBills}
                checkedChildren="生成历史账单"
                unCheckedChildren="不生成历史账单"
              />
              <Typography.Text type="secondary">
                {generateBills
                  ? '导入后将根据水电读数生成完整账期账单并自动记为已收'
                  : '仅导入房间、租客、租约、抄表等基础数据，押金直接记为已收，不生成任何账单'}
              </Typography.Text>
              <Button
                type="primary"
                size="large"
                disabled={preview.invalidRows > 0 || preview.validRows === 0}
                loading={confirmMutation.isPending}
                onClick={handleConfirm}
              >
                确认导入
              </Button>
            </Space>
          </Card>
        )}
      </Space>
    </div>
  );
}
