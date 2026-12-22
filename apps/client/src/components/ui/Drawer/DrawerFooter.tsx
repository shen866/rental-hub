import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FieldsDisabled, FooterForm, FormOwner } from '../formControl';

export const FooterTarget = createContext<HTMLElement | null | undefined>(
  undefined,
);

/** 仅渲染当前步骤的操作。跨出表单后保留原生提交关联、校验与字段组禁用状态。 */
export function DrawerFooter({ children }: { children: ReactNode }) {
  const target = useContext(FooterTarget);
  const owner = useContext(FormOwner);
  const disabled = useContext(FieldsDisabled);
  if (target === undefined) return children;
  if (!target || owner === null) return null;
  return createPortal(
    <FooterForm value={owner}>
      <fieldset disabled={disabled} className="tw:grid tw:min-w-0 tw:gap-sm">
        {children}
      </fieldset>
    </FooterForm>,
    target,
  );
}
