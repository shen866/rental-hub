import { Form } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import {
  investmentNumericFields,
  type InvestmentNumericField,
} from '@rental-hub/investment-model';

/** 显示一组带取值范围校验的投资测算数值字段。 */
export default function InvestmentNumericFields({
  fields,
}: {
  fields: readonly InvestmentNumericField[];
}) {
  return (
    <>
      {investmentNumericFields
        .filter(([field]) => fields.includes(field))
        .map(([field, label, min, max]) => (
          <Form.Item
            key={field}
            name={field}
            label={label}
            rules={[
              { required: true },
              {
                validator: (_, value: string) => {
                  const number = Number(value);
                  if (
                    !Number.isFinite(number) ||
                    number < min ||
                    (max !== undefined && number > max)
                  ) {
                    return Promise.reject(
                      new Error(
                        `请输入 ${min} 至 ${max ?? '不限'} 范围内的数值`,
                      ),
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <Input type="number" inputMode="decimal" min={min} max={max} />
          </Form.Item>
        ))}
    </>
  );
}
