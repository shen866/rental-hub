import { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  DatePicker,
  Input,
  InputNumber,
  Space,
  Tag,
  Typography,
} from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import {
  getImportsControllerDetailQueryKey,
  useImportsControllerRefresh,
  useImportsControllerRowValues,
  useImportsControllerUpdateRowValues,
} from '@rental-hub/api-client';
import type { ImportHistoryPreviewResultDto } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import {
  SHEET_COLUMN_META,
  type ImportColumnMeta,
} from './import-history-columns';

const DATE_FORMAT = 'YYYY-MM-DD';

/** 草稿值：日期列存字符串，数值列存 number，清空统一为 null */
type DraftValue = string | number | null;

type Draft = Record<string, DraftValue>;

/** 标量以外的值（理论上不该出现在单元格）不参与编辑，按空处理 */
function toDisplayString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  )
    return String(value);
  return '';
}

/** 统一可比较形式：空（null/undefined/空串）视为一致 */
function serializeValue(value: unknown): string {
  return value === null || value === undefined ? '' : toDisplayString(value);
}

/** 把接口返回的原值规整为草稿值 */
function toDraftValue(value: unknown): DraftValue {
  if (typeof value === 'number') return value;
  return toDisplayString(value) || null;
}

interface RowCorrectionPanelProps {
  batchId: string;
  sheet: string;
  rowNumber: number;
  /** 该行出错、需要渲染修正控件的字段（列定义中的 field） */
  errorFields: string[];
  /** 当前展开错误的原文说明，作为修正提示展示 */
  message: string;
  onRefreshed?: (preview: ImportHistoryPreviewResultDto) => void;
}

/** 错误行在线修正面板：展示文件原值与当前值，支持就地修改、单字段还原。 */
export function RowCorrectionPanel({
  batchId,
  sheet,
  rowNumber,
  errorFields,
  message,
  onRefreshed,
}: RowCorrectionPanelProps) {
  const { data, isLoading, isError, refetch } = useImportsControllerRowValues(
    batchId,
    sheet,
    rowNumber,
    { query: {} },
  );

  if (isLoading)
    return <Typography.Text type="secondary">加载行数据中…</Typography.Text>;
  if (isError || !data)
    return (
      <Space>
        <Typography.Text type="danger">行数据加载失败</Typography.Text>
        <Button size="small" onClick={() => void refetch()}>
          重试
        </Button>
      </Space>
    );
  return (
    <CorrectionForm
      batchId={batchId}
      sheet={sheet}
      rowNumber={rowNumber}
      errorFields={errorFields}
      message={message}
      values={data.data.values}
      fileValues={data.data.fileValues}
      corrections={data.data.corrections}
      onRefreshed={onRefreshed}
    />
  );
}

interface CorrectionFormProps extends RowCorrectionPanelProps {
  values: Record<string, unknown>;
  fileValues: Record<string, unknown>;
  corrections: Record<string, unknown>;
}

/** 行数据就位后的修正表单：收集差异字段，保存后触发整批重校验。 */
function CorrectionForm({
  batchId,
  sheet,
  rowNumber,
  errorFields,
  message,
  values,
  fileValues,
  corrections,
  onRefreshed,
}: CorrectionFormProps) {
  const { message: messageApi } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const columns = SHEET_COLUMN_META[sheet] ?? [];

  /** 需要渲染控件的列：该行出错字段 ∪ 已覆盖字段，保持列清单顺序 */
  const fields = useMemo(() => {
    const wanted = new Set(errorFields);
    for (const field of Object.keys(corrections)) wanted.add(field);
    return columns.filter((column) => wanted.has(column.field));
  }, [columns, errorFields, corrections]);

  const [draft, setDraft] = useState<Draft>(() =>
    Object.fromEntries(
      fields.map((column) => [
        column.field,
        toDraftValue(values[column.field]),
      ]),
    ),
  );

  /** 行数据刷新（含保存后重校验）时草稿回到服务端当前值 */
  useEffect(() => {
    setDraft(
      Object.fromEntries(
        fields.map((column) => [
          column.field,
          toDraftValue(values[column.field]),
        ]),
      ),
    );
  }, [fields, values]);

  const refreshMutation = useImportsControllerRefresh({
    mutation: {
      onSuccess: (response) => {
        void queryClient.invalidateQueries({
          queryKey: getImportsControllerDetailQueryKey(batchId),
        });
        onRefreshed?.(response.data);
        messageApi.success('修正已保存，已重新校验');
      },
      onError: (err) => {
        showError(err);
      },
    },
  });
  const updateMutation = useImportsControllerUpdateRowValues({
    mutation: {
      onSuccess: () => {
        refreshMutation.mutate({ batchId });
      },
      onError: (err) => {
        showError(err);
      },
    },
  });

  const dirty = useMemo(
    () =>
      fields.filter(
        (column) =>
          serializeValue(draft[column.field]) !==
          serializeValue(values[column.field]),
      ),
    [fields, draft, values],
  );

  const setField = (field: string, value: DraftValue) =>
    setDraft((prev) => ({ ...prev, [field]: value }));

  const save = () => {
    if (!dirty.length) {
      messageApi.info('没有需要保存的修改');
      return;
    }
    const set: Record<string, unknown> = {};
    for (const column of dirty) set[column.field] = draft[column.field] ?? '';
    updateMutation.mutate({ batchId, sheet, rowNumber, data: { set } });
  };

  const revert = (field: string) => {
    updateMutation.mutate({
      batchId,
      sheet,
      rowNumber,
      data: { revert: [field] },
    });
  };

  if (!fields.length)
    return (
      <Typography.Text type="secondary">
        该错误无法在线修正，请按提示修正后重新校验。
      </Typography.Text>
    );

  return (
    <Space orientation="vertical" style={{ width: '100%' }} size="middle">
      <Typography.Text type="secondary">当前错误：{message}</Typography.Text>
      {fields.map((column) => (
        <FieldEditor
          key={column.field}
          column={column}
          value={draft[column.field] ?? null}
          fileValue={fileValues[column.field]}
          corrected={column.field in corrections}
          saving={updateMutation.isPending}
          onChange={(value) => setField(column.field, value)}
          onRevert={() => revert(column.field)}
        />
      ))}
      <Space>
        <Button
          type="primary"
          disabled={!dirty.length}
          loading={updateMutation.isPending || refreshMutation.isPending}
          onClick={save}
        >
          保存修正
        </Button>
        <Typography.Text type="secondary">
          保存后自动重新校验，修好的行会从错误列表消失
        </Typography.Text>
      </Space>
    </Space>
  );
}

interface FieldEditorProps {
  column: ImportColumnMeta;
  value: DraftValue;
  fileValue: unknown;
  corrected: boolean;
  saving: boolean;
  onChange: (value: DraftValue) => void;
  onRevert: () => void;
}

/** 单列编辑行：中文列名 + 当前值控件 + 文件原值 + 已覆盖标识 + 还原 */
function FieldEditor({
  column,
  value,
  fileValue,
  corrected,
  saving,
  onChange,
  onRevert,
}: FieldEditorProps) {
  return (
    <Space wrap align="start">
      <Typography.Text style={{ minWidth: 120, display: 'inline-block' }}>
        {column.header}
      </Typography.Text>
      {column.date ? (
        <DatePicker
          aria-label={column.header}
          allowClear
          format={DATE_FORMAT}
          value={value ? dayjs(value, DATE_FORMAT) : null}
          onChange={(date: Dayjs | null) =>
            onChange(date ? date.format(DATE_FORMAT) : null)
          }
        />
      ) : column.numeric ? (
        <InputNumber
          aria-label={column.header}
          value={typeof value === 'number' ? value : null}
          onChange={(next: number | null) => onChange(next)}
        />
      ) : (
        <Input
          aria-label={column.header}
          style={{ width: 220 }}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      <Typography.Text type="secondary">
        文件原值：{serializeValue(fileValue) || '（空）'}
      </Typography.Text>
      {corrected && <Tag color="green">已修正</Tag>}
      {corrected && (
        <Button size="small" type="link" disabled={saving} onClick={onRevert}>
          还原
        </Button>
      )}
    </Space>
  );
}
