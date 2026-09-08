import { useMemo } from 'react';
import { Alert, App, Button, Card, Space, Table, Tabs, Collapse } from 'antd';
import { useMutation } from '@tanstack/react-query';
import type { ImportHistoryPreviewResultDto } from '@rental-hub/api-client';
import { StatCard } from '../../components';
import { formatAmount } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');

/** 预览统计卡（金额口径见 import-context.model.ts emptyStats） */
const PREVIEW_STATS: { key: string; title: string; money?: boolean }[] = [
  { key: 'leases', title: '租约' },
  { key: 'bills', title: '历史账单' },
  { key: 'meterReadings', title: '抄表记录' },
  { key: 'rooms', title: '新建房间' },
  { key: 'tenants', title: '租客' },
  { key: 'deposits', title: '押金' },
  { key: 'skipped', title: '复用跳过' },
  { key: 'totalAmount', title: '历史应收', money: true },
  { key: 'openingPaid', title: '期初已收', money: true },
  { key: 'reduction', title: '减免', money: true },
  { key: 'outstanding', title: '确定欠款', money: true },
  { key: 'unverified', title: '待核实金额', money: true },
  { key: 'awaitingHandover', title: '待接管租约' },
];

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

/** 校验与对账：错误明细、警告、三类 Sheet 预览与确认提交。 */
export function ImportPreviewResult({
  preview,
  confirmLoading,
  onConfirm,
  onReset,
  saved = false,
}: {
  saved?: boolean;
  preview: ImportHistoryPreviewResultDto;
  confirmLoading: boolean;
  onConfirm: () => void;
  onReset: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();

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
      { title: '位置', dataIndex: 'row', key: 'row', width: 160 },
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

  const warningColumns = useMemo(
    () => [
      { title: '位置', dataIndex: 'row', key: 'row', width: 160 },
      { title: '提示', dataIndex: 'message', key: 'message', ellipsis: true },
    ],
    [],
  );

  const stats = preview.stats ?? {};

  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="large">
      <Card>
        <div className="ux-kpi-grid">
          {PREVIEW_STATS.filter(({ key }) =>
            ['leases', 'bills', 'outstanding', 'unverified'].includes(key),
          ).map(({ key, title, money }) => (
            <StatCard
              key={key}
              title={title}
              value={money ? formatAmount(stats[key]) : (stats[key] ?? 0)}
            />
          ))}
        </div>
        <Alert
          style={{ marginTop: 12 }}
          type="info"
          showIcon
          title={`共 ${preview.totalRows} 行（租约 + 账单 + 抄表），有效 ${preview.validRows} 行，错误 ${preview.invalidRows} 行。可用资料保存后仍需检查并启用；空白已收保持待核实。`}
        />
      </Card>

      {preview.invalidRows > 0 && (
        <Card>
          <Alert
            type="error"
            showIcon
            title={`发现 ${preview.invalidRows} 行未通过校验或关联数据有误，可用数据可以先保存`}
            action={
              <Button
                size="small"
                loading={downloadErrorsMutation.isPending}
                onClick={() => downloadErrorsMutation.mutate(preview.batchId)}
              >
                下载失败明细
              </Button>
            }
            style={{ marginBottom: 16 }}
          />
          <Table
            size="small"
            rowKey={(row) => `${row.row}-${row.column ?? ''}`}
            columns={errorColumns}
            dataSource={preview.errors}
            pagination={false}
          />
        </Card>
      )}

      {preview.warnings.length > 0 && (
        <Card>
          <Alert
            type="warning"
            showIcon
            title={`${preview.warnings.length} 条待完善提示：保存后可在当前任务集中处理`}
            style={{ marginBottom: 16 }}
          />
          <Table
            size="small"
            rowKey={(row) => `${row.row}-${row.column ?? ''}`}
            columns={warningColumns}
            dataSource={preview.warnings}
            pagination={false}
          />
        </Card>
      )}

      <Collapse
        items={[
          {
            key: 'data',
            label: '查看全部数据与财务统计',
            children: (
              <Card>
                <div className="ux-kpi-grid">
                  {PREVIEW_STATS.map(({ key, title, money }) => (
                    <StatCard
                      key={key}
                      title={title}
                      value={
                        money ? formatAmount(stats[key]) : (stats[key] ?? 0)
                      }
                    />
                  ))}
                </div>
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
                      key: 'bills',
                      label: '历史账单',
                      children: (
                        <PreviewSheetTable
                          rows={preview.previewRows?.bills ?? []}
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
              </Card>
            ),
          },
        ]}
      />

      {!saved && (
        <Space>
          <Button
            type="primary"
            size="large"
            disabled={preview.validRows === 0}
            loading={confirmLoading}
            onClick={onConfirm}
          >
            保存可用资料并继续检查
          </Button>
          <Button size="large" disabled={confirmLoading} onClick={onReset}>
            重新上传
          </Button>
        </Space>
      )}
    </Space>
  );
}
