import { Form, InputNumber } from 'antd';
import {
  investmentNumericFields,
  type InvestmentNumericField,
} from '@rental-hub/investment-model';

const fieldMap = new Map(
  investmentNumericFields.map(([field, label, min, max]) => [
    field,
    { label, min, max },
  ]),
);

/** Render validated numeric inputs for a selected set of investment fields. */
export default function InvestmentNumericFields({
  fields,
}: {
  fields: InvestmentNumericField[];
}) {
  return fields.map((field) => {
    const config = fieldMap.get(field);
    if (!config) return null;
    return (
      <Form.Item key={field} name={field} label={config.label}>
        <InputNumber
          min={config.min}
          max={config.max}
          precision={field.endsWith('Years') || field === 'roomCount' ? 0 : 2}
          style={{ width: '100%' }}
        />
      </Form.Item>
    );
  });
}
