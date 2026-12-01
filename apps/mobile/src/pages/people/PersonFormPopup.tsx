import ActionButton from '../../components/ActionButton';
import { DeleteOutline, CheckOutline } from 'antd-mobile-icons';
import { Form, Popup } from 'antd-mobile';
import { Input } from '../../components/FieldControls';
import type { Landlord, TenantListItemDto } from '@rental-hub/api-client';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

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
  person: (Landlord | TenantListItemDto) | null;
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
    <Popup
      visible={visible}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      showCloseButton
      destroyOnClose
    >
      <div className={popupStyles.formPopup}>
        <h2 className={popupStyles.popupTitle}>
          {person
            ? `编辑${isLandlord ? '房东' : '租客'}`
            : `新增${isLandlord ? '房东' : '租客'}`}
        </h2>
        <Form
          key={person?.id ?? 'new'}
          initialValues={initialValues}
          onFinish={(values: PersonFields) =>
            void onSubmit(values).catch(() => undefined)
          }
          footer={
            <div className={layoutStyles.inlineActions}>
              {canManage && onRemove && (
                <ActionButton
                  icon={<DeleteOutline />}
                  color="danger"
                  fill="outline"
                  loading={pending}
                  disabled={pending}
                  onClick={onRemove}
                >
                  删除档案
                </ActionButton>
              )}
              {canManage && (
                <ActionButton
                  icon={<CheckOutline />}
                  block
                  color="primary"
                  type="submit"
                  loading={pending}
                  disabled={pending}
                >
                  保存
                </ActionButton>
              )}
            </div>
          }
        >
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
            <Input readOnly={!canManage} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[{ required: canManage, pattern: /^1\d{10}$/ }]}
          >
            <Input type="tel" readOnly={!canManage} />
          </Form.Item>
          <Form.Item name="idNumber" label="身份证号">
            <Input readOnly={!canManage} />
          </Form.Item>
          {isLandlord ? (
            <>
              <Form.Item name="bankName" label="开户行">
                <Input readOnly={!canManage} />
              </Form.Item>
              <Form.Item name="bankAccount" label="收款账户">
                <Input readOnly={!canManage} />
              </Form.Item>
            </>
          ) : (
            <Form.Item name="emergencyContact" label="紧急联系人">
              <Input readOnly={!canManage} />
            </Form.Item>
          )}
          <Form.Item name="note" label="备注">
            <Input readOnly={!canManage} />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
