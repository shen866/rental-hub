import { Form as MobileForm } from 'antd-mobile';
import { useContext, useId, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import {
  FormOwnerContext,
  PageFooterContext,
} from './DetailPageFrame/footer-context';
import FormSubmit from './FormSubmit';
import FormSection from './FormSection/FormSection';

/**
 * 业务表单统一使用纵向标签及无行分隔线的布局。字段使用 Form.Item，
 * 可选分组使用 Form.Section，提交按钮在 footer 中使用 Form.Submit。
 * 表单实例、动态字段、订阅和校验沿用 antd-mobile 的 API。
 */
function Form({
  className,
  footer,
  inlineFooter,
  ...props
}: Omit<ComponentProps<typeof MobileForm>, 'layout'> & {
  inlineFooter?: boolean;
}) {
  const target = useContext(PageFooterContext);
  const id = useId();
  const footerTarget = inlineFooter ? null : target;
  return (
    <>
      <MobileForm
        {...props}
        {...{ id }}
        footer={footerTarget ? undefined : footer}
        className={['standard-form', className].filter(Boolean).join(' ')}
        layout="vertical"
      />
      {footerTarget &&
        footer &&
        createPortal(
          <FormOwnerContext.Provider value={id}>
            {footer}
          </FormOwnerContext.Provider>,
          footerTarget,
        )}
    </>
  );
}

export default Object.assign(Form, {
  Submit: FormSubmit,
  Item: MobileForm.Item,
  Array: MobileForm.Array,
  Subscribe: MobileForm.Subscribe,
  Section: FormSection,
  useForm: MobileForm.useForm,
  useWatch: MobileForm.useWatch,
});
