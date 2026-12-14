import Selector from '../../../../components/Selector';
import LeaseTermOptions from '../../../leases/LeaseTermOptions';
import {
  leaseEndDate,
  leaseTermMonths,
  termRule,
} from '../../../leases/lease-term';
import Form from '../../../../components/Form';
import { amountRule } from '../../../../lib/amount-rule';
import FullPageTaskLayout from '../../../../components/FullPageTaskLayout';
import {
  migrationFieldChoices,
  type migrationSheets,
} from '@rental-hub/api-client';
import { Input, TextArea, Button, Dialog } from 'antd-mobile';
import PickerField from '../../../../components/PickerField/PickerField';

/** 编辑当前工作表的一行，按收付方向标记关联字段，保存后由服务端重新核对。 */
export default function MigrationRowEditor({
  sheet,
  rowNumber,
  initialValues,
  pending,
  onSave,
  onClose,
}: {
  sheet: (typeof migrationSheets)[number];
  rowNumber?: number;
  initialValues: Record<string, unknown>;
  pending: boolean;
  onSave: (
    values: Record<string, string>,
    fees?: { name: string; amount: number }[],
  ) => void;
  onClose: () => void;
}) {
  const { fields: definitions, sections: groups } = sheet;
  const lease = sheet.key === 'leases';
  const byField = new Map(definitions.map((def) => [def.field, def]));
  const [form] = Form.useForm();
  const startDate = Form.useWatch<string>('startDate', form);
  const existingStart =
    typeof initialValues.startDate === 'string'
      ? initialValues.startDate
      : undefined;
  const existingEnd =
    typeof initialValues.endDate === 'string'
      ? initialValues.endDate
      : undefined;
  const initialMonths = leaseTermMonths(existingStart, existingEnd);
  const historicalEnd = initialMonths ? undefined : existingEnd;
  const direction: unknown = Form.useWatch('direction', form);
  async function closeEditor() {
    if (
      !form.isFieldsTouched() ||
      (await Dialog.confirm({
        title: '放弃本行修改？',
        content: '返回后将丢失本次尚未保存的填写内容。',
        confirmText: '放弃修改',
        cancelText: '继续填写',
      }))
    )
      onClose();
  }
  return (
    <FullPageTaskLayout
      routePage
      visible
      label={
        rowNumber
          ? `编辑${sheet.rowLabel} · 第 ${rowNumber} 行`
          : `新增${sheet.rowLabel}`
      }
      onClose={pending ? undefined : () => void closeEditor()}
    >
      <Form
        form={form}
        initialValues={{
          termMonths: initialMonths,
          monthlyFees: initialValues.monthlyFees,
          ...Object.fromEntries(
            definitions.map(({ field, aliases }) => {
              const value = initialValues[field];
              return [
                field,
                typeof value === 'string' &&
                aliases &&
                Object.hasOwn(aliases, value)
                  ? aliases[value]
                  : value,
              ];
            }),
          ),
        }}
        onFinish={({
          monthlyFees,
          termMonths,
          ...values
        }: Record<string, string> & {
          monthlyFees?: { name: string; amount: string }[];
        }) =>
          onSave(
            byField.has('endDate')
              ? {
                  ...values,
                  rentCycle: '月付',
                  endDate: termMonths
                    ? leaseEndDate(values.startDate, termMonths)
                    : (historicalEnd ?? ''),
                }
              : values,
            lease
              ? (monthlyFees ?? []).map((fee) => ({
                  name: fee.name.trim(),
                  amount: Number(fee.amount),
                }))
              : undefined,
          )
        }
        onValuesChange={(changed) => {
          if ('direction' in changed) form.setFieldValue('billType', undefined);
        }}
        footer={
          <Form.Submit
            size="middle"
            color="primary"

            loading={pending}
            disabled={pending}
          >
            保存并重新校验
          </Form.Submit>
        }
      >
        {groups.map((group) => (
          <Form.Section
            key={group.title}
            title={group.title}
            note={group.note}
            columns={2}
          >
            {group.fields.map((key) => {
              const definition = byField.get(key);
              const {
                field,
                label,
                note,
                kind,
                required,
                requiredForDirection,
              } = definition;
              const choices = migrationFieldChoices(definition, direction);
              const isRequired =
                required ||
                Boolean(
                  requiredForDirection && requiredForDirection === direction,
                );
              if (field === 'rentCycle')
                return (
                  <Form.Item key={field} label={label}>
                    月付
                  </Form.Item>
                );
              if (field === 'endDate')
                return (
                  <Form.Item
                    key={field}
                    name="termMonths"
                    label="租期（月）"
                    rules={[
                      { required: isRequired && !historicalEnd },
                      termRule(startDate),
                    ]}
                  >
                    <LeaseTermOptions
                      startDate={startDate}
                      existingEnd={historicalEnd}
                    />
                  </Form.Item>
                );
              return (
                <Form.Item
                  key={field}
                  className={
                    [
                      'address',
                      'apartmentName',
                      'escalations',
                      'note',
                      'remark',
                    ].includes(field) ||
                    (choices && choices.length > 2 && choices.length <= 8)
                      ? 'col-span-full'
                      : undefined
                  }
                  name={field}
                  label={label}
                  description={note}
                  getValueProps={
                    choices
                      ? (value?: string) => ({
                          value: value ? [value] : [],
                        })
                      : undefined
                  }
                  getValueFromEvent={
                    choices
                      ? ([value]: string[]) => value || undefined
                      : undefined
                  }
                  required={isRequired}
                  rules={
                    isRequired
                      ? [{ required: true, message: `请填写${label}` }]
                      : []
                  }
                >
                  {choices ? (
                    choices.length <= 8 ? (
                      <Selector
                        className="field-selector"
                        options={choices.map((value) => ({
                          label: value,
                          value,
                        }))}
                      />
                    ) : (
                      <PickerField
                        title={`请选择${label}`}
                        options={[
                          ...(isRequired ? [] : [{ label: '留空', value: '' }]),
                          ...choices.map((value) => ({ label: value, value })),
                        ]}
                      />
                    )
                  ) : field === 'escalations' ? (
                    <TextArea
                      showCount
                      className="field-textarea"
                      rows={3}
                      placeholder={label}
                    />
                  ) : (
                    <Input
                      className="field-input"
                      type={kind}
                      placeholder={label}
                    />
                  )}
                </Form.Item>
              );
            })}
            {lease && group.fields.includes('monthlyManagementFee') && (
              <div className="col-span-full">
                <Form.Array
                  name="monthlyFees"
                  renderAdd={() => (
                    <Button type="button" size="small">
                      添加自定义月费
                    </Button>
                  )}
                  renderHeader={({ index }, { remove }) => (
                    <div className="flex items-center justify-between">
                      月费 {index + 1}
                      <Button
                        type="button"
                        size="small"
                        color="danger"
                        fill="solid"
                        onClick={() => remove(index)}
                      >
                        删除费用
                      </Button>
                    </div>
                  )}
                >
                  {(fields) =>
                    fields.map(({ key, index }) => (
                      <div className="form-field-pair" key={key}>
                        <Form.Item
                          name={[index, 'name']}
                          label="费用名称"
                          rules={[{ required: true, whitespace: true }]}
                        >
                          <Input className="field-input" maxLength={100} />
                        </Form.Item>
                        <Form.Item
                          name={[index, 'amount']}
                          label="每月金额（元）"
                          rules={[{ required: true }, amountRule(0)]}
                        >
                          <Input className="field-input" inputMode="decimal" />
                        </Form.Item>
                      </div>
                    ))
                  }
                </Form.Array>
              </div>
            )}
          </Form.Section>
        ))}
      </Form>
    </FullPageTaskLayout>
  );
}
