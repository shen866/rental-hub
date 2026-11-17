import useCardList from '../hooks/useCardList';
import CardListLoader from '../components/CardListLoader';
import { Button, Collapse, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector, TextArea, Tabs } from '../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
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
  migrationImportsControllerListBatches,
  useMigrationImportsControllerRemoveBatch,
  useMigrationImportsControllerUpdateBatchRow,
  useMigrationImportsControllerUploadBatchFile,
  type ImportBatch,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import AsyncContent from '../components/AsyncContent';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import PageHeader from '../components/PageHeader';
import { getErrorMessage, formatDateTime } from '../lib/format';
import { hasPermission } from '../lib/permissions';
import layoutStyles from '../styles/layout.module.css';
import metricStyles from '../styles/metric.module.css';
import popupStyles from '../styles/popup.module.css';
import recordStyles from '../styles/record.module.css';

type Sheet = 'apartments' | 'leases';
type BatchStatus = 'PENDING' | 'COMPLETED' | 'FAILED';
type BatchRow = Record<string, unknown> & { rowNumber: number };

const SHEETS: Array<{ key: Sheet; title: string }> = [
  { key: 'apartments', title: '公寓台账' },
  { key: 'leases', title: '租约台账' },
];

const fields: Record<Sheet, string[]> = {
  apartments: [
    'apartmentCode',
    'apartmentName',
    'address',
    'landlordName',
    'landlordPhone',
    'startDate',
    'endDate',
    'rentAmount',
    'rentCycle',
    'paymentDay',
    'rentStartDate',
    'escalations',
    'depositAmount',
    'depositPaidAmount',
    'waterUnitPrice',
    'powerUnitPrice',
    'waterBaseline',
    'powerBaseline',
    'note',
  ],
  leases: [
    'leaseRef',
    'apartmentCode',
    'roomNo',
    'tenantName',
    'tenantPhone',
    'emergencyContact',
    'paymentDay',
    'startDate',
    'endDate',
    'rentAmount',
    'managementFee',
    'networkFee',
    'sanitationFee',
    'depositAmount',
    'depositPaidAmount',
    'keyDepositAmount',
    'keyDepositPaidAmount',
    'waterUnitPrice',
    'powerUnitPrice',
    'waterBaseline',
    'powerBaseline',
    'note',
  ],
};

const fieldLabels: Record<string, string> = {
  apartmentCode: '公寓编号',
  apartmentName: '公寓名称',
  address: '公寓地址',
  landlordName: '房东姓名',
  landlordPhone: '房东手机号',
  startDate: '开始日期',
  endDate: '结束日期',
  rentAmount: '租金',
  rentCycle: '付款周期',
  paymentDay: '每期付款日',
  rentStartDate: '起收租日期',
  escalations: '租金递增规则 JSON',
  depositAmount: '押金',
  depositPaidAmount: '押金实际余额',
  waterUnitPrice: '水费单价',
  powerUnitPrice: '电费单价',
  waterBaseline: '水表上期读数',
  powerBaseline: '电表上期读数',
  note: '备注',
  roomNo: '房间号',
  leaseRef: '租约编号',
  tenantName: '租客姓名',
  tenantPhone: '租客手机号',
  emergencyContact: '紧急联系人',
  managementFee: '管理费',
  networkFee: '网费',
  sanitationFee: '卫生费',
  keyDepositAmount: '钥匙押金',
  keyDepositPaidAmount: '钥匙押金实际余额',
};

const primaryFields: Record<Sheet, string[]> = {
  apartments: [
    'apartmentCode',
    'apartmentName',
    'landlordName',
    'startDate',
    'endDate',
    'rentAmount',
  ],
  leases: [
    'apartmentCode',
    'roomNo',
    'tenantName',
    'tenantPhone',
    'startDate',
    'endDate',
    'rentAmount',
    'waterUnitPrice',
    'powerUnitPrice',
    'waterBaseline',
    'powerBaseline',
  ],
};

const requiredFields: Record<Sheet, string[]> = {
  apartments: [
    'apartmentCode',
    'apartmentName',
    'landlordName',
    'startDate',
    'endDate',
    'rentAmount',
  ],
  leases: [
    'apartmentCode',
    'roomNo',
    'startDate',
    'rentAmount',
    'waterUnitPrice',
    'powerUnitPrice',
    'waterBaseline',
    'powerBaseline',
  ],
};

const numericFields = new Set([
  'paymentDay',
  'rentAmount',
  'managementFee',
  'networkFee',
  'sanitationFee',
  'depositAmount',
  'depositPaidAmount',
  'keyDepositAmount',
  'keyDepositPaidAmount',
  'waterUnitPrice',
  'powerUnitPrice',
  'waterBaseline',
  'powerBaseline',
]);

const dateFields = new Set(['startDate', 'endDate', 'rentStartDate']);

function displayValue(value: unknown) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '—';
}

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
          ? (fieldLabels[item.field] ?? item.field)
          : '';
      const message = typeof item.message === 'string' ? item.message : '';
      return field ? `${field}：${message}` : message;
    })
    .filter(Boolean);
}

async function downloadFile(url: string, filename: string) {
  const token = localStorage.getItem('token');
  const env = import.meta.env as ImportMeta['env'] & {
    VITE_API_BASE_PATH?: string;
  };
  const pathBase = (env.VITE_API_BASE_PATH ?? env.BASE_URL).replace(/\/$/, '');
  const response = await fetch(`${pathBase}${url}`, {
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

/** 手机端数据迁入批次列表、校验行编辑与确认提交。 */
export default function MigrationImportPage() {
  const { batchId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canManage = hasPermission(user, 'import:manage');
  const canExport = hasPermission(user, 'data:export');
  const inputRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<Sheet>('apartments');
  const [editing, setEditing] = useState<BatchRow | null>(null);
  const [adding, setAdding] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [downloadPending, setDownloadPending] = useState(false);
  const [templatePending, setTemplatePending] = useState(false);
  const [exportPending, setExportPending] = useState(false);
  const [batchStatus, setBatchStatus] = useState<BatchStatus | undefined>();
  const batches = useCardList(
    migrationImportsControllerListBatches,
    getMigrationImportsControllerListBatchesQueryKey,
    { pageSize: 20, status: batchStatus },
    { query: { enabled: canManage && !batchId } },
  );
  const batchQuery = useMigrationImportsControllerGetBatch(batchId ?? '', {
    query: { enabled: canManage && Boolean(batchId) },
  });
  const batch = batchQuery.data?.data;
  const pageHeader = (
    <PageHeader
      title={batch ? `迁入 · ${batch.fileName}` : '数据迁入'}
      back={'/more'}
    />
  );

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
    mutation: { onSuccess: refreshBatch, onError: showError },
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
  const submitRow = (values: Record<string, string>) => {
    if (!batchId) return;
    const set = Object.fromEntries(
      fields[sheet].map((field) => [field, values[field] ?? null]),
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

  if (!canManage) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Section title="数据迁入">
          <p className={layoutStyles.emptyHint}>当前账号没有数据迁入权限。</p>
        </Section>
      </div>
    );
  }

  if (batchId) {
    const completed = batch?.status === 'COMPLETED';
    const editable = batch?.status === 'PENDING';
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Section title={batch ? `迁入批次 · ${batch.fileName}` : '迁入批次'}>
          <div className={layoutStyles.inlineActions}>
            <Button
              size="small"
              onClick={() => void navigate('/imports/migration')}
            >
              返回批次列表
            </Button>
            {batch && editable && (
              <Button
                size="small"
                onClick={() => {
                  setReplacing(true);
                  inputRef.current?.click();
                }}
              >
                替换 Excel
              </Button>
            )}
            {batch && (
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
                下载批次
              </Button>
            )}
          </div>
          <AsyncContent
            loading={batchQuery.isLoading}
            error={batchQuery.error}
            empty={!batch}
            onRetry={() => void batchQuery.refetch()}
          >
            {batch && (
              <>
                <p className={recordStyles.recordRowDescription}>
                  {batch.status === 'COMPLETED'
                    ? '已完成'
                    : batch.status === 'FAILED'
                      ? '失败'
                      : '待确认'}{' '}
                  · {batch.totalRows} 行 · {batch.failedRows} 行校验失败 ·
                  更新于 {formatDateTime(batch.updatedAt)}
                </p>
                {editable && (
                  <Tabs
                    activeKey={sheet}
                    onChange={(key) => setSheet(key as Sheet)}
                  >
                    {SHEETS.map((item) => (
                      <Tabs.Tab
                        key={item.key}
                        title={`${item.title}（${getSheetRows(batch.rows, item.key).length}）`}
                      />
                    ))}
                  </Tabs>
                )}
                {completed ? (
                  <Section title="迁入结果">
                    <pre className={recordStyles.recordRowDescription}>
                      {JSON.stringify(batch.result, null, 2)}
                    </pre>
                  </Section>
                ) : editable ? (
                  <>
                    {(batch.errors?.length ?? 0) > 0 && (
                      <p className={layoutStyles.emptyHint}>
                        批次有校验错误，请编辑对应行后再提交。
                      </p>
                    )}
                    <div className={recordStyles.recordList}>
                      {rows.map((row) => {
                        const values = rowValues(row);
                        const errors = rowMessages(
                          batch.errors,
                          sheet,
                          row.rowNumber,
                        );
                        const warnings = rowMessages(
                          batch.warnings,
                          sheet,
                          row.rowNumber,
                        );
                        return (
                          <article
                            className={recordStyles.recordRow}
                            key={row.rowNumber}
                          >
                            <div className={recordStyles.recordRowMain}>
                              <strong>第 {row.rowNumber} 行</strong>
                              <span>
                                {displayValue(
                                  values.apartmentName ??
                                    values.leaseRef ??
                                    values.roomNo,
                                )}
                              </span>
                            </div>
                            <div className={recordStyles.recordRowDescription}>
                              {fields[sheet]
                                .slice(0, 6)
                                .map(
                                  (field) =>
                                    `${fieldLabels[field] ?? field}：${displayValue(values[field])}`,
                                )
                                .join(' · ')}
                            </div>
                            {errors.map((message) => (
                              <div
                                className={recordStyles.recordRowDescription}
                                key={`error-${message}`}
                                style={{ color: 'var(--adm-color-danger)' }}
                              >
                                {message}
                              </div>
                            ))}
                            {warnings.map((message) => (
                              <div
                                className={recordStyles.recordRowDescription}
                                key={`warning-${message}`}
                              >
                                {message}
                              </div>
                            ))}
                            <div className={layoutStyles.inlineActions}>
                              <Button
                                size="small"
                                onClick={() => setEditing(row)}
                              >
                                编辑
                              </Button>
                              <Button
                                size="small"
                                color="danger"
                                loading={deleteRow.isPending}
                                onClick={async () => {
                                  if (
                                    await Dialog.confirm({
                                      content: `删除第 ${row.rowNumber} 行？`,
                                    })
                                  )
                                    deleteRow.mutate({
                                      batchId,
                                      sheet,
                                      rowNumber: row.rowNumber,
                                    });
                                }}
                              >
                                删除
                              </Button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    <div className={layoutStyles.inlineActions}>
                      <Button onClick={() => setAdding(true)}>新增一行</Button>
                      <Button
                        color="primary"
                        disabled={batch.totalRows === 0 || batch.failedRows > 0}
                        loading={confirmBatch.isPending}
                        onClick={() => void confirm()}
                      >
                        确认迁入
                      </Button>
                      <Button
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
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className={layoutStyles.emptyHint}>
                    当前批次状态为“{batch.status}
                    ”，只支持查看和下载，不能继续修改或提交。
                  </p>
                )}
              </>
            )}
          </AsyncContent>
        </Section>
        <input
          ref={inputRef}
          hidden
          type="file"
          accept=".xlsx"
          onChange={(event) => {
            upload(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <Popup
          visible={adding || Boolean(editing)}
          onClose={() => {
            setAdding(false);
            setEditing(null);
          }}
          onMaskClick={() => {
            setAdding(false);
            setEditing(null);
          }}
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          showCloseButton
          destroyOnClose
        >
          <div className={popupStyles.formPopup}>
            <h2 className={popupStyles.popupTitle}>
              {editing ? `编辑第 ${editing.rowNumber} 行` : '新增台账行'}
            </h2>
            <Form
              key={`${sheet}-${editing?.rowNumber ?? 'new'}`}
              initialValues={{
                ...(editing ? rowValues(editing) : {}),
              }}
              onFinish={submitRow}
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={addRow.isPending || updateRow.isPending}
                  disabled={addRow.isPending || updateRow.isPending}
                >
                  保存并重新校验
                </Button>
              }
            >
              {primaryFields[sheet].map((field) => (
                <Form.Item
                  key={field}
                  name={field}
                  label={fieldLabels[field] ?? field}
                  rules={
                    requiredFields[sheet].includes(field)
                      ? [{ required: true, message: '请填写此字段' }]
                      : []
                  }
                >
                  <Input
                    type={
                      numericFields.has(field)
                        ? 'number'
                        : dateFields.has(field)
                          ? 'date'
                          : 'text'
                    }
                    placeholder={
                      field === 'rentCycle'
                        ? '月付 / 季付 / 年付'
                        : `请输入${fieldLabels[field] ?? field}`
                    }
                  />
                </Form.Item>
              ))}
              <Collapse>
                <Collapse.Panel key="advanced" title="其他费用与规则（选填）">
                  {fields[sheet]
                    .filter((field) => !primaryFields[sheet].includes(field))
                    .map((field) => (
                      <Form.Item
                        key={field}
                        name={field}
                        label={fieldLabels[field] ?? field}
                      >
                        {field === 'note' || field === 'escalations' ? (
                          <TextArea rows={3} placeholder="选填" />
                        ) : (
                          <Input
                            type={
                              numericFields.has(field)
                                ? 'number'
                                : dateFields.has(field)
                                  ? 'date'
                                  : 'text'
                            }
                            placeholder={
                              field === 'rentCycle'
                                ? '月付 / 季付 / 年付'
                                : '选填'
                            }
                          />
                        )}
                      </Form.Item>
                    ))}
                </Collapse.Panel>
              </Collapse>
            </Form>
          </div>
        </Popup>
      </div>
    );
  }

  const batchResult = batches.data?.data;
  const items = batchResult?.items ?? [];
  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <Section title="数据迁入">
        <p className={layoutStyles.emptyHint}>
          上传包含「公寓台账」和「租约台账」两个工作表的
          Excel。服务端校验通过后，确认迁入会创建或更新存量公寓和租约。
        </p>
        <div className={layoutStyles.inlineActions}>
          <Button
            loading={templatePending}
            onClick={async () => {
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
            }}
          >
            下载模板
          </Button>
          {canExport && (
            <Button
              loading={exportPending}
              onClick={async () => {
                setExportPending(true);
                try {
                  await downloadFile(
                    getMigrationImportsControllerExportSystemDataUrl(),
                    'system-data-export.xlsx',
                  );
                } catch (error) {
                  showError(error);
                } finally {
                  setExportPending(false);
                }
              }}
            >
              导出系统数据
            </Button>
          )}
          <Button
            color="primary"
            loading={createBatch.isPending}
            onClick={() => inputRef.current?.click()}
          >
            上传 Excel
          </Button>
        </div>
        <input
          ref={inputRef}
          hidden
          type="file"
          accept=".xlsx"
          onChange={(event) => {
            upload(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </Section>
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageTitle}>
          <strong>迁移批次</strong>
        </div>
        <div className={layoutStyles.filterPanel}>
          <Selector
            value={batchStatus ? [batchStatus] : []}
            options={[
              { label: '全部状态', value: '' },
              { label: '待确认', value: 'PENDING' },
              { label: '已完成', value: 'COMPLETED' },
              { label: '失败', value: 'FAILED' },
            ]}
            onChange={(values) => {
              setBatchStatus(
                (values[0] as BatchStatus | undefined) || undefined,
              );
            }}
          />
        </div>
        <AsyncContent
          loading={batches.isLoading}
          error={batches.isFetchNextPageError ? null : batches.error}
          empty={!items.length}
          onRetry={() => void batches.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {items.map((item: ImportBatch) => (
              <EntityCard
                key={item.id}
                title={item.fileName}
                subtitle={`${item.totalRows} 行 · ${item.failedRows} 行校验失败 · ${formatDateTime(item.createdAt)}`}
                status={
                  <span className={metricStyles.metricLabel}>
                    {item.status === 'COMPLETED'
                      ? '已完成'
                      : item.status === 'FAILED'
                        ? '失败'
                        : '待确认'}
                  </span>
                }
                ariaLabel={`查看迁入批次 ${item.fileName}`}
                onClick={() => void navigate(`/imports/migration/${item.id}`)}
              >
                <Button
                  size="small"
                  onClick={(event) => {
                    event.stopPropagation();
                    void navigate(`/imports/migration/${item.id}`);
                  }}
                >
                  查看并处理
                </Button>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
        <CardListLoader query={batches} />
      </div>
    </div>
  );
}
