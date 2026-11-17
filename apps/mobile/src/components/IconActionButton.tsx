import { Button } from 'antd-mobile';
import type { ReactNode } from 'react';
import iconActionStyles from './IconActionButton.module.css';

/** 提供可访问名称的纯图标操作按钮。 */
export default function IconActionButton({
  label,
  icon,
  onClick,
  color = 'primary',
  disabled = false,
  loading = false,
  className = '',
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  color?: 'primary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}) {
  return (
    <Button
      className={`${iconActionStyles.iconActionButton} ${className}`}
      type="button"
      size="small"
      fill="none"
      color={color}
      aria-label={label}
      onClick={onClick}
      disabled={disabled || loading}
      loading={loading}
    >
      {icon}
    </Button>
  );
}
