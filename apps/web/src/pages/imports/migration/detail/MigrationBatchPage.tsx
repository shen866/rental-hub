import SmartReview, { Overview } from '../../SmartReview';
import BatchMappingEditor from '../../BatchMappingEditor';
import BatchReviewIssues from '../../BatchReviewIssues';
import { getSheetRows, rowValues } from '../../batch-review-rows';
import usePageState from '../../../../hooks/usePageState';
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  AddOutline,
  DeleteOutline,
  DownlandOutline,
  SendOutline,
  UploadOutline,
} from 'antd-mobile-icons';
import { Button, Card, Dialog, Tabs, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../../../lib/businessRoutes';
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
import { useAuth } from '../../../../auth/AuthContext';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../../../components/DetailPageLayout/DetailPageLayout';
import { formatMoney, getErrorMessage } from '../../../../lib/format';
import { hasPermission } from '../../../../lib/permissions';
import MigrationRecord from './MigrationRecord';
import MigrationRowEditor from './MigrationRowEditor';
import MigrationBatchSummary from './MigrationBatchSummary';
import { downloadFile } from '../../../../lib/download-file';
import { readWorkbook } from '../migration-file';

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
  const { batchId = '', editSheet, editRow } = useParams();
  const location = useLocation();
  const navigate = useBusinessNavigate();
  const queryClient = useQueryClient();
  const { user, apartment } = useAuth();

  const [selectedPanel, setPanel] = usePageState('batchPanel', 'overview');
  const [activeSheet, setSheet] = usePageState<Sheet>('sheet', 'apartments');
  const editorSheet = migrationSheets.find(
    (config) => config.key === editSheet,
  );
  const sheet = editorSheet?.key ?? activeSheet;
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
        void navigate('/imports/migration', {
          replace: true,
          state: { returnToParent: true },
        });
      },
      onError: showError,
    },
  });
  const confirmBatch = useMigrationImportsControllerConfirmBatch({
    mutation: {
      onSuccess: async ({ data }) => {
        Toast.show({ icon: 'success', content: '迁入已完成' });
        await queryClient.invalidateQueries();
        if (data.apartmentId && hasPermission(user, 'apartment:view'))
          void navigate(`/apartments/${data.apartmentId}`, { replace: true });
      },
      onError: (error) => {
        showError(error);
        void refreshBatch();
      },
    },
  });
  const addRow = useMigrationImportsControllerAddBatchRow({
    mutation: {
      onSuccess: async () => {
        closeRowEditor();
        await refreshBatch();
      },
      onError: showError,
    },
  });
  const updateRow = useMigrationImportsControllerUpdateBatchRow({
    mutation: {
      onSuccess: async () => {
        closeRowEditor();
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
  const smart = batch?.workbookReview?.smart;
  const smartIssues = [
    ...(batch?.workbookReview?.issues ?? []).filter(
      (x) => x !== '请核对公寓、房间、租客及账单关联',
    ),
    ...(batch?.errors ?? []).map(
      (e) =>
        (migrationSheets.find((t) => t.key === e.sheet)?.title ?? '台账') +
        ' 第 ' +
        (typeof e.rowNumber === 'number' ? e.rowNumber : '—') +
        ' 行 · ' +
        (typeof e.message === 'string' ? e.message : '请核对记录'),
    ),
  ];
  const editable = batch?.status === 'PENDING';
  const panel =
    (selectedPanel === 'records' && editable && !smart) ||
    (selectedPanel === 'mapping' && batch?.workbookReview)
      ? selectedPanel
      : 'overview';
  const capacity = batch?.review;
  const extra =
    capacity?.roomLimit != null && capacity.roomLimit >= 0 && capacity.newRooms
      ? Math.max(
          0,
          (capacity.currentRooms ?? 0) + capacity.newRooms - capacity.roomLimit,
        )
      : 0;
  const canConfirm =
    !extra &&
    !!batch &&
    batch.totalRows > 0 &&
    !batch.failedRows &&
    !batch.workbookReview?.issues.length;
  const batchReady = !batchQuery.isLoading && !batchQuery.isError;
  const tabs =
    canManage && !editSheet && batch && editable && batchReady
      ? migrationSheets.map(({ key, title }) => ({
          key,
          title: `${title}（${getSheetRows(batch.rows, key).length}）`,
        }))
      : undefined;
  const review = batch?.review;
  const contractRows =
    sheet === 'apartments'
      ? review?.apartments
      : sheet === 'leases'
        ? review?.leases
        : undefined;
  const contracts = new Map(contractRows?.map((row) => [row.rowNumber, row]));
  const rows = batch ? getSheetRows(batch.rows, sheet) : [];

  const editing =
    editRow === 'new'
      ? 'new'
      : rows.find((row) => String(row.rowNumber) === editRow);
  function openRowEditor(row: number | 'new') {
    void navigate(`/imports/migration/${batchId}/${sheet}/${row}`, {
      state: { fromBatch: batchId },
    });
  }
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
  const submitRow = (
    values: Record<string, string>,
    monthlyFees?: { name: string; amount: number }[],
  ) => {
    if (!batchId) return;
    const set = {
      ...(monthlyFees ? { monthlyFees } : {}),
      ...Object.fromEntries(
        definitions.map(({ field }) => [field, values[field] ?? null]),
      ),
    };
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
    if (!batchId || !canConfirm) return;
    const accepted = await Dialog.confirm({
      title: `提交迁入 ${batch.totalRows} 行数据？`,
      content:
        (apartment
          ? '迁入「' + apartment.name + ' · ' + apartment.address + '」。'
          : '') +
        (review
          ? `共 ${review.roomCount} 间房、${review.leaseCount} 份租约。历史实收 ${formatMoney(review.received)}，实付 ${formatMoney(review.paid)}。确认后启用经营。`
          : '确认后启用经营。'),
      confirmText: '确认迁入',
      cancelText: '继续核对',
    });
    if (accepted)
      confirmBatch.mutate({ batchId, params: { revision: batch.updatedAt } });
  };
  function closeRowEditor() {
    const origin: unknown = location.state;
    if (
      origin &&
      typeof origin === 'object' &&
      'fromBatch' in origin &&
      origin.fromBatch === batchId
    )
      void navigate(-1);
    else
      void navigate(`/imports/migration/${batchId}`, {
        replace: true,
        state: { returnToParent: true },
      });
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = readWorkbook(event);
    if (file) uploadFile.mutate({ batchId, data: { file } });
  };
  if (!canManage) {
    return (
      <DetailPageLayout title="迁入详情" back="/imports/migration">
        <Card
          className="card-frame bg-surface"
          headerClassName="section-heading"
          title={<h2>数据迁移</h2>}
        >
          <p className="supporting-text">当前账号没有访问此功能的权限。</p>
        </Card>
      </DetailPageLayout>
    );
  }
  const compact = sheet === 'rooms' || sheet === 'openingBills';
  const completed = batch?.status === 'COMPLETED';
  if (editSheet) {
    if (batchQuery.isLoading || batchQuery.isError)
      return (
        <AsyncContent
          loading={batchQuery.isLoading}
          error={batchQuery.error}
          onRetry={() => void batchQuery.refetch()}
        >
          {null}
        </AsyncContent>
      );
    if (
      smart ||
      !editorSheet ||
      !editable ||
      !editing ||
      (sheet === 'apartments' && editing === 'new' && rows.length > 0)
    )
      return (
        <>
          <p>当前记录无法编辑。</p>
          <Button onClick={closeRowEditor}>返回迁入详情</Button>
        </>
      );
    return (
      <MigrationRowEditor
        key={location.pathname}
        sheet={editorSheet}
        rowNumber={editing === 'new' ? undefined : editing.rowNumber}
        initialValues={editing === 'new' ? {} : rowValues(editing)}
        pending={addRow.isPending || updateRow.isPending}
        onSave={submitRow}
        onClose={closeRowEditor}
      />
    );
  }
  return (
    <DetailPageLayout
      inShell
      title="迁入详情"
      back="/imports/migration"
      tabs={
        batch && batchReady
          ? {
              label: '迁入批次',
              activeKey: panel,
              onChange: setPanel,
              items: [
                { key: 'overview', title: '批次概览' },
                ...(editable && !smart
                  ? [{ key: 'records', title: '台账记录' }]
                  : []),
                ...(batch.workbookReview
                  ? [{ key: 'mapping', title: smart ? '原表复核' : '字段映射' }]
                  : []),
              ],
            }
          : undefined
      }
    >
      {tabs && panel === 'records' && (
        <div>
          <Tabs
            activeLineMode="fixed"
            className="content-tabs"
            aria-label="迁入详情页签"
            activeKey={sheet}
            onChange={(key) => setSheet(key as Sheet)}
          >
            {tabs.map(({ key, title }) => (
              <Tabs.Tab className="tab-item" key={key} title={title} />
            ))}
          </Tabs>
        </div>
      )}
      {panel === 'records' && batch && editable && batchReady && (
        <section>
          <div className="detail-list-heading">
            <h2>{sheetConfig.title}</h2>
            <div className="flex flex-wrap items-center gap-2">
              {(sheet !== 'apartments' || rows.length === 0) && (
                <Button size="small" onClick={() => openRowEditor('new')}>
                  <AddOutline aria-hidden="true" />
                  添加{sheetConfig.rowLabel}
                </Button>
              )}
            </div>
          </div>
          <div
            className={
              compact
                ? 'overflow-hidden rounded-ui-card [background:var(--adm-color-background)]'
                : 'grid gap-2'
            }
          >
            {rows.length === 0 && (
              <p className="p-3 text-muted">暂无{sheetConfig.rowLabel}记录</p>
            )}
            {rows.map((row) => (
              <MigrationRecord
                key={`${sheet}-${row.rowNumber}`}
                sheet={sheet}
                compact={compact}
                values={rowValues(row)}
                review={contracts.get(row.rowNumber)}
                rowNumber={row.rowNumber}
                errors={rowMessages(batch.errors, sheet, row.rowNumber)}
                warnings={rowMessages(batch.warnings, sheet, row.rowNumber)}
                onEdit={() => openRowEditor(row.rowNumber)}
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
      <AsyncContent
        loading={batchQuery.isLoading}
        error={batchQuery.error}
        empty={!batch}
        onRetry={() => void batchQuery.refetch()}
      >
        {batch && panel === 'overview' && (
          <MigrationBatchSummary batch={batch}>
            {editable && !canConfirm && (
              <div
                className="grid w-full gap-1 rounded-lg p-3 bg-(--surface-warning) text-status-warning text-ui-secondary"
                role="status"
              >
                <strong>暂时无法迁入</strong>
                {!batch.totalRows && <span>请先添加台账记录。</span>}
                {!!batch.failedRows && (
                  <span>
                    {batch.failedRows} 行未通过校验，请修正后重新核对。
                  </span>
                )}
                {!!batch.workbookReview?.issues.length && (
                  <span>
                    请先处理 {batch.workbookReview.issues.length} 项原表问题。
                  </span>
                )}
                {extra > 0 && (
                  <span>
                    房间额度不足，还差 {extra} 间。请调整额度或减少新增房间。
                  </span>
                )}
              </div>
            )}
            {smart && (
              <>
                <Overview smart={smart} />
                <Button
                  size="small"
                  color="primary"
                  onClick={() => setPanel('mapping')}
                >
                  查看原表与复核 {batch.workbookReview?.issues.length} 项
                </Button>
              </>
            )}
            {editable && !smart && (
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
      {batch?.workbookReview && smart && panel === 'mapping' && (
        <SmartReview
          smart={smart}
          batchId={batch.id}
          updatedAt={batch.updatedAt}
          digest={batch.workbookReview.digest}
          onSaved={refreshBatch}
          disabled={!editable}
          errors={smartIssues}
        />
      )}
      {batch?.workbookReview && !smart && (
        <div hidden={panel !== 'mapping'}>
          <BatchMappingEditor
            key={batch.updatedAt}
            batchId={batch.id}
            updatedAt={batch.updatedAt}
            editable={editable}
            review={batch.workbookReview}
            onSaved={refreshBatch}
          />
        </div>
      )}
      {batch && panel === 'overview' && (
        <section className="grid gap-3">
          {!smart && (
            <BatchReviewIssues
              batch={batch}
              onEdit={(target, row) =>
                void navigate(
                  `/imports/migration/${batch.id}/${target}/${row?.rowNumber ?? 'new'}`,
                  { state: { fromBatch: batch.id } },
                )
              }
              onMapping={() => setPanel('mapping')}
              onRefresh={refreshBatch}
            />
          )}
          {!!Object.keys(batch.leaseStatusCounts).length && (
            <p className="supporting-text">
              租约状态 ·{' '}
              {Object.entries(batch.leaseStatusCounts)
                .map(
                  ([status, count]) =>
                    `${({ ACTIVE: '在租', EXPIRED: '已到期', TERMINATED: '已终止' } as Record<string, string>)[status] ?? '待核对'} ${count}`,
                )
                .join(' · ')}
            </p>
          )}
        </section>
      )}
      {panel === 'overview' &&
        review &&
        editable &&
        batchReady &&
        batch.totalRows > 0 && (
          <Card className="card-frame bg-surface" title="接管核对">
            <p>
              {review.matchedApartmentId
                ? `复用公寓 · ${review.matchedApartmentName} · ${review.matchedAddress}`
                : getSheetRows(batch.rows, 'apartments').length === 1 &&
                    !batch.failedRows
                  ? '将建立公寓档案'
                  : '请核对公寓台账'}
            </p>
            {review.matchedApartmentId &&
              hasPermission(user, 'apartment:view') && (
                <Button
                  size="small"
                  onClick={() =>
                    void navigate(`/apartments/${review.matchedApartmentId}`)
                  }
                >
                  查看已有公寓
                </Button>
              )}
            <p>
              {review.newRooms != null && (
                <span className="block">
                  当前 {review.currentRooms} /{' '}
                  {review.roomLimit === -1 ? '不限' : review.roomLimit} 间 ·
                  匹配 {review.roomCount - review.newRooms} 间 · 新增{' '}
                  {review.newRooms} 间
                  {extra > 0
                    ? ' · 超出上限 ' + extra + ' 间，请先调整额度或减少新增房间'
                    : ''}
                </span>
              )}
              {review.roomCount} 间房 · {review.leaseCount} 份租约 ·{' '}
              {review.vacantRooms} 间空房
            </p>
            <p>
              历史实收 {formatMoney(review.received)} · 实付{' '}
              {formatMoney(review.paid)}
            </p>
            <p>
              押金实收 {formatMoney(review.tenantDeposits)} · 付房东押金余额{' '}
              {formatMoney(review.landlordDeposit)}
            </p>
            {migrationSheets
              .filter((item) =>
                batch.errors?.some((error) => error.sheet === item.key),
              )
              .map((item) => (
                <Button
                  key={item.key}
                  size="small"
                  onClick={() => {
                    setSheet(item.key);
                    setPanel(smart ? 'mapping' : 'records');
                  }}
                >
                  核对{item.title}问题
                </Button>
              ))}
          </Card>
        )}
      {panel === 'overview' && batch && completed && batchReady && (
        <section
          className="bg-surface rounded-ui-card border border-solid border-line py-0 px-4.5 [&_header]:flex
          [&_header]:items-center [&_header]:justify-between [&_header]:gap-2.5
          [&_header]:[padding:16px_0_12px]
          [&_header]:[border-bottom:1px_solid_var(--line)] [&_h2]:m-0 [&_h2]:text-[17px]
          [&_header_span]:text-muted [&_header_span]:font-normal [&_header_span]:text-[13px]"
        >
          <header>
            <h2>迁入结果</h2>
            <span>
              共 <b>{batch.totalRows}</b> 行
            </span>
          </header>
          <DescriptionList
            layout="rows"
            items={migrationSheets.map(({ key, title }) => ({
              id: key,
              label: title,
              value: (
                <>
                  <strong className="text-ui-title font-semibold tabular-nums">
                    {getSheetRows(batch.rows, key).length}
                  </strong>
                  <small className="ml-1.5 text-ui-meta text-muted">行</small>
                </>
              ),
            }))}
          />
        </section>
      )}
      {panel === 'overview' && batch && editable && batchReady && (
        <div className="grid gap-3">
          {' '}
          <Button
            size="middle"
            color="primary"
            disabled={!canConfirm}
            loading={confirmBatch.isPending}
            onClick={() => void confirm()}
          >
            <SendOutline aria-hidden="true" />
            确认迁入
          </Button>
          <details className="secondary-actions">
            <summary>更多批次操作</summary>
            <Button
              size="middle"
              color="danger"
              fill="outline"
              block
              loading={removeBatch.isPending}
              disabled={removeBatch.isPending || confirmBatch.isPending}
              onClick={async () => {
                if (
                  await Dialog.confirm({
                    content: `删除「${batch.fileName}」的整个待提交批次？共 ${batch.totalRows} 行。`,
                  })
                )
                  removeBatch.mutate({ batchId });
              }}
            >
              <DeleteOutline aria-hidden="true" />
              删除批次
            </Button>
          </details>
        </div>
      )}
      <input
        ref={inputRef}
        hidden
        type="file"
        accept=".xlsx"
        onChange={handleFileChange}
      />
    </DetailPageLayout>
  );
}
