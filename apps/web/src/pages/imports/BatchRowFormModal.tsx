import { useMemo } from 'react';
import { DatePicker, Form, Input, InputNumber, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useErrorMessage } from '../../lib/http';
import { useIsMobile } from '../../hooks/useResponsive';
import {
  rowNumberOf,
  rowValue,
  type ImportBatchRowItem,
  type ImportFieldDef,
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
  const isMobile = useIsMobile();
  const [form] = Form.useForm<Record<string, unknown>>();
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

  const save = async () => {
    const values = await form.validateFields();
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

  /** 表单初值：日期字符串转 dayjs 供 DatePicker 回显，其余原样 */
  const initialValues = useMemo(() => {
    if (!initial) return {};
    const values: Record<string, unknown> = {};
    for (const field of fields) {
      const value = rowValue(initial, field.field);
      values[field.field] =
        field.kind === 'date' && value !== undefined ? dayjs(value) : value;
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
      onOk={() => void save()}
      confirmLoading={updateMutation.isPending || addMutation.isPending}
      okText="保存"
      cancelText="取消"
      width={isMobile ? '100%' : 720}
      forceRender
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialValues}
        key={isEdit ? `row-${sheet}-${rowNumberOf(initial)}` : `new-${sheet}`}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
            gap: '0 16px',
          }}
        >
          {fields.map((field) => (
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

/**
 * 按字段类型选择输入控件。
 * Form.Item 通过 cloneElement 把 value/onChange/id 等绑定注入到直接子组件，
 * 必须原样透传到底层 antd 控件，否则表单既不回显、编辑也不生效。
 */
function FieldControl({
  field,
  ...controlProps
}: {
  field: ImportFieldDef;
} & Record<string, unknown>) {
  if (field.kind === 'date')
    return (
      <DatePicker
        {...controlProps}
        style={{ width: '100%' }}
        format={DATE_FIELD}
      />
    );
  if (field.kind === 'number')
    return (
      <InputNumber
        {...controlProps}
        min={0}
        precision={2}
        style={{ width: '100%' }}
      />
    );
  if (field.field === 'note')
    return (
      <Input.TextArea {...controlProps} autoSize={{ minRows: 1, maxRows: 3 }} />
    );
  return <Input {...controlProps} maxLength={100} />;
}
