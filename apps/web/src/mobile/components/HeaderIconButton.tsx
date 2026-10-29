import { Button } from 'antd-mobile';
import type { ReactNode } from 'react';

/**
 * header 右侧的图标动作按钮：只以图标呈现，不使用常规文字按钮。
 * 原按钮的文字说明改由 aria-label 提供可访问名称；
 * antd-mobile Button 会把 aria-* 属性透传到原生 button 元素。
 */
export default function HeaderIconButton({
  label,
  icon,
  loading,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  loading?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      className="app-header-action"
      color="primary"
      fill="none"
      loading={loading}
      onClick={onClick}
      aria-label={label}
    >
      {icon}
    </Button>
  );
}
