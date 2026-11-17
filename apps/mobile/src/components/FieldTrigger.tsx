import { Button } from 'antd-mobile';
import { CalendarOutline, DownOutline } from 'antd-mobile-icons';
import type { ComponentProps } from 'react';
import fieldStyles from './FieldControls.module.css';

/** 选择字段的触发按钮，保留占位文字和打开弹层的提示。 */
export default function FieldTrigger({
  children,
  placeholder,
  calendar = false,
  variant,
  className = '',
  ...props
}: ComponentProps<typeof Button> & {
  placeholder?: string;
  calendar?: boolean;
  variant?: 'text';
}) {
  return (
    <Button
      {...props}
      className={`${fieldStyles.fieldTrigger} ${className}${variant === 'text' ? ` ${fieldStyles.fieldTriggerText}` : ''}${children == null ? ` ${fieldStyles.isPlaceholder}` : ''}`}
      aria-haspopup="dialog"
    >
      <span className={fieldStyles.fieldTriggerContent}>
        <span className={fieldStyles.fieldTriggerValue}>
          {children ?? placeholder}
        </span>
        {calendar ? <CalendarOutline /> : <DownOutline />}
      </span>
    </Button>
  );
}
