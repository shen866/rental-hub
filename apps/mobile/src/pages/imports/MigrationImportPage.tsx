import type { ChangeEvent } from 'react';
import {
  AddOutline,
  DeleteOutline,
  DownlandOutline,
  FileOutline,
  SendOutline,
  UploadOutline,
} from 'antd-mobile-icons';
import { Dialog, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  migrationSheets,
  withBase,
  type MigrationSheetKey as Sheet,
  getMigrationImportsControllerDownloadBatchUrl,
  getMigrationImportsControllerDownloadTemplateUrl,
  getMigrationImportsControllerExportSystemDataUrl,
  getMigrationImportsControllerGetBatchQueryKey,
  getMigrationImportsControllerListBatchesQueryKey,
  useMigrationImportsControllerAddBatchRow,
  useMigrationImportsControllerConfirmBatch,
  useMigrationImportsControllerCreateBatch,
  useMigrationImportsControllerDeleteBatchRow,
  useMigrationImportsControllerGetBatch,
  useMigrationImportsControllerRemoveBatch,
  useMigrationImportsControllerUpdateBatchRow,
  useMigrationImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import PageHeader from '../../components/PageHeader';
import DetailPageLayout from '../../components/DetailPageLayout';
import DetailListSection from '../../components/DetailListSection';
import { getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import MigrationRecord from './MigrationRecord';
import MigrationBatchHistory from './MigrationBatchHistory';
import MigrationRowEditor from './MigrationRowEditor';
import MigrationBatchSummary from './MigrationBatchSummary';
import migrationRecordStyles from './MigrationRecord.module.css';
import styles from './MigrationHome.module.css';
import layoutStyles from '../../styles/layout.module.css';
import detailStyles from './MigrationBatchDetail.module.css';

type BatchRow = Record<string, unknown> & { rowNumber: number };

function getSheetRows(rows: unknown, sheet: Sheet): BatchRow[] {
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return [];
  const value = (rows as Record<string, unknown>)[sheet];
  if (!Array.isArray(value)) return [];
  return value.filter(
    (row): row is BatchRow =>
      Boolean(row) &&
      typeof row === 'object' &&
      Number.isFinite((row as BatchRow).rowNumber),
  );
}

function rowValues(row: BatchRow): Record<string, unknown> {
  const nested = row.values ?? row.data ?? row;
  if (!nested || typeof nested !== 'object' || Array.isArray(nested)) return {};
  return nested as Record<string, unknown>;
}

function rowMessages(
  messages: readonly unknown[] | null | undefined,
  sheet: Sheet,
  rowNumber: number,
) {
  return (messages ?? [])
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object',
    )
    .filter(
      (item) =>
        item.rowNumber === rowNumber &&
        (item.sheet === undefined || item.sheet === sheet),
    )
    .map((item) => {
      const field =
        typeof item.field === 'string'
          ? (migrationSheets
              .find((entry) => entry.key === sheet)
              ?.fields.find((entry) => entry.field === item.field)?.label ??
            item.field)
          : '';
      const message = typeof item.message === 'string' ? item.message : '';
      return field ? `${field}：${message}` : message;
    })
    .filter(Boolean);
}

async function downloadFile(url: string, filename: string) {
  const token = localStorage.getItem('token');
  const response = await fetch(withBase(url), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error(`下载失败：${await response.text()}`);
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(objectUrl);
}

/** 手机端数据迁移批次列表、校验行编辑与确认提交。 */
export default function MigrationImportPage() {
  const { batchId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [sheet, setSheet] = useState<Sheet>('apartments');
  const [editing, setEditing] = useState<BatchRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [downloadPending, setDownloadPending] = useState(false);
  const [templatePending, setTemplatePending] = useState(false);
  const [exportPending, setExportPending] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const canManage = hasPermission(user, 'import:manage');

  const batchQuery = useMigrationImportsControllerGetBatch(batchId ?? '', {
    query: { enabled: canManage && Boolean(batchId) },
  });

  const refreshBatch = async () => {
    if (batchId) {
      await queryClient.invalidateQueries({
        queryKey: getMigrationImportsControllerGetBatchQueryKey(batchId),
      });
    }
    await queryClient.invalidateQueries({
      queryKey: getMigrationImportsControllerListBatchesQueryKey(),
    });
  };
  const showError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });

  const createBatch = useMigrationImportsControllerCreateBatch({
    mutation: {
      onSuccess: async (response) => {
        await refreshBatch();
        void navigate(`/imports/migration/${response.data.id}`);
      },
      onError: showError,
    },
  });
  const uploadFile = useMigrationImportsControllerUploadBatchFile({
    mutation: { onSuccess: refreshBatch, onError: showError },
  });
  const removeBatch = useMigrationImportsControllerRemoveBatch({
    mutation: {
      onSuccess: async () => {
        await refreshBatch();
        void navigate('/imports/migration');
      },
      onError: showError,
    },
  });
  const confirmBatch = useMigrationImportsControllerConfirmBatch({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '迁入已完成' });
        await refreshBatch();
      },
      onError: showError,
    },
  });
  const addRow = useMigrationImportsControllerAddBatchRow({
    mutation: {
      onSuccess: async () => {
        setAdding(false);
        await refreshBatch();
      },
      onError: showError,
    },
  });
  const updateRow = useMigrationImportsControllerUpdateBatchRow({
    mutation: {
      onSuccess: async () => {
        setEditing(null);
        await refreshBatch();
      },
      onError: showError,
    },
  });
  const deleteRow = useMigrationImportsControllerDeleteBatchRow({
    mutation: { onSuccess: refreshBatch, onError: showError },
  });

  const canExport = hasPermission(user, 'data:export');
  const sheetConfig = migrationSheets.find((entry) => entry.key === sheet);
  const definitions = sheetConfig.fields;
  const batch = batchQuery.data?.data;
  const pageHeader = (
    <PageHeader
      title={batch ? `迁入 · ${batch.fileName}` : '数据迁移'}
      back={'/more'}
    />
  );
  const rows = batch ? getSheetRows(batch.rows, sheet) : [];

  const download = async (url: string, filename: string) => {
    setDownloadPending(true);
    try {
      await downloadFile(url, filename);
    } catch (error) {
      showError(error);
    } finally {
      setDownloadPending(false);
    }
  };
  /** 校验文件后新建批次或替换当前批次文件。 */
  const upload = (file?: File) => {
    if (!file) return;
    if (
      !file.name.toLowerCase().endsWith('.xlsx') ||
      file.size > 5 * 1024 * 1024
    ) {
      Toast.show({ icon: 'fail', content: '请选择不超过 5 MB 的 .xlsx 文件' });
      return;
    }
    if (replacing && batchId) uploadFile.mutate({ batchId, data: { file } });
    else createBatch.mutate({ data: { file } });
    setReplacing(false);
  };
  /** 按当前工作表提交新增或编辑的行。 */
  const submitRow = (values: Record<string, string>) => {
    if (!batchId) return;
    const set = Object.fromEntries(
      definitions.map(({ field }) => [field, values[field] ?? null]),
    );
    if (editing) {
      updateRow.mutate({
        batchId,
        sheet,
        rowNumber: editing.rowNumber,
        data: { set },
      });
    } else {
      addRow.mutate({ batchId, sheet, data: { set } });
    }
  };
  /** 确认当前批次通过校验后提交迁入。 */
  const confirm = async () => {
    if (!batchId || !batch || batch.totalRows === 0 || batch.failedRows > 0)
      return;
    const accepted = await Dialog.confirm({
      title: `提交迁入 ${batch.totalRows} 行数据？`,
      content:
        '确认后将按后端迁入规则创建或更新公寓与租约，并启用后续经营流程。',
      confirmText: '确认迁入',
      cancelText: '继续核对',
    });
    if (accepted) confirmBatch.mutate({ batchId });
  };
  /** 下载导入模板，并在请求结束时恢复按钮状态。 */
  const downloadTemplate = async () => {
    setTemplatePending(true);
    try {
      await downloadFile(
        getMigrationImportsControllerDownloadTemplateUrl(),
        'migration-import-template.xlsx',
      );
    } catch (error) {
      showError(error);
    } finally {
      setTemplatePending(false);
    }
  };
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    upload(event.target.files?.[0]);
    event.target.value = '';
  };
  /** 导出系统数据文件，并在请求结束时恢复按钮状态。 */
  const exportSystemData = async () => {
    setExportPending(true);
    try {
      await downloadFile(
        getMigrationImportsControllerExportSystemDataUrl(),
        'migration-export.zip',
      );
    } catch (error) {
      showError(error);
    } finally {
      setExportPending(false);
    }
  };
  function openReplacementPicker() {
    setReplacing(true);
    inputRef.current?.click();
  }
  function closeRowEditor() {
    setAdding(false);
    setEditing(null);
  }

  if (!canManage && (batchId || !canExport)) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Section title="数据迁移">
          <p className={layoutStyles.emptyHint}>
            当前账号没有访问此功能的权限。
          </p>
        </Section>
      </div>
    );
  }

  if (batchId) {
    const compact = sheet === 'rooms' || sheet === 'openingBills';
    const completed = batch?.status === 'COMPLETED';
    const editable = batch?.status === 'PENDING';
    const batchReady = !batchQuery.isLoading && !batchQuery.isError;
    return (
      <DetailPageLayout
        title="迁入详情"
        back="/imports/migration"
        tabs={
          batch && editable && batchReady
            ? {
                items: migrationSheets.map((item) => ({
                  key: item.key,
                  title: `${item.title}（${getSheetRows(batch.rows, item.key).length}）`,
                })),
                activeKey: sheet,
                onChange: (key) => setSheet(key as Sheet),
              }
            : undefined
        }
      >
        <AsyncContent
          loading={batchQuery.isLoading}
          error={batchQuery.error}
          empty={!batch}
          onRetry={() => void batchQuery.refetch()}
        >
          {batch && (
            <MigrationBatchSummary batch={batch}>
              {editable && (
                <ActionButton
                  icon={<UploadOutline />}
                  size="small"
                  onClick={openReplacementPicker}
                >
                  替换 Excel
                </ActionButton>
              )}
              <ActionButton
                icon={<DownlandOutline />}
                size="small"
                loading={downloadPending}
                onClick={() =>
                  void download(
                    getMigrationImportsControllerDownloadBatchUrl(batch.id),
                    `${batch.fileName}.xlsx`,
                  )
                }
              >
                下载批次
              </ActionButton>
            </MigrationBatchSummary>
          )}
        </AsyncContent>
        {batch && completed && batchReady && (
          <section className={detailStyles.results}>
            <header>
              <h2>迁入结果</h2>
              <span>
                共 <b>{batch.totalRows}</b> 行
              </span>
            </header>
            <dl>
              {migrationSheets.map(({ key, title }) => (
                <div key={key}>
                  <dt>{title}</dt>
                  <dd>
                    {getSheetRows(batch.rows, key).length}
                    <small>行</small>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {batch && editable && batchReady && (
          <DetailListSection
            title="台账记录"
            extra={
              <div className={layoutStyles.inlineActions}>
                {(sheet !== 'apartments' || rows.length === 0) && (
                  <ActionButton
                    icon={<AddOutline />}
                    onClick={() => setAdding(true)}
                  >
                    新增一行
                  </ActionButton>
                )}
                <ActionButton
                  icon={<SendOutline />}
                  color="primary"
                  disabled={batch.totalRows === 0 || batch.failedRows > 0}
                  loading={confirmBatch.isPending}
                  onClick={() => void confirm()}
                >
                  确认迁入
                </ActionButton>
                <ActionButton
                  icon={<DeleteOutline />}
                  color="danger"
                  fill="outline"
                  loading={removeBatch.isPending}
                  onClick={async () => {
                    if (
                      await Dialog.confirm({
                        content: '删除整个待提交批次？',
                      })
                    )
                      removeBatch.mutate({ batchId });
                  }}
                >
                  删除批次
                </ActionButton>
              </div>
            }
          >
            <div
              className={
                compact
                  ? migrationRecordStyles.continuous
                  : migrationRecordStyles.cards
              }
            >
              {rows.map((row) => (
                <MigrationRecord
                  key={row.rowNumber}
                  sheet={sheet}
                  compact={compact}
                  values={rowValues(row)}
                  rowNumber={row.rowNumber}
                  errors={rowMessages(batch.errors, sheet, row.rowNumber)}
                  warnings={rowMessages(batch.warnings, sheet, row.rowNumber)}
                  onEdit={() => setEditing(row)}
                  deleting={deleteRow.isPending}
                  onDelete={() => {
                    if (deleteRow.isPending) return;
                    void Dialog.confirm({
                      content: `删除第 ${row.rowNumber} 行？`,
                    }).then((confirmed) => {
                      if (confirmed)
                        deleteRow.mutate({
                          batchId,
                          sheet,
                          rowNumber: row.rowNumber,
                        });
                    });
                  }}
                />
              ))}
            </div>
          </DetailListSection>
        )}
        <input
          ref={inputRef}
          hidden
          type="file"
          accept=".xlsx"
          onChange={handleFileChange}
        />
        {(adding || editing) && (
          <MigrationRowEditor
            key={`${sheet}-${editing?.rowNumber ?? 'new'}`}
            definitions={definitions}
            sections={sheetConfig.sections}
            rowNumber={editing?.rowNumber}
            initialValues={editing ? rowValues(editing) : {}}
            pending={addRow.isPending || updateRow.isPending}
            onSave={submitRow}
            onClose={closeRowEditor}
          />
        )}
      </DetailPageLayout>
    );
  }

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      {canManage && (
        <section className={styles.importPanel}>
          <div className={styles.heading}>
            <span className={styles.fileIcon}>
              <FileOutline />
            </span>
            <h2>迁入公寓</h2>
            <button
              type="button"
              className={styles.help}
              onClick={() =>
                void Dialog.alert({
                  title: '填写说明',
                  content: (
                    <div className={styles.guide}>
                      <p>
                        <strong>公寓台账</strong>
                        填写房东、拿房合同及通用费用。公寓和租约编号由系统生成。
                      </p>
                      <p>
                        <strong>出租单元与租约</strong>
                        每份在住租约填一行，房间自动建档。空房或需补充户型时填写出租单元。
                      </p>
                      <p>
                        <strong>历史账单（选填）</strong>
                        应收按房间号关联租约，应付关联拿房合同。
                      </p>
                      <p>
                        每张明细表最多 1000 行。上传后核对批次，再确认迁入。
                      </p>
                    </div>
                  ),
                  confirmText: '知道了',
                })
              }
            >
              填写说明
            </button>
          </div>
          <p className={styles.fileHint}>
            每套公寓一个 Excel 文件 · .xlsx · 上限 5 MB
          </p>
          <div className={styles.actions}>
            <ActionButton
              icon={<UploadOutline />}
              color="primary"
              loading={createBatch.isPending}
              onClick={() => inputRef.current?.click()}
            >
              上传工作簿
            </ActionButton>
            <ActionButton
              icon={<DownlandOutline />}
              loading={templatePending}
              onClick={downloadTemplate}
            >
              下载模板
            </ActionButton>
          </div>
          <input
            ref={inputRef}
            hidden
            type="file"
            accept=".xlsx"
            onChange={handleFileChange}
          />
        </section>
      )}
      {canExport && (
        <section className={styles.exportPanel}>
          <div>
            <h2>导出公寓</h2>
            <p>每套公寓独立成表，打包下载</p>
          </div>
          <ActionButton
            icon={<DownlandOutline />}
            loading={exportPending}
            onClick={exportSystemData}
          >
            导出 ZIP
          </ActionButton>
        </section>
      )}
      {canManage && <MigrationBatchHistory />}
    </div>
  );
}
