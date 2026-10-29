import { Form, Input, Toast } from 'antd-mobile';
import {
  useMigrationImportsControllerAddBatchRow,
  useMigrationImportsControllerUpdateBatchRow,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';
import type { ImportField, ImportRow } from './importFields';

type RowDraft = Record<string, string | number | null | undefined>;

/** 按模板列新增或修正批次行，服务端重新校验整批数据。 */
export default function ImportRowForm({
  batchId,
  sheet,
  fields,
  row,
  open,
  onClose,
  onSaved,
}: {
  batchId: string;
  sheet: string;
  fields: ImportField[];
  row?: ImportRow | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RowDraft>();
  const add = useMigrationImportsControllerAddBatchRow({
    mutation: {
      onSuccess() {
        Toast.show('批次行已新增');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const update = useMigrationImportsControllerUpdateBatchRow({
    mutation: {
      onSuccess() {
        Toast.show('批次行已修正');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const rowNumber = typeof row?.rowNumber === 'number' ? row.rowNumber : 0;
  const initialValues = Object.fromEntries(
    fields.map((field) => [
      field.field,
      row?.[field.field] as string | number | undefined,
    ]),
  );
  return (
    <FormSheet
      open={open}
      form={form}
      title={row ? `修正第 ${rowNumber} 行` : '新增批次行'}
      submitText="保存并重新校验"
      loading={add.isPending || update.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialValues}
        onFinish={(values: RowDraft) => {
          const set = Object.fromEntries(
            Object.entries(values).filter(([, value]) => value !== undefined),
          );
          if (row) update.mutate({ batchId, sheet, rowNumber, data: { set } });
          else add.mutate({ batchId, sheet, data: { set } });
        }}
      >
        {fields.map((field) => (
          <Form.Item
            key={field.field}
            name={field.field}
            label={field.label}
            rules={[{ required: field.required }]}
          >
            {field.kind === 'number' ? (
              <NumberInput min={0} />
            ) : (
              <Input type={field.kind === 'date' ? 'date' : 'text'} />
            )}
          </Form.Item>
        ))}
      </Form>
    </FormSheet>
  );
}
