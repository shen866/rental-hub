import { Button, Popup } from 'antd-mobile';
import type { FormInstance } from 'antd-mobile/es/components/form';
import type { ReactNode } from 'react';

/** 移动端底部表单、桌面居中对话框。 */
export default function FormSheet({
  open,
  title,
  subtitle,
  children,
  submitText,
  loading,
  onClose,
  onSubmit,
  form,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  children: ReactNode;
  submitText: string;
  loading?: boolean;
  onClose: () => void;
  onSubmit?: () => void;
  form?: FormInstance;
}) {
  return (
    <Popup
      visible={open}
      onMaskClick={onClose}
      className="form-popup"
      bodyClassName="form-popup-body"
    >
      <div className="popup-handle" />
      <div className="popup-title">
        <div>
          <span>{subtitle}</span>
          <h2>{title}</h2>
        </div>
        <Button fill="none" onClick={onClose}>
          取消
        </Button>
      </div>
      <div className="form-sheet-content">{children}</div>
      <Button
        block
        color="primary"
        size="large"
        loading={loading}
        onClick={() => (form ? form.submit() : onSubmit?.())}
      >
        {submitText}
      </Button>
    </Popup>
  );
}
