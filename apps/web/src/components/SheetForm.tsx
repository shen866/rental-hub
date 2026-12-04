import { Form, type ButtonProps, type FormProps } from 'antd-mobile';
import { cloneElement, useContext, useId, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { MarkPopupEdited } from './ResponsivePopup/ResponsivePopup';
import { SheetActionTarget } from './SheetFormLayout/SheetFormLayout';

/** 通过原生 form 属性关联标题栏按钮与当前表单，沿用表单校验和回车提交。 */
export default function SheetForm({
  submitAction,
  ...props
}: FormProps & { submitAction: ReactElement<ButtonProps> | false }) {
  const id = useId();
  const markEdited = useContext(MarkPopupEdited);
  const target = useContext(SheetActionTarget);
  const formProps = { ...props, id };
  return (
    <>
      <Form
        {...formProps}
        onValuesChange={(changed, values) => {
          markEdited?.();
          props.onValuesChange?.(changed, values);
        }}
      />
      {target &&
        submitAction &&
        createPortal(
          cloneElement(submitAction, {
            form: id,
            fill: target.borderless ? 'none' : submitAction.props.fill,
          }),
          target.element,
        )}
    </>
  );
}
