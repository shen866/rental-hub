import { useState } from 'react';
import { Alert, App, Button, Space, Upload } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  getImportsControllerGetBatchQueryKey,
  getImportsControllerListBatchesQueryKey,
  useImportsControllerConfirmBatch,
  useImportsControllerDeleteBatchRow,
  useImportsControllerRemoveBatch,
  useImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import type { ImportBatch } from '@rental-hub/api-client';
import { ConfirmButton, PageCard } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import BatchRowFormModal from './BatchRowFormModal';
import BatchRowsTable from './BatchRowsTable';
import type { ImportBatchRowsItem } from '@rental-hub/api-client';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');

/** 迁入工作台：核对批次行、在线编辑、提交后整批启用经营 */
export default function BatchWorkbench({
  batchId,
  batch,
  loading,
}: {
  batchId: string;
  batch: ImportBatch;
  loading: boolean;
}) {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<ImportBatchRowsItem | null>(null);
  const [adding, setAdding] = useState(false);

  const refreshBatch = async () => {
    await queryClient.invalidateQueries({
      queryKey: getImportsControllerGetBatchQueryKey(batchId),
    });
  };

  const confirmMutation = useImportsControllerConfirmBatch({
    mutation: {
      onSuccess: async (response) => {
        await refreshBatch();
        await queryClient.invalidateQueries({
          queryKey: getImportsControllerListBatchesQueryKey(),
        });
        const { created, updated, unchanged } = response.data;
        message.success(
          `迁入完成：新建 ${created} 份，更新 ${updated} 份${unchanged ? `，无变化 ${unchanged} 份` : ''}`,
        );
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
        void navigate('/imports/history');
      },
      onError: showError,
    },
  });
  const uploadMutation = useImportsControllerUploadBatchFile({
    mutation: {
      onSuccess: async () => {
        await refreshBatch();
        message.success('已按新文件替换批次行');
      },
      onError: showError,
    },
  });
  const deleteRowMutation = useImportsControllerDeleteBatchRow({
    mutation: { onSuccess: refreshBatch, onError: showError },
  });

  /** 校验文件后整体替换批次行 */
  const replaceFile = (file: File) => {
    if (
      !file.name.toLowerCase().endsWith('.xlsx') ||
      file.size > 5 * 1024 * 1024
    ) {
      message.error('请选择不超过 5 MB 的 .xlsx 文件');
      return Upload.LIST_IGNORE;
    }
    uploadMutation.mutate({ batchId, data: { file } });
    return Upload.LIST_IGNORE;
  };

  const downloadMutation = useMutation({
    mutationFn: () =>
      downloadFile(
        `${API_BASE}/staff/imports/history/batches/${batchId}/download`,
        `${batch.fileName}.xlsx`,
      ),
    onError: showError,
  });

  const errorRows = batch.failedRows;
  const canSubmit = batch.totalRows > 0 && errorRows === 0;
  const warningCount = (batch.warnings ?? []).length;

  /** 提交前的整体确认，明示自动规则结果 */
  const confirmImport = () => {
    modal.confirm({
      title: `提交迁入 ${batch.totalRows} 行租约？`,
      content:
        '提交后系统将生成租约编号、按「全部收齐」登记押金、以上期读数接续水电计费；迁入租约一律按在住处理、立即启用出账，结束日期早于今天的转为不定期租约。批次中任一行校验失败则整批不落地。',
      okText: '确认迁入',
      cancelText: '再看看',
      onOk: () => confirmMutation.mutate({ batchId }),
    });
  };

  return (
    <>
      <PageCard>
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Alert
            type={errorRows ? 'warning' : 'success'}
            showIcon
            title={
              errorRows
                ? `共 ${batch.totalRows} 行，${errorRows} 行未通过校验，修正后才能提交迁入`
                : `共 ${batch.totalRows} 行，全部通过校验，可以提交迁入`
            }
            description={
              warningCount
                ? `另有 ${warningCount} 条提示（占位租客、转不定期租约等），已标记在对应行。`
                : undefined
            }
          />
          <Space wrap>
            <Button
              type="primary"
              disabled={!canSubmit}
              loading={confirmMutation.isPending}
              onClick={confirmImport}
            >
              提交迁入（{batch.totalRows} 行）
            </Button>
            <Upload
              accept=".xlsx"
              showUploadList={false}
              beforeUpload={replaceFile}
              disabled={uploadMutation.isPending}
            >
              <Button loading={uploadMutation.isPending}>重新上传 Excel</Button>
            </Upload>
            <Button
              loading={downloadMutation.isPending}
              onClick={() => downloadMutation.mutate()}
            >
              下载当前数据
            </Button>
            <Button onClick={() => setAdding(true)}>新增一行</Button>
            <ConfirmButton
              title="清除该批次？"
              description="草稿批次与其校验记录将一并删除。"
              danger
              onConfirm={() => removeMutation.mutate({ batchId })}
            >
              清除批次
            </ConfirmButton>
          </Space>
        </Space>
      </PageCard>

      <PageCard title="租约资料">
        <BatchRowsTable
          batch={batch}
          loading={loading}
          onEdit={setEditing}
          onDelete={(rowNumber) =>
            deleteRowMutation.mutate({ batchId, rowNumber })
          }
        />
      </PageCard>

      <BatchRowFormModal
        batchId={batchId}
        open={adding || editing !== null}
        initial={editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
      />
    </>
  );
}
