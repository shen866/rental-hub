import { Button, type ButtonProps } from 'antd-mobile';
import { useContext } from 'react';
import {
  FormOwnerContext,
  TaskFormContext,
} from './DetailPageLayout/footer-context';

/**
 * 在 Form.footer 中提交所属表单。页框底部的按钮通过原生 form 属性关联表单。
 * 任务容器统一提交按钮的尺寸和填充样式。调用方负责提供按钮文案、操作语义及提交状态。
 */
export default function FormSubmit(props: ButtonProps) {
  const owner = useContext(FormOwnerContext);
  const task = useContext(TaskFormContext);
  return (
    <Button
      {...props}
      className={['touch-action-button', props.className]
        .filter(Boolean)
        .join(' ')}
      {...(task || owner ? { size: 'middle', fill: 'solid' } : {})}
      form={owner ?? props.form}
      block={owner ? true : props.block}
      type="submit"
    />
  );
}
