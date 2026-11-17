import { Button } from 'antd-mobile';
import { CalendarOutline, DownOutline } from 'antd-mobile-icons';
import type { ComponentProps } from 'react';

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
      className={`field-trigger ${className}${variant === 'text' ? ' field-trigger-text' : ''}${children == null ? ' is-placeholder' : ''}`}
      aria-haspopup="dialog"
    >
      <span className="field-trigger-content">
        <span className="field-trigger-value">{children ?? placeholder}</span>
        {calendar ? <CalendarOutline /> : <DownOutline />}
      </span>
    </Button>
  );
}
