import Form from '../../components/Form';
import { FullScreenTask } from '../../components/ResponsivePopup/ResponsivePopup';
import { DeleteOutline, CheckOutline } from 'antd-mobile-icons';
import { TextArea, Input, Button } from 'antd-mobile';
import type { Landlord, Tenant } from '@rental-hub/api-client';

export type PersonFields = {
  name: string;
  phone: string;
  idNumber?: string;
  bankAccount?: string;
  bankName?: string;
  emergencyContact?: string;
  note?: string;
};

/** 维护房东或租客档案，按权限提供编辑和删除操作。 */
export default function PersonFormPopup({
  kind,
  canManage,
  person,
  visible,
  pending,
  onClose,
  onRemove,
  onSubmit,
}: {
  kind: 'landlords' | 'tenants';
  canManage: boolean;
  person: (Landlord | Tenant) | null;
  visible: boolean;
  pending: boolean;
  onClose: () => void;
  onRemove?: () => void;
  onSubmit: (fields: PersonFields) => Promise<void>;
}) {
  const isLandlord = kind === 'landlords';
  const initialValues: PersonFields = {
    name: person?.name ?? '',
    phone: person?.phone ?? '',
    idNumber: person?.idNumber ?? '',
    note: person?.note ?? '',
    ...(isLandlord
      ? {
          bankAccount:
            person && 'bankAccount' in person ? (person.bankAccount ?? '') : '',
          bankName:
            person && 'bankName' in person ? (person.bankName ?? '') : '',
        }
      : {
          emergencyContact:
            person && 'emergencyContact' in person
              ? (person.emergencyContact ?? '')
              : '',
        }),
  };
  return (
    <FullScreenTask
      label={
        person
          ? `编辑${isLandlord ? '房东' : '租客'}`
          : `新增${isLandlord ? '房东' : '租客'}`
      }
      visible={visible}
      onClose={onClose}
    >
      <Form
        key={person?.id ?? 'new'}
        initialValues={initialValues}
        onFinish={(values: PersonFields) =>
          void onSubmit(values).catch(() => undefined)
        }
        footer={
          <div className="flex flex-wrap gap-2">
            {canManage && (
              <Form.Submit
                size="small"
                color="primary"

                loading={pending}
                disabled={pending}
              >
                <CheckOutline aria-hidden="true" />
                保存
              </Form.Submit>
            )}
            {canManage && onRemove && (
              <Button
                size="small"
                color="danger"
                fill="outline"
                loading={pending}
                disabled={pending}
                onClick={onRemove}
              >
                <DeleteOutline aria-hidden="true" />
                删除档案
              </Button>
            )}
          </div>
        }
      >
        <div className="form-field-pair">
          <Form.Item
            name="name"
            label="姓名 / 公司名"
            rules={[
              {
                required: canManage,
                whitespace: true,
                message: '请填写姓名或公司名',
              },
            ]}
          >
            <Input className="field-input" readOnly={!canManage} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[{ required: canManage, pattern: /^1\d{10}$/ }]}
          >
            <Input className="field-input" type="tel" readOnly={!canManage} />
          </Form.Item>
        </div>
        <Form.Item name="idNumber" label="身份证号">
          <Input className="field-input" readOnly={!canManage} />
        </Form.Item>
        {isLandlord ? (
          <>
            <Form.Item name="bankName" label="开户行">
              <Input className="field-input" readOnly={!canManage} />
            </Form.Item>
            <Form.Item name="bankAccount" label="收款账户">
              <Input className="field-input" readOnly={!canManage} />
            </Form.Item>
          </>
        ) : (
          <Form.Item name="emergencyContact" label="紧急联系人">
            <Input className="field-input" readOnly={!canManage} />
          </Form.Item>
        )}
        <Form.Item name="note" label="备注">
          <TextArea
            rows={3}
            showCount
            className="field-textarea"
            readOnly={!canManage}
          />
        </Form.Item>
      </Form>
    </FullScreenTask>
  );
}
