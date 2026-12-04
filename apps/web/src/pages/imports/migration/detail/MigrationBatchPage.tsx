import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  AddOutline,
  DeleteOutline,
  DownlandOutline,
  SendOutline,
  UploadOutline,
} from 'antd-mobile-icons';
import { Button, Card, Dialog, Toast, NavBar } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
  migrationSheets,
  type MigrationSheetKey as Sheet,
  getMigrationImportsControllerDownloadBatchUrl,
  getMigrationImportsControllerGetBatchQueryKey,
  getMigrationImportsControllerListBatchesQueryKey,
  useMigrationImportsControllerAddBatchRow,
  useMigrationImportsControllerConfirmBatch,
  useMigrationImportsControllerDeleteBatchRow,
  useMigrationImportsControllerGetBatch,
  useMigrationImportsControllerRemoveBatch,
  useMigrationImportsControllerUpdateBatchRow,
  useMigrationImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import { useAuth } from '../../../../auth/AuthContext';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import usePageBack from '../../../../hooks/usePageBack';
import DetailPageLayout from '../../../../components/DetailPageLayout/DetailPageLayout';
import { getErrorMessage } from '../../../../lib/format';
import { hasPermission } from '../../../../lib/permissions';
import MigrationRecord from './MigrationRecord';
import MigrationRowEditor from './MigrationRowEditor';
import MigrationBatchSummary from './MigrationBatchSummary';
import { downloadFile, readWorkbook } from '../migration-file';
import cardStyles from '../../../../styles/card.module.css';
import headerStyles from '../../../../styles/page-header.module.css';
import migrationRecordStyles from './MigrationBatchPage.module.css';
import layoutStyles from '../../../../styles/layout.module.css';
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

/** 编辑指定迁入批次的工作表并提交校验通过的数据。 */
export default function MigrationBatchPage() {
  const goBack = usePageBack();
  const { batchId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [sheet, setSheet] = useState<Sheet>('apartments');
  const [editing, setEditing] = useState<BatchRow | 'new' | null>(null);
  const [formTarget, rowTransition] = usePopupTarget(editing);
  const formRow = formTarget === 'new' ? null : formTarget;
  const [downloadPending, setDownloadPending] = useState(false);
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
        setEditing(null);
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

  const sheetConfig = migrationSheets.find((entry) => entry.key === sheet);
  const definitions = sheetConfig.fields;
  const batch = batchQuery.data?.data;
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
  /** 按当前工作表提交新增或编辑的行。 */
  const submitRow = (values: Record<string, string>) => {
    if (!batchId) return;
    const set = Object.fromEntries(
      definitions.map(({ field }) => [field, values[field] ?? null]),
    );
    if (!editing) return;
    if (editing !== 'new') {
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
  function closeRowEditor() {
    setEditing(null);
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = readWorkbook(event);
    if (file) uploadFile.mutate({ batchId, data: { file } });
  };
  const pageHeader = (
    <header className={headerStyles.pageHeader}>
      <NavBar
        className={headerStyles.pageHeaderNav}
        onBack={() => goBack('/imports/migration')}
      >
        <h1>迁入详情</h1>
      </NavBar>
    </header>
  );
  if (!canManage) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Card
          className={cardStyles.card}
          headerClassName={cardStyles.sectionHeading}
          title={<h2>数据迁移</h2>}
        >
          <p className={layoutStyles.emptyHint}>
            当前账号没有访问此功能的权限。
          </p>
        </Card>
      </div>
    );
  }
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
              <Button size="small" onClick={() => inputRef.current?.click()}>
                <UploadOutline aria-hidden="true" />
                替换 Excel
              </Button>
            )}
            <Button
              size="small"
              loading={downloadPending}
              onClick={() =>
                void download(
                  getMigrationImportsControllerDownloadBatchUrl(batch.id),
                  `${batch.fileName}.xlsx`,
                )
              }
            >
              <DownlandOutline aria-hidden="true" />
              下载批次
            </Button>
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
        <section>
          <div className={layoutStyles.detailListHeading}>
            <h2>台账记录</h2>
            <div className={layoutStyles.inlineActions}>
              {(sheet !== 'apartments' || rows.length === 0) && (
                <Button size="small" onClick={() => setEditing('new')}>
                  <AddOutline aria-hidden="true" />
                  新增一行
                </Button>
              )}
              <Button
                size="small"
                color="primary"
                disabled={batch.totalRows === 0 || batch.failedRows > 0}
                loading={confirmBatch.isPending}
                onClick={() => void confirm()}
              >
                <SendOutline aria-hidden="true" />
                确认迁入
              </Button>
              <Button
                size="small"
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
                <DeleteOutline aria-hidden="true" />
                删除批次
              </Button>
            </div>
          </div>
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
        </section>
      )}
      <input
        ref={inputRef}
        hidden
        type="file"
        accept=".xlsx"
        onChange={handleFileChange}
      />
      {formTarget && (
        <MigrationRowEditor
          key={`${sheet}-${formRow?.rowNumber ?? 'new'}`}
          definitions={definitions}
          sections={sheetConfig.sections}
          transition={rowTransition}
          rowNumber={formRow?.rowNumber}
          initialValues={formRow ? rowValues(formRow) : {}}
          pending={addRow.isPending || updateRow.isPending}
          onSave={submitRow}
          onClose={closeRowEditor}
        />
      )}
    </DetailPageLayout>
  );
}
