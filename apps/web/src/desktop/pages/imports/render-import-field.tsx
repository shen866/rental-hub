import { DatePicker, Input, InputNumber } from 'antd';
import type { ImportFieldDef } from './import-fields';
/** 按字段类型选择输入控件 */
export function renderImportField(field: ImportFieldDef) {
  if (field.kind === 'date')
    return <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />;
  if (field.kind === 'number')
    return <InputNumber min={0} precision={2} style={{ width: '100%' }} />;
  if (
    field.field === 'note' ||
    field.field === 'escalations' ||
    field.field === 'additionalFees'
  )
    return <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />;
  return <Input />;
}
