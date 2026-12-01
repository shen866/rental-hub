import { Form, type ButtonProps, type FormProps } from 'antd-mobile';
import { cloneElement, useContext, useId, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { SheetActionTarget } from './SheetFormLayout';

/** 通过原生 form 属性关联标题栏按钮与当前表单，沿用表单校验和回车提交。 */
export default function SheetForm({
  submitAction,
  ...props
}: FormProps & { submitAction: ReactElement<ButtonProps> | false }) {
  const id = useId();
  const target = useContext(SheetActionTarget);
  const formProps = { ...props, id };
  return (
    <>
      <Form {...formProps} />
      {target &&
        submitAction &&
        createPortal(cloneElement(submitAction, { form: id }), target)}
    </>
  );
}
