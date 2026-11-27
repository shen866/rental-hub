import { useMemo } from 'react';
import { Form, Modal } from 'antd';
import { renderImportField } from './render-import-field';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useErrorMessage } from '../../lib/http';
import {
  rowNumberOf,
  rowValue,
  type ImportBatchRowItem,
  type MigrationSheetKey,
} from './import-fields';
import type { ImportKindConfig } from './import-kind';

const DATE_FIELD = 'YYYY-MM-DD';

/** 行编辑弹窗：按当前工作表的字段类型渲染控件，保存后服务端整体重校验 */
export default function BatchRowFormModal({
  batchId,
  config,
  sheet,
  open,
  initial,
  onClose,
}: {
  batchId: string;
  config: ImportKindConfig;
  sheet: MigrationSheetKey;
  open: boolean;
  initial: ImportBatchRowItem | null;
  onClose: () => void;
}) {
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<Record<string, unknown>>();
  const direction: unknown = Form.useWatch('direction', form);
  const isEdit = initial !== null;
  const sheetConfig = config.sheets.find((item) => item.key === sheet);
  const fields = sheetConfig?.fields ?? [];

  const updateMutation = config.hooks.useUpdateBatchRow({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: config.hooks.getGetBatchQueryKey(batchId),
        });
        onClose();
      },
      onError: showError,
    },
  });
  const addMutation = config.hooks.useAddBatchRow({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: config.hooks.getGetBatchQueryKey(batchId),
        });
        onClose();
      },
      onError: showError,
    },
  });

  /** 表单值 → 服务端行字段：日期格式化，空值清除该列 */
  const buildSet = (values: Record<string, unknown>) => {
    const set: Record<string, string | number | null> = {};
    for (const field of fields) {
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

  const save = (values: Record<string, unknown>) => {
    const set = buildSet(values);
    if (isEdit)
      updateMutation.mutate({
        batchId,
        sheet,
        rowNumber: rowNumberOf(initial),
        data: { set },
      });
    else addMutation.mutate({ batchId, sheet, data: { set } });
  };

  const initialValues = useMemo(() => {
    if (!initial) return {};
    const values: Record<string, string | number | dayjs.Dayjs | undefined> =
      {};
    for (const field of fields) {
      const value = rowValue(initial, field.field);
      values[field.field] =
        field.kind === 'date' && value ? dayjs(value) : value;
    }
    return values;
  }, [initial, fields]);

  return (
    <Modal
      title={
        isEdit
          ? `编辑${sheetConfig?.title ?? ''}第 ${rowNumberOf(initial)} 行`
          : `新增${sheetConfig?.rowLabel ?? ''}行`
      }
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={updateMutation.isPending || addMutation.isPending}
      okText="保存"
      cancelText="取消"
      width={720}
      forceRender
    >
      <Form
        form={form}
        onFinish={save}
        layout="vertical"
        initialValues={initialValues}
        key={isEdit ? `row-${sheet}-${rowNumberOf(initial)}` : `new-${sheet}`}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '0 16px',
          }}
        >
          {fields.map((field) => (
            <Form.Item
              key={field.field}
              name={field.field}
              label={field.label}
              extra={field.note}
              rules={
                field.required ||
                (field.requiredForDirection &&
                  field.requiredForDirection === direction)
                  ? [{ required: true, message: `请填写${field.label}` }]
                  : []
              }
              style={{ marginBottom: 12 }}
            >
              {renderImportField(field)}
            </Form.Item>
          ))}
        </div>
      </Form>
    </Modal>
  );
}
