import {
  migrationFieldChoices,
  type ImportFieldDef,
} from '@rental-hub/api-client';
import { Input, TextArea, Button, Form, Popup } from 'antd-mobile';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import PickerField from '../../components/PickerField';
import fieldStyles from '../../styles/fields.module.css';
import styles from '../../styles/popup.module.css';

/** 编辑当前工作表的一行，按收付方向标记关联字段，保存后由服务端重新核对。 */
export default function MigrationRowEditor({
  definitions,
  sections,
  rowNumber,
  initialValues,
  pending,
  onSave,
  onClose,
}: {
  definitions: ImportFieldDef[];
  sections?: { title: string; fields: string[] }[];
  rowNumber?: number;
  initialValues: Record<string, unknown>;
  pending: boolean;
  onSave: (values: Record<string, string>) => void;
  onClose: () => void;
}) {
  const groups = sections ?? [
    { title: '', fields: definitions.map((field) => field.field) },
  ];
  const [form] = Form.useForm();
  const direction: unknown = Form.useWatch('direction', form);
  return (
    <Popup
      visible
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={styles.bottomSheetBody}
    >
      <SheetFormLayout
        title={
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
            if ('direction' in changed)
              form.setFieldValue('billType', undefined);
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
                      <PickerField
                        title={`请选择${label}`}
                        options={[
                          ...(isRequired ? [] : [{ label: '留空', value: '' }]),
                          ...choices.map((value) => ({
                            label: value,
                            value,
                          })),
                        ]}
                      />
                    ) : ['escalations', 'additionalFees'].includes(field) ? (
                      <TextArea
                        className={fieldStyles.fieldTextarea}
                        rows={3}
                        placeholder={label}
                      />
                    ) : (
                      <Input
                        className={fieldStyles.fieldInput}
                        type={kind}
                        placeholder={label}
                      />
                    )}
                  </Form.Item>
                );
              }),
          ])}
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
