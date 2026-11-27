import type { ImportFieldDef } from '@rental-hub/api-client';
import { Button, Form, Popup } from 'antd-mobile';
import { Input, TextArea } from '../components/FieldControls';
import styles from '../styles/popup.module.css';

/** 编辑当前工作表的一行，按收付方向标记关联字段，保存后由服务端重新核对。 */
export default function MigrationRowEditor({
  definitions,
  rowNumber,
  initialValues,
  pending,
  onSave,
  onClose,
}: {
  definitions: ImportFieldDef[];
  rowNumber?: number;
  initialValues: Record<string, unknown>;
  pending: boolean;
  onSave: (values: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [form] = Form.useForm();
  const direction: unknown = Form.useWatch('direction', form);
  return (
    <Popup
      visible
      onClose={onClose}
      onMaskClick={onClose}
      bodyClassName={styles.bottomSheetBody}
      showCloseButton
    >
      <div className={styles.formPopup}>
        <h2 className={styles.popupTitle}>
          {rowNumber ? `编辑第 ${rowNumber} 行` : '新增台账行'}
        </h2>
        <Form
          form={form}
          initialValues={initialValues}
          onFinish={onSave}
          footer={
            <Button
              block
              color="primary"
              type="submit"
              loading={pending}
              disabled={pending}
            >
              保存并重新校验
            </Button>
          }
        >
          {definitions.map(
            ({ field, label, note, kind, required, requiredForDirection }) => {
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
                  required={isRequired}
                  rules={
                    isRequired
                      ? [{ required: true, message: `请填写${label}` }]
                      : []
                  }
                >
                  {['note', 'escalations', 'additionalFees'].includes(field) ? (
                    <TextArea rows={3} placeholder={label} />
                  ) : (
                    <Input type={kind} placeholder={label} />
                  )}
                </Form.Item>
              );
            },
          )}
        </Form>
      </div>
    </Popup>
  );
}
