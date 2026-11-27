import { getMigrationImportsControllerDownloadBatchUrl } from '@rental-hub/api-client';
import { useMemo, useState } from 'react';
import { Alert, App, Button, Space, Tabs, Upload } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { ImportBatch } from '@rental-hub/api-client';
import { ConfirmButton, PageCard } from '../../components';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import BatchRowFormModal from './BatchRowFormModal';
import BatchRowsTable from './BatchRowsTable';
import type { ImportBatchRowItem, MigrationSheetKey } from './import-fields';
import { sheetRowItems } from './import-fields';
import type { ImportKindConfig } from './import-kind';

interface EditingRow {
  sheet: MigrationSheetKey;
  row: ImportBatchRowItem;
}

/** 迁入工作台：按工作表核对批次行、在线编辑、提交后整批启用经营 */
export default function BatchWorkbench({
  batchId,
  batch,
  config,
  loading,
}: {
  batchId: string;
  batch: ImportBatch;
  config: ImportKindConfig;
  loading: boolean;
}) {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [activeSheet, setActiveSheet] = useState<MigrationSheetKey>(
    config.sheets[0]?.key ?? 'apartments',
  );
  const [editing, setEditing] = useState<EditingRow | null>(null);
  const [adding, setAdding] = useState(false);

  const refreshBatch = async () => {
    await queryClient.invalidateQueries({
      queryKey: config.hooks.getGetBatchQueryKey(batchId),
    });
  };

  const confirmMutation = config.hooks.useConfirmBatch({
    mutation: {
      onSuccess: async (response) => {
        await refreshBatch();
        await queryClient.invalidateQueries({
          queryKey: config.hooks.getListBatchesQueryKey(),
        });
        message.success(config.copy.formatConfirmSuccess(response.data));
      },
      onError: showError,
    },
  });
  const removeMutation = config.hooks.useRemoveBatch({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: config.hooks.getListBatchesQueryKey(),
        });
        message.success('批次已清除');
        void navigate(config.listRoute);
      },
      onError: showError,
    },
  });
  const uploadMutation = config.hooks.useUploadBatchFile({
    mutation: {
      onSuccess: async () => {
        await refreshBatch();
        message.success('已按新文件替换批次行');
      },
      onError: showError,
    },
  });
  const deleteRowMutation = config.hooks.useDeleteBatchRow({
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
        getMigrationImportsControllerDownloadBatchUrl(batchId),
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
      title: config.copy.confirmModalTitle(batch.totalRows),
      content: config.copy.confirmModalContent,
      okText: '确认迁入',
      cancelText: '再看看',
      onOk: () => confirmMutation.mutateAsync({ batchId }),
    });
  };

  const deleteRow = deleteRowMutation.mutate;
  const sheetTabs = useMemo(
    () =>
      config.sheets.map((sheet) => ({
        key: sheet.key,
        label: `${sheet.title}（${sheetRowItems(batch.rows, sheet.key).length} 行）`,
        children: (
          <BatchRowsTable
            batch={batch}
            sheet={sheet.key}
            fields={sheet.fields}
            loading={loading}
            onEdit={(row) => setEditing({ sheet: sheet.key, row })}
            onDelete={(rowNumber) =>
              deleteRow({ batchId, sheet: sheet.key, rowNumber })
            }
          />
        ),
      })),
    [config, batch, batchId, loading, deleteRow],
  );

  const formOpen = adding || editing !== null;

  return (
    <>
      <PageCard>
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Alert
            type={errorRows ? 'warning' : 'success'}
            showIcon
            title={
              errorRows
                ? `各工作表共 ${batch.totalRows} 行，${errorRows} 行未通过校验，修正后才能提交迁入`
                : `各工作表共 ${batch.totalRows} 行，全部通过校验，可以提交迁入`
            }
            description={
              warningCount
                ? `另有 ${warningCount} 条提示（${config.copy.warningExamples}），已标记在对应工作表的对应行。`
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
            {(activeSheet !== 'apartments' ||
              !sheetRowItems(batch.rows, activeSheet).length) && (
              <Button onClick={() => setAdding(true)}>新增一行</Button>
            )}
            <ConfirmButton
              title="清除该批次？"
              description="草稿批次与其校验记录将一并删除。"
              danger
              size="middle"
              onConfirm={() => removeMutation.mutate({ batchId })}
            >
              清除批次
            </ConfirmButton>
          </Space>
        </Space>
      </PageCard>

      <PageCard title="批次行数据">
        <Tabs
          activeKey={activeSheet}
          onChange={(key) => setActiveSheet(key as MigrationSheetKey)}
          items={sheetTabs}
        />
      </PageCard>

      {formOpen && (
        <BatchRowFormModal
          batchId={batchId}
          config={config}
          sheet={editing?.sheet ?? activeSheet}
          open
          initial={editing?.row ?? null}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
