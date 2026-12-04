import type { PopupTransition } from '../../../../hooks/usePopupTarget';
import ResponsivePopup from '../../../../components/ResponsivePopup/ResponsivePopup';
import {
  migrationFieldChoices,
  type ImportFieldDef,
} from '@rental-hub/api-client';
import { Input, TextArea, Button, Form, Selector } from 'antd-mobile';
import SheetForm from '../../../../components/SheetForm';
import PickerField from '../../../../components/PickerField/PickerField';

/** 编辑当前工作表的一行，按收付方向标记关联字段，保存后由服务端重新核对。 */
export default function MigrationRowEditor({
  definitions,
  sections,
  rowNumber,
  initialValues,
  pending,
  onSave,
  transition,
  onClose,
}: {
  definitions: ImportFieldDef[];
  sections?: { title: string; fields: string[] }[];
  rowNumber?: number;
  initialValues: Record<string, unknown>;
  pending: boolean;
  onSave: (values: Record<string, string>) => void;
  transition: PopupTransition;
  onClose: () => void;
}) {
  const groups = sections ?? [
    { title: '', fields: definitions.map((field) => field.field) },
  ];
  const [form] = Form.useForm();
  const direction: unknown = Form.useWatch('direction', form);
  return (
    <ResponsivePopup
      {...transition}
      formLayout
      label={
        sections
          ? '公寓迁入登记表'
          : rowNumber
            ? `编辑第 ${rowNumber} 行`
            : '新增台账行'
      }
      onClose={onClose}
    >
      <SheetForm
        form={form}
        initialValues={Object.fromEntries(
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
        )}
        onFinish={onSave}
        onValuesChange={(changed) => {
          if ('direction' in changed) form.setFieldValue('billType', undefined);
        }}
        submitAction={
          <Button
            size="small"
            color="primary"
            type="submit"
            loading={pending}
            disabled={pending}
          >
            保存并重新校验
          </Button>
        }
      >
        {groups.flatMap((group) => [
          ...(group.title
            ? [<Form.Header key={group.title}>{group.title}</Form.Header>]
            : []),
          ...definitions
            .filter((field) => group.fields.includes(field.field))
            .map((definition) => {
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
              return (
                <Form.Item
                  key={field}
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
                  ) : ['escalations', 'additionalFees'].includes(field) ? (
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
            }),
        ])}
      </SheetForm>
    </ResponsivePopup>
  );
}
