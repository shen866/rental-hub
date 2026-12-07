import { Form as MobileForm } from 'antd-mobile';
import { useContext, useId, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import {
  FormOwnerContext,
  PageFooterContext,
  TaskFormContext,
} from './DetailPageLayout/footer-context';
import FormSubmit from './FormSubmit';
import FormSection from './FormSection/FormSection';

/**
 * 统一表单的纵向标签与字段间隔，保留 antd-mobile 的字段、校验和订阅 API。
 * 在 footer 中通过 Form.Submit 声明提交按钮。页框提供底部区时，表单将操作挂载到该区域。
 * 需要让操作留在字段之后时传入 inlineFooter。可用 Form.Section 组织字段分组。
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
  const task = useContext(TaskFormContext);
  const id = useId();
  const footerTarget = inlineFooter ? null : target;
  const inlineActions = inlineFooter ? (
    <TaskFormContext.Provider value={false}>{footer}</TaskFormContext.Provider>
  ) : task && footer ? (
    <div className="task-actions">{footer}</div>
  ) : (
    footer
  );
  return (
    <>
      <MobileForm
        {...props}
        {...{ id }}
        footer={footerTarget ? undefined : inlineActions}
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
