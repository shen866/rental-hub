import { useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Table,
  Tag,
  Typography,
  Upload,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  getImportsControllerGetBatchQueryKey,
  getImportsControllerListBatchesQueryKey,
  useImportsControllerAddBatchRow,
  useImportsControllerConfirmBatch,
  useImportsControllerDeleteBatchRow,
  useImportsControllerGetBatch,
  useImportsControllerRemoveBatch,
  useImportsControllerUpdateBatchRow,
  useImportsControllerUploadBatchFile,
} from '@rental-hub/api-client';
import type { ImportBatch, ImportBatchRowsItem } from '@rental-hub/api-client';
import {
  ConfirmButton,
  EmptyState,
  PageCard,
  PageHeader,
} from '../../components';
import { formatDateTime } from '../../lib/format';
import { DEFAULT_PAGE_SIZE } from '../../constants/pagination';
import { useErrorMessage } from '../../lib/http';
import { downloadFile } from './download';
import {
  IMPORT_FIELDS,
  rowErrors,
  rowValue,
  rowWarnings,
  type ImportFieldDef,
} from './import-fields';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '/api/v1');
const DATE_FIELD = 'YYYY-MM-DD';

/** 迁入确认工作台：核对批次行、在线编辑、提交后整批启用经营。 */
export default function ImportBatchConfirmPage() {
  const { batchId = '' } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } =
    useImportsControllerGetBatch(batchId);
  const batch = data?.data;

  return (
    <div>
      <PageHeader
        title={batch ? `迁入确认 · ${batch.fileName}` : '迁入确认'}
        sub="提交前可在线修正每一行；提交后租约立即进入日常经营。"
        actions={
          <Button onClick={() => void navigate('/imports/history')}>
            返回批次列表
          </Button>
        }
      />
      {isError && (
        <PageCard>
          <Alert
            type="error"
            showIcon
            title="批次加载失败"
            action={<Button onClick={() => void refetch()}>重试</Button>}
          />
        </PageCard>
      )}
      {batch && batchId && (
        <BatchWorkbench batchId={batchId} batch={batch} loading={isLoading} />
      )}
    </div>
  );
}

function BatchWorkbench({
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

  if (batch.status === 'COMPLETED') return <BatchResult batch={batch} />;

  const errorRows = batch.failedRows;
  const canSubmit = batch.totalRows > 0 && errorRows === 0;
  const warningCount = (batch.warnings ?? []).length;

  /** 提交前的整体确认，明示自动规则结果 */
  const confirmImport = () => {
    modal.confirm({
      title: `提交迁入 ${batch.totalRows} 行租约？`,
      content:
        '提交后系统将生成租约编号、按「全部收齐」登记押金、以上期读数接续水电计费；在住租约立即启用出账，结束日期早于今天的转为不定期租约。批次中任一行校验失败则整批不落地。',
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

/** 已迁入批次的落地结果视图 */
function BatchResult({ batch }: { batch: ImportBatch }) {
  const results = batch.result ?? [];
  const rowsByNumber = new Map(
    (batch.rows ?? []).map((row) => [
      (row as { rowNumber: number }).rowNumber,
      row,
    ]),
  );
  const created = results.filter((item) => item.action === 'CREATED').length;
  const updated = results.filter((item) => item.action === 'UPDATED').length;
  const unchanged = results.filter(
    (item) => item.action === 'UNCHANGED',
  ).length;
  return (
    <>
      <PageCard>
        <Space orientation="vertical" size="large" style={{ width: '100%' }}>
          <Alert
            type="success"
            showIcon
            title={`迁入完成：新建 ${created} 份，更新 ${updated} 份${unchanged ? `，无变化 ${unchanged} 份` : ''}`}
            description="这些租约已进入日常经营管理；出账将从各自的下一个账期开始接续。"
            action={
              <Link to="/leases">
                <Button type="primary">前往租约管理</Button>
              </Link>
            }
          />
          <Descriptions size="small" column={3}>
            <Descriptions.Item label="批次状态">
              <Tag color="green">已迁入</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="行数">
              {batch.totalRows}
            </Descriptions.Item>
            <Descriptions.Item label="迁入时间">
              {formatDateTime(batch.updatedAt)}
            </Descriptions.Item>
          </Descriptions>
        </Space>
      </PageCard>
      <PageCard title="逐行结果">
        <Table
          rowKey="rowNumber"
          size="middle"
          pagination={false}
          dataSource={results}
          locale={{ emptyText: <EmptyState text="该批次没有行结果" /> }}
          columns={[
            { title: '行号', dataIndex: 'rowNumber', width: 90 },
            { title: '租约编号', dataIndex: 'leaseRef' },
            {
              title: '房间',
              render: (_, item) => {
                const row = rowsByNumber.get(item.rowNumber as number) ?? {};
                return `${rowValue(row, 'apartmentName') ?? ''} ${rowValue(row, 'roomNo') ?? ''}`;
              },
            },
            {
              title: '租客',
              render: (_, item) =>
                rowValue(
                  rowsByNumber.get(item.rowNumber as number) ?? {},
                  'tenantName',
                ) ?? '占位租客',
            },
            {
              title: '动作',
              dataIndex: 'action',
              width: 110,
              render: (action: string) =>
                action === 'CREATED' ? (
                  <Tag color="blue">新建</Tag>
                ) : action === 'UPDATED' ? (
                  <Tag color="cyan">更新</Tag>
                ) : (
                  <Tag>无变化</Tag>
                ),
            },
          ]}
        />
      </PageCard>
    </>
  );
}

/** 批次行表格：字段列 + 校验问题 + 行操作 */
function BatchRowsTable({
  batch,
  loading,
  onEdit,
  onDelete,
}: {
  batch: ImportBatch;
  loading: boolean;
  onEdit: (row: ImportBatchRowsItem) => void;
  onDelete: (rowNumber: number) => void;
}) {
  const rows = batch.rows ?? [];
  const columns: ColumnsType<ImportBatchRowsItem> = [
    { title: '行号', dataIndex: 'rowNumber', width: 70, fixed: 'left' },
    ...IMPORT_FIELDS.map((field) => ({
      title: field.label,
      key: field.field,
      width: 130,
      render: (_: unknown, row: ImportBatchRowsItem) => {
        const value = rowValue(row, field.field);
        return value === undefined ? '-' : String(value);
      },
    })),
    {
      title: '校验问题',
      key: 'issues',
      width: 280,
      fixed: 'right',
      render: (_, row) => {
        const rowNumber = (row as { rowNumber: number }).rowNumber;
        const messages = rowErrors(batch.errors, rowNumber);
        const hints = rowWarnings(batch.warnings, rowNumber);
        if (!messages.length && !hints.length)
          return <Tag color="green">通过</Tag>;
        return (
          <Space orientation="vertical" size={0}>
            {messages.map((text) => (
              <Typography.Text key={text} type="danger">
                {text}
              </Typography.Text>
            ))}
            {hints.map((text) => (
              <Typography.Text key={text} type="warning">
                {text}
              </Typography.Text>
            ))}
          </Space>
        );
      },
    },
    {
      title: '操作',
      key: 'action',
      width: 130,
      fixed: 'right',
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => onEdit(row)}>
            编辑
          </Button>
          <ConfirmButton
            title="删除该行？"
            danger
            variant="link"
            onConfirm={() => onDelete((row as { rowNumber: number }).rowNumber)}
          >
            删除
          </ConfirmButton>
        </Space>
      ),
    },
  ];
  return (
    <Table
      rowKey="rowNumber"
      size="small"
      loading={loading}
      columns={columns}
      dataSource={rows}
      scroll={{ x: 'max-content' }}
      pagination={{ pageSize: DEFAULT_PAGE_SIZE }}
      locale={{ emptyText: <EmptyState text="批次中没有行数据" /> }}
    />
  );
}

/** 行编辑弹窗：按字段类型渲染控件，保存后服务端整体重校验 */
function BatchRowFormModal({
  batchId,
  open,
  initial,
  onClose,
}: {
  batchId: string;
  open: boolean;
  initial: ImportBatchRowsItem | null;
  onClose: () => void;
}) {
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<Record<string, unknown>>();
  const isEdit = initial !== null;

  const updateMutation = useImportsControllerUpdateBatchRow({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: getImportsControllerGetBatchQueryKey(batchId),
        });
        onClose();
      },
      onError: showError,
    },
  });
  const addMutation = useImportsControllerAddBatchRow({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: getImportsControllerGetBatchQueryKey(batchId),
        });
        onClose();
      },
      onError: showError,
    },
  });

  /** 表单值 → 服务端行字段：日期格式化，空值清除该列 */
  const buildSet = (values: Record<string, unknown>) => {
    const set: Record<string, string | number | null> = {};
    for (const field of IMPORT_FIELDS) {
      const value = values[field.field];
      if (value === undefined || value === null || value === '') {
        set[field.field] = null;
      } else if (dayjs.isDayjs(value)) {
        set[field.field] = value.format(DATE_FIELD);
      } else {
        set[field.field] = value as string | number;
      }
    }
    return set;
  };

  const save = async () => {
    const values = await form.validateFields();
    const set = buildSet(values);
    if (isEdit)
      updateMutation.mutate({
        batchId,
        rowNumber: (initial as { rowNumber: number }).rowNumber,
        data: { set },
      });
    else addMutation.mutate({ batchId, data: { set } });
  };

  const initialValues = useMemo(() => {
    if (!initial) return {};
    const values: Record<string, string | number | undefined> = {};
    for (const field of IMPORT_FIELDS)
      values[field.field] = rowValue(initial, field.field);
    return values;
  }, [initial]);

  return (
    <Modal
      title={
        isEdit
          ? `编辑第 ${(initial as { rowNumber: number }).rowNumber} 行`
          : '新增行'
      }
      open={open}
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={updateMutation.isPending || addMutation.isPending}
      okText="保存"
      cancelText="取消"
      width={720}
      forceRender
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialValues}
        key={
          isEdit ? `row-${(initial as { rowNumber: number }).rowNumber}` : 'new'
        }
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '0 16px',
          }}
        >
          {IMPORT_FIELDS.map((field) => (
            <Form.Item
              key={field.field}
              name={field.field}
              label={field.label + (field.required ? '（必填）' : '')}
              rules={
                field.required
                  ? [{ required: true, message: `请填写${field.label}` }]
                  : []
              }
              style={{ marginBottom: 12 }}
            >
              <FieldControl field={field} />
            </Form.Item>
          ))}
        </div>
      </Form>
    </Modal>
  );
}

/** 按字段类型选择输入控件 */
function FieldControl({ field }: { field: ImportFieldDef }) {
  if (field.kind === 'date')
    return <DatePicker style={{ width: '100%' }} format={DATE_FIELD} />;
  if (field.kind === 'number')
    return <InputNumber min={0} precision={2} style={{ width: '100%' }} />;
  if (field.field === 'note')
    return <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />;
  return <Input maxLength={100} />;
}
