import { migrationFieldChoices } from '@rental-hub/api-client';
import { DatePicker, Input, InputNumber, Select } from 'antd';
import type { ImportFieldDef } from './import-fields';
/** 按字段类型选择输入控件 */
export function renderImportField(field: ImportFieldDef, direction: unknown) {
  const choices = migrationFieldChoices(field, direction);
  if (choices)
    return (
      <Select
        allowClear={!field.required}
        placeholder={`请选择${field.label}`}
        disabled={!choices.length}
        options={choices.map((value) => ({ label: value, value }))}
      />
    );
  if (field.kind === 'date')
    return <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />;
  if (field.kind === 'number')
    return (
      <InputNumber
        min={0}
        precision={field.field === 'keyHolding' ? 0 : 2}
        style={{ width: '100%' }}
      />
    );
  if (field.field === 'escalations' || field.field === 'additionalFees')
    return <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />;
  return <Input />;
}
