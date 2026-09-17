import { useMemo } from 'react';
import { DatePicker, Form, Input, InputNumber, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  getImportsControllerGetBatchQueryKey,
  useImportsControllerAddBatchRow,
  useImportsControllerUpdateBatchRow,
} from '@rental-hub/api-client';
import type { ImportBatchRowsItem } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { IMPORT_FIELDS, rowValue, type ImportFieldDef } from './import-fields';

const DATE_FIELD = 'YYYY-MM-DD';

/** 行编辑弹窗：按字段类型渲染控件，保存后服务端整体重校验 */
export default function BatchRowFormModal({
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
